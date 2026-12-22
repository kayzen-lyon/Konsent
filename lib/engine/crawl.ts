import { TRACKERS, matchUrl } from "../trackers/db";
import type { TrackerEntity } from "../trackers/types";
import { extractInlineScripts, extractLinks, extractRefs, markerPresent, structureOnly } from "./html";
import { fetchPage, legalKindOf, type FetchOutcome } from "./static";

/**
 * Exploration de plusieurs pages d'un site.
 *
 * Le verdict (score, constats, protocole en trois phases) porte sur la page
 * d'accueil et les pages légales : c'est là que s'affiche le bandeau et que
 * se joue le premier dépôt de traceurs. Mais un site ne charge pas les mêmes
 * services partout : un pixel publicitaire sur la page produit, un lecteur
 * vidéo sur un article, un widget de prise de rendez-vous sur la page contact.
 * Les ignorer, c'est sous-estimer l'inventaire des destinataires.
 *
 * Ce module explore jusqu'à N pages internes (N selon l'offre), trouvées par
 * les liens de l'accueil et le sitemap, et dit pour chacune quels services y
 * sont référencés AVANT toute interaction. Trois engagements, ceux de la page
 * /bot :
 *
 *  1. `robots.txt` est respecté, groupe `KonsentBot` d'abord, `*` sinon ;
 *  2. une requête par seconde au plus vers le domaine ;
 *  3. aucune soumission de formulaire, aucune page hors du domaine.
 *
 * Ce que ce module ne fait PAS, et que le rapport dit : il lit le document
 * servi, sans navigateur. Ses observations s'ajoutent à l'inventaire ; elles
 * ne modifient ni le score ni les constats, qui restent ceux du protocole en
 * trois phases sur l'accueil. Mélanger une présomption statique à une
 * observation réelle du navigateur ferait perdre au score ce qui le rend
 * opposable.
 */

/** Espacement entre deux requêtes vers le domaine (engagement de /bot). */
export const CRAWL_SPACING_MS = 1_000;
/** Budget total de l'exploration : elle tourne en parallèle du verdict. */
export const CRAWL_BUDGET_MS = 25_000;
/** Adresses retenues d'un sitemap : au-delà, on ne lit pas. */
const MAX_SITEMAP_URLS = 500;

const NON_HTML = /\.(pdf|jpe?g|png|gif|webp|avif|svg|ico|zip|gz|rar|7z|mp[34]|webm|mov|avi|wav|ogg|css|js|mjs|json|xml|txt|csv|xlsx?|docx?|pptx?|woff2?|ttf|eot|rss|atom)$/i;
const SKIPPED_PATHS = /^\/(wp-admin|wp-login|wp-json|cgi-bin|admin|login|logout|connexion|deconnexion|panier|cart|checkout|commande|mon-compte|my-account|feed)(\/|$)/i;

/* ═════════════════════════════ robots.txt ═════════════════════════════ */

export interface RobotsRules {
  allow: readonly string[];
  disallow: readonly string[];
  sitemaps: readonly string[];
}

/**
 * Lecture de robots.txt (RFC 9309), groupe le plus spécifique.
 *
 * Le groupe `KonsentBot` s'applique s'il existe ; sinon le groupe `*`. Les
 * motifs `*` et `$` sont pris en charge. Un fichier absent ou illisible ne
 * restreint rien, comme le prévoit la RFC (§2.3.1.3).
 */
export function parseRobots(text: string, agent = "konsentbot"): RobotsRules {
  interface Group {
    agents: string[];
    allow: string[];
    disallow: string[];
  }
  const groups: Group[] = [];
  const sitemaps: string[] = [];
  let current: Group | null = null;
  let lastWasAgent = false;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const sep = line.indexOf(":");
    if (sep < 0) continue;
    const field = line.slice(0, sep).trim().toLowerCase();
    const value = line.slice(sep + 1).trim();

    if (field === "sitemap") {
      if (value) sitemaps.push(value);
      continue;
    }
    if (field === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], allow: [], disallow: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!current) continue;
    if (field === "allow" && value) current.allow.push(value);
    if (field === "disallow" && value) current.disallow.push(value);
  }

  const own = groups.filter((g) => g.agents.some((a) => a !== "*" && agent.includes(a)));
  const chosen = own.length > 0 ? own : groups.filter((g) => g.agents.includes("*"));
  return {
    allow: chosen.flatMap((g) => g.allow),
    disallow: chosen.flatMap((g) => g.disallow),
    sitemaps,
  };
}

