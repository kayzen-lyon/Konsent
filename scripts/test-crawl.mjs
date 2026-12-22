/**
 * Exploration de plusieurs pages : choix des pages, robots.txt, sitemap,
 * politesse (une requête par seconde), et surtout NON-INGÉRENCE dans le
 * verdict — le score et les constats du protocole en trois phases ne
 * doivent pas bouger d'un iota quand l'exploration s'y ajoute.
 */
import {
  CRAWL_SPACING_MS,
  canonicalPage,
  crawlSite,
  parseRobots,
  parseSitemap,
  relateToVerdict,
  robotsAllows,
  selectCrawlTargets,
  trackersInDocument,
} from "../lib/engine/crawl.ts";
import { attachCrawl } from "../lib/engine/orchestrate.ts";
import { CRAWL_PAGES, CRAWL_PAGES_CEILING, crawlPagesFor } from "../lib/billing/plans.ts";
import { assembleHeadlessScan } from "../lib/engine/scan-headless.ts";
import { PHASE_FIXTURES, neutralWorkerOutput } from "../lib/engine/fixtures-phases.ts";

let failures = 0;
const check = (label, condition, detail) => {
  if (condition) console.log(`  ✓ ${label}`);
  else {
    failures += 1;
    console.error(`  ✗ ${label}${detail ? ` — ${detail}` : ""}`);
  }
};

/* ─────────────────────────────── robots.txt ─────────────────────────────── */
console.log("robots.txt");

const robots = parseRobots(`
User-agent: *
Disallow: /prive/
Allow: /prive/public
Disallow: /*.php$

User-agent: AutreBot
Disallow: /

Sitemap: https://exemple.fr/sitemap-pages.xml
`);
check("groupe * retenu faute de groupe KonsentBot", robots.disallow.includes("/prive/"));
check("le groupe d'un autre robot ne s'applique pas", !robots.disallow.includes("/"));
check("Disallow appliqué", !robotsAllows(robots, "/prive/x"));
check("Allow plus long l'emporte", robotsAllows(robots, "/prive/public/page"));
check("motif $ et * pris en charge", !robotsAllows(robots, "/index.php") && robotsAllows(robots, "/index.php5"));
check("sitemap déclaré lu", robots.sitemaps[0] === "https://exemple.fr/sitemap-pages.xml");
const own = parseRobots("User-agent: *\nDisallow:\n\nUser-agent: KonsentBot\nDisallow: /");
check("groupe KonsentBot prioritaire sur *", !robotsAllows(own, "/"));
check("robots.txt vide : tout est permis", robotsAllows(parseRobots(""), "/n-importe"));

/* ──────────────────────────────── sitemap ──────────────────────────────── */
console.log("\nSitemap");
const sm = parseSitemap(`<?xml version="1.0"?><urlset><url><loc>https://exemple.fr/a</loc></url>
<url><loc><![CDATA[ https://exemple.fr/b?x=1&amp;y=2 ]]></loc></url></urlset>`);
check("urlset lu, CDATA et &amp; décodés", sm.kind === "urlset" && sm.locs.length === 2 && sm.locs[1] === "https://exemple.fr/b?x=1&y=2");
check("index de sitemaps reconnu", parseSitemap("<sitemapindex><sitemap><loc>https://exemple.fr/s1.xml</loc></sitemap></sitemapindex>").kind === "index");

/* ──────────────────────────── choix des pages ──────────────────────────── */
console.log("\nChoix des pages");
check("forme canonique : sans fragment, requête ni barre finale", canonicalPage("https://Exemple.fr/a/?q=1#x") === "https://exemple.fr/a");

const sel = selectCrawlTargets({
  baseUrl: "https://www.exemple.fr/",
  links: [
    { href: "https://www.exemple.fr/", text: "Accueil" },
    { href: "https://www.exemple.fr/mentions-legales", text: "Mentions légales" },
    { href: "https://www.exemple.fr/politique-de-confidentialite", text: "Confidentialité" },
    { href: "https://www.exemple.fr/services/audit", text: "Audit" },
    { href: "https://www.exemple.fr/contact", text: "Contact" },
    { href: "https://www.exemple.fr/contact#form", text: "Écrire" },
    { href: "https://www.exemple.fr/plaquette.pdf", text: "Plaquette" },
    { href: "https://www.exemple.fr/wp-admin/", text: "Admin" },
    { href: "https://www.exemple.fr/prive/note", text: "Privé" },
    { href: "https://autre-site.fr/page", text: "Partenaire" },
  ],
  sitemapUrls: ["https://exemple.fr/blog", "https://exemple.fr/contact", "https://exemple.fr/a/b/c"],
  robots: parseRobots("User-agent: *\nDisallow: /prive/"),
  limit: 3,
});
const urls = sel.targets.map((t) => t.url);
check("ni l'accueil ni les pages légales", !urls.some((u) => /mentions|confidentialite/.test(u) || u === "https://www.exemple.fr/"));
check("ni document non HTML ni espace d'administration", !urls.some((u) => /\.pdf|wp-admin/.test(u)));
check("aucune page hors du site", !urls.some((u) => u.includes("autre-site")));
check("robots.txt respecté et compté", !urls.some((u) => u.includes("/prive/")) && sel.skippedByRobots === 1);
check("dédoublonnage (fragment, www, sitemap)", urls.filter((u) => u.endsWith("/contact")).length === 1);
check("liens de l'accueil avant le sitemap, peu profonds d'abord", urls[0] === "https://www.exemple.fr/contact" && sel.targets[2]?.source === "sitemap");
check("limite appliquée", urls.length === 3 && sel.discovered === 4 && selectCrawlTargets({ baseUrl: "https://www.exemple.fr/", links: [], sitemapUrls: ["https://exemple.fr/a", "https://exemple.fr/b"], robots: parseRobots(""), limit: 1 }).targets.length === 1);