function patternMatches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith("$");
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const re = new RegExp(
    "^" + body.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*") + (anchored ? "$" : ""),
  );
  return re.test(path);
}

/** Règle la plus longue gagnante ; à égalité, `Allow` l'emporte (RFC 9309, §2.2.2). */
export function robotsAllows(rules: RobotsRules, pathWithQuery: string): boolean {
  let best: { length: number; allow: boolean } | null = null;
  for (const [patterns, allow] of [
    [rules.allow, true],
    [rules.disallow, false],
  ] as const) {
    for (const p of patterns) {
      if (!patternMatches(p, pathWithQuery)) continue;
      const length = p.replace(/\$$/, "").length;
      if (!best || length > best.length || (length === best.length && allow)) best = { length, allow };
    }
  }
  return best ? best.allow : true;
}

/* ═════════════════════════════ Sitemap ═════════════════════════════ */

export interface ParsedSitemap {
  kind: "urlset" | "index";
  locs: readonly string[];
}

export function parseSitemap(xml: string): ParsedSitemap {
  const kind = /<sitemapindex\b/i.test(xml) ? "index" : "urlset";
  const locs: string[] = [];
  const re = /<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)\s*(?:\]\]>)?\s*<\/loc>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null && locs.length < MAX_SITEMAP_URLS) {
    const loc = (m[1] ?? "").replace(/&amp;/g, "&");
    if (loc) locs.push(loc);
  }
  return { kind, locs };
}

/* ═════════════════════════ Choix des pages ═════════════════════════ */

const bareHost = (host: string) => host.toLowerCase().replace(/^www\./, "");

/** Forme canonique d'une page : sans fragment ni requête, sans barre finale. */
export function canonicalPage(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  url.hash = "";
  url.search = "";
  const path = url.pathname.replace(/\/+$/, "") || "/";
  return `${url.protocol}//${url.host.toLowerCase()}${path}`;
}

export interface CrawlCandidate {
  url: string;
  source: "links" | "sitemap";
}

/**
 * Sélectionne les pages internes à explorer. Fonction pure.
 *
 * Retenues : même site (www indifférent), document HTML présumé, ni l'accueil
 * ni une page légale (déjà lues par le verdict), ni un espace de connexion ou
 * de commande, autorisées par robots.txt. Les liens de l'accueil passent
 * avant le sitemap (ils reflètent la navigation réelle), les pages peu
 * profondes avant les profondes.
 */
export function selectCrawlTargets(input: {
  baseUrl: string;
  links: readonly { href: string; text: string }[];
  sitemapUrls: readonly string[];
  robots: RobotsRules;
  limit: number;
}): { targets: CrawlCandidate[]; discovered: number; skippedByRobots: number } {
  const base = new URL(input.baseUrl);
  // Clé de dédoublonnage : hôte sans « www. » et chemin. Le sitemap écrit
  // souvent l'hôte nu quand la navigation utilise www, ou l'inverse.
  const keyOf = (canonical: string) => {
    const u = new URL(canonical);
    return `${bareHost(u.hostname)}${u.pathname}`;
  };
  const home = canonicalPage(input.baseUrl);
  const seen = new Set<string>(home ? [keyOf(home)] : []);
  const candidates: (CrawlCandidate & { depth: number; order: number })[] = [];
  let skippedByRobots = 0;
  let order = 0;

  const consider = (href: string, text: string, source: CrawlCandidate["source"]) => {
    const canonical = canonicalPage(href);
    if (!canonical || seen.has(keyOf(canonical))) return;
    const url = new URL(canonical);
    if (bareHost(url.hostname) !== bareHost(base.hostname)) return;
    seen.add(keyOf(canonical));
    if (NON_HTML.test(url.pathname) || SKIPPED_PATHS.test(url.pathname)) return;
    if (legalKindOf(text, url) !== null) return;
    if (!robotsAllows(input.robots, url.pathname)) {
      skippedByRobots += 1;
      return;
    }
    const depth = url.pathname.split("/").filter(Boolean).length;
    candidates.push({ url: canonical, source, depth, order: order++ });
  };

  for (const link of input.links) consider(link.href, link.text, "links");
  for (const loc of input.sitemapUrls) consider(loc, "", "sitemap");

  const limit = Math.max(0, Math.floor(input.limit));
  const targets = [...candidates]
    .sort((a, b) =>
      a.source !== b.source ? (a.source === "links" ? -1 : 1) : a.depth - b.depth || a.order - b.order,
    )
    .slice(0, limit)
    .map(({ url, source }) => ({ url, source }));

  return { targets, discovered: candidates.length, skippedByRobots };
}

/* ═════════════════════════ Observation d'une page ═════════════════════════ */

export interface CrawledTracker {
  slug: string;
  name: string;
  /** Exemptable de consentement (mesure d'audience exemptée, service strictement nécessaire). */
  exemptEligible: boolean;
}

export interface CrawledPage {
  url: string;
  source: CrawlCandidate["source"];
  status: number;
  reachable: boolean;
  /** Services référencés dans le document servi, avant toute interaction. */
  trackers: readonly CrawledTracker[];
  /** Parmi eux, ceux que le verdict sur l'accueil n'a pas vus. */
  newTrackers: readonly string[];
  /** Formulaires qui envoient en http:// en clair. */
  insecureForms: number;
}

export interface CrawlReport {
  /** Pages internes autorisées par l'offre. */
  limit: number;
  /** Pages internes candidates trouvées (avant la limite). */
  discovered: number;
  skippedByRobots: number;
  robotsFound: boolean;
  sitemapFound: boolean;
  pages: readonly CrawledPage[];
  /** Services vus seulement sur les pages internes, dédoublonnés. */
  trackersOnlyOnInnerPages: readonly CrawledTracker[];
  /** Budget de temps épuisé avant la fin de la liste. */
  stoppedEarly: boolean;
  durationMs: number;
  note: string;
}

export const CRAWL_NOTE =
  "Pages internes lues sans navigateur, avant toute interaction : les services qui y sont référencés " +
  "s'ajoutent à l'inventaire, sans modifier le score ni les constats, établis sur l'accueil et les pages légales.";

/** Services référencés par un document. Fonction pure. */
export function trackersInDocument(html: string, baseUrl: string): CrawledTracker[] {
  const found = new Map<string, TrackerEntity>();
  for (const ref of extractRefs(html, baseUrl)) {
    const tracker = matchUrl(ref.url);
    if (tracker) found.set(tracker.slug, tracker);
  }
  const haystack = structureOnly(html) + "\n" + extractInlineScripts(html);
  for (const tracker of TRACKERS) {
    if (found.has(tracker.slug) || !tracker.markers) continue;
    if (tracker.markers.some((m) => markerPresent(haystack, m))) found.set(tracker.slug, tracker);
  }
  return [...found.values()].map((t) => ({ slug: t.slug, name: t.name, exemptEligible: t.exemptEligible }));
}

function insecureFormsIn(html: string, baseUrl: string): number {
  return extractRefs(html, baseUrl).filter((r) => r.kind === "form" && r.url.startsWith("http://")).length;
}

/* ═════════════════════════════ Exploration ═════════════════════════════ */

export interface CrawlDeps {
  fetch: (url: string, signal?: AbortSignal) => Promise<FetchOutcome>;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
}

const defaultDeps: CrawlDeps = {
  fetch: fetchPage,
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: () => Date.now(),
};

/**
 * Explore le site. Ne lève jamais : une exploration ratée se dit dans le
 * rapport, elle ne fait pas échouer l'analyse principale.
 */