/* ─────────────────────────── services d'une page ─────────────────────────── */
console.log("\nServices référencés");
const found = trackersInDocument(
  '<script src="https://connect.facebook.net/fr_FR/fbevents.js"></script><p>gtag( dans du texte</p>',
  "https://exemple.fr/produit",
);
check("pixel référencé détecté", found.some((t) => t.slug === "meta-pixel"));
check("un mot dans la prose n'est pas un marqueur", !found.some((t) => t.slug === "google-analytics-4"));

/* ─────────────────────────── exploration simulée ─────────────────────────── */
console.log("\nExploration simulée (politesse, budget, robustesse)");
const SITE = {
  "https://exemple.fr/": '<a href="/produit">Produit</a><a href="/blog">Blog</a><a href="/casse">Casse</a><a href="/mentions-legales">Mentions légales</a>',
  "https://exemple.fr/robots.txt": "User-agent: *\nDisallow: /blog",
  "https://exemple.fr/sitemap.xml": "<urlset><url><loc>https://exemple.fr/equipe</loc></url></urlset>",
  "https://exemple.fr/produit": '<script src="https://connect.facebook.net/fr_FR/fbevents.js"></script>',
  "https://exemple.fr/equipe": "<p>Équipe</p>",
};
let clock = 0;
const fetched = [];
const sleeps = [];
const deps = {
  now: () => clock,
  sleep: async (ms) => {
    sleeps.push(ms);
    clock += ms;
  },
  fetch: async (url) => {
    fetched.push(url);
    if (url.endsWith("/casse")) throw new Error("réseau");
    const html = SITE[url];
    return { ok: html !== undefined, status: html !== undefined ? 200 : 404, finalUrl: url, html: html ?? "", headers: new Headers(), durationMs: 1 };
  },
};
const report = await crawlSite("https://exemple.fr/", 5, undefined, deps);
check("une requête par seconde au plus", sleeps.length === fetched.length - 1 && sleeps.every((ms) => ms >= CRAWL_SPACING_MS));
check("page interdite par robots.txt jamais demandée", !fetched.includes("https://exemple.fr/blog"));
check("page légale non redemandée", !fetched.includes("https://exemple.fr/mentions-legales"));
check("sitemap suivi", report.sitemapFound && report.pages.some((p) => p.url.endsWith("/equipe")));
check("une page en erreur n'interrompt pas l'exploration", report.pages.some((p) => p.url.endsWith("/casse") && !p.reachable) && report.pages.length === 3);
check("services relevés par page", report.pages.find((p) => p.url.endsWith("/produit"))?.trackers.some((t) => t.slug === "meta-pixel"));

clock = 0;
const slow = await crawlSite("https://exemple.fr/", 5, undefined, { ...deps, sleep: async () => { clock += 30_000; } });
check("budget de temps : arrêt propre, signalé", slow.stoppedEarly || slow.pages.length === 0);
check("limite 0 : aucune requête", (await crawlSite("https://exemple.fr/", 0, undefined, { ...deps, fetch: async () => { throw new Error("ne doit pas être appelé"); } })).pages.length === 0);

/* ─────────────────────── non-ingérence dans le verdict ─────────────────────── */
console.log("\nLe verdict en trois phases n'est pas modifié");
const fixture = PHASE_FIXTURES[0];
const verdict = await assembleHeadlessScan(fixture.positive(neutralWorkerOutput()), { withStaticContext: false });
const related = relateToVerdict(report, new Set(verdict.vendors.map((v) => v.slug)));
const merged = attachCrawl(verdict, report);
check("score identique", merged.score === verdict.score && merged.grade === verdict.grade);
check("constats identiques", JSON.stringify(merged.findings) === JSON.stringify(verdict.findings));
check("règles non évaluées identiques", JSON.stringify(merged.notEvaluatedRuleIds) === JSON.stringify(verdict.notEvaluatedRuleIds));
check("mode toujours « headless »", merged.mode === "headless");
check(
  "pages comptées en plus",
  merged.observation.pagesAnalyzed === verdict.observation.pagesAnalyzed + report.pages.filter((p) => p.reachable).length,
);
check(
  "services absents de l'accueil signalés",
  related.trackersOnlyOnInnerPages.every((t) => !verdict.vendors.some((v) => v.slug === t.slug)),
);

/* ──────────────────────────── limites par offre ──────────────────────────── */
console.log("\nLimites par offre");
check("sans compte : grille libre", crawlPagesFor(null) === CRAWL_PAGES.libre);
check("plafond absolu respecté", Object.values(CRAWL_PAGES).every((n) => n <= CRAWL_PAGES_CEILING));
check("croissant avec l'offre", CRAWL_PAGES.libre <= CRAWL_PAGES.starter && CRAWL_PAGES.starter <= CRAWL_PAGES.pro && CRAWL_PAGES.pro <= CRAWL_PAGES.agence);

console.log(failures === 0 ? "\nExploration : tous les contrôles passés." : `\n${failures} contrôle(s) en échec.`);
process.exit(failures === 0 ? 0 : 1);