export async function crawlSite(
  targetUrl: string,
  limit: number,
  signal?: AbortSignal,
  deps: CrawlDeps = defaultDeps,
): Promise<CrawlReport> {
  const started = deps.now();
  const deadline = started + CRAWL_BUDGET_MS;
  const report = (partial: Partial<CrawlReport>): CrawlReport => ({
    limit,
    discovered: 0,
    skippedByRobots: 0,
    robotsFound: false,
    sitemapFound: false,
    pages: [],
    trackersOnlyOnInnerPages: [],
    stoppedEarly: false,
    durationMs: deps.now() - started,
    note: CRAWL_NOTE,
    ...partial,
  });

  if (limit <= 0) return report({});

  let first = true;
  const polite = async (url: string): Promise<FetchOutcome | null> => {
    if (!first) await deps.sleep(CRAWL_SPACING_MS);
    first = false;
    if (deps.now() > deadline || signal?.aborted) return null;
    try {
      return await deps.fetch(url, signal);
    } catch {
      return null;
    }
  };

  const home = await polite(targetUrl);
  if (!home || !home.ok || !home.html) return report({});
  const baseUrl = home.finalUrl;
  const origin = new URL(baseUrl).origin;

  const robotsRes = await polite(`${origin}/robots.txt`);
  const robotsFound = Boolean(robotsRes?.ok && robotsRes.html);
  const robots = robotsFound ? parseRobots(robotsRes!.html) : { allow: [], disallow: [], sitemaps: [] };

  // L'accueil lui-même interdit au robot : on s'arrête là.
  if (!robotsAllows(robots, new URL(baseUrl).pathname)) {
    return report({ robotsFound, skippedByRobots: 1 });
  }

  // Sitemap : celui que robots.txt déclare, sinon l'emplacement conventionnel.
  // Un index de sitemaps n'est suivi que vers son premier enfant (budget).
  const declared = robots.sitemaps.find((s) => {
    try {
      return bareHost(new URL(s).hostname) === bareHost(new URL(baseUrl).hostname);
    } catch {
      return false;
    }
  });
  let sitemapUrls: readonly string[] = [];
  let sitemapFound = false;
  const sitemapRes = await polite(declared ?? `${origin}/sitemap.xml`);
  if (sitemapRes?.ok && /<(urlset|sitemapindex)\b/i.test(sitemapRes.html)) {
    sitemapFound = true;
    const parsed = parseSitemap(sitemapRes.html);
    if (parsed.kind === "urlset") {
      sitemapUrls = parsed.locs;
    } else if (parsed.locs[0]) {
      const child = await polite(parsed.locs[0]);
      if (child?.ok) sitemapUrls = parseSitemap(child.html).locs;
    }
  }

  const { targets, discovered, skippedByRobots } = selectCrawlTargets({
    baseUrl,
    links: extractLinks(home.html, baseUrl),
    sitemapUrls,
    robots,
    limit,
  });

  const pages: CrawledPage[] = [];
  let stoppedEarly = false;
  for (const target of targets) {
    const res = await polite(target.url);
    if (res === null && (deps.now() > deadline || signal?.aborted)) {
      stoppedEarly = true;
      break;
    }
    const html = res?.html ?? "";
    pages.push({
      url: target.url,
      source: target.source,
      status: res?.status ?? 0,
      reachable: Boolean(res?.ok),
      trackers: res?.ok ? trackersInDocument(html, res.finalUrl) : [],
      newTrackers: [],
      insecureForms: res?.ok ? insecureFormsIn(html, res.finalUrl) : 0,
    });
  }

  return report({ discovered, skippedByRobots, robotsFound, sitemapFound, pages, stoppedEarly });
}

/**
 * Rapproche l'exploration du verdict : marque les services que l'accueil
 * n'a pas montrés. Fonction pure.
 */
export function relateToVerdict(crawl: CrawlReport, homeTrackerSlugs: ReadonlySet<string>): CrawlReport {
  const only = new Map<string, CrawledTracker>();
  const pages = crawl.pages.map((p) => {
    const fresh = p.trackers.filter((t) => !homeTrackerSlugs.has(t.slug));
    for (const t of fresh) only.set(t.slug, t);
    return { ...p, newTrackers: fresh.map((t) => t.slug) };
  });
  return { ...crawl, pages, trackersOnlyOnInnerPages: [...only.values()] };
}
