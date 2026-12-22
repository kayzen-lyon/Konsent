/**
 * Surveillance planifiée sur Cloudflare Workers, alerte « refus non respecté »
 * et bulletin du lundi.
 *
 * Sans base, sans réseau, sans horloge implicite. La surveillance a déjà
 * cessé de tourner une fois sans que rien ne casse à l'écran (cron déclaré
 * dans vercel.json, plus exécuté par personne après le départ de Vercel) :
 * ce fichier vérifie que la déclaration Wrangler, la table des tâches et les
 * routes restent d'accord entre elles.
 */
import { readFileSync } from "node:fs";
import { SCHEDULES, routeForCron } from "../lib/cron/schedule.ts";
import { cronAuthorised, issueScheduledToken, SCHEDULED_HEADER } from "../lib/cron/auth.ts";
import { createBaseline } from "../lib/monitoring/baseline.ts";
import { newRefusalBreaches, refusalVerdict } from "../lib/monitoring/refusal.ts";
import { buildWeeklyBulletin, bulletinLines } from "../lib/monitoring/bulletin.ts";
import { refusalAlertEmail, weeklyBulletinEmail } from "../lib/email/index.ts";

let failures = 0;
const check = (label, condition, detail) => {
  if (condition) console.log(`  ✓ ${label}`);
  else {
    failures += 1;
    console.error(`  ✗ ${label}${detail ? ` — ${detail}` : ""}`);
  }
};

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

/* ═══════════════════════ 1. déclaration Wrangler ═══════════════════════ */

console.log("Déclaration des tâches planifiées");

const wrangler = JSON.parse(code(read("wrangler.jsonc")));
check("le point d'entrée est le Worker avec gestionnaire scheduled", wrangler.main === "cloudflare/worker.ts");
check("les variables du tableau de bord sont conservées au déploiement", wrangler.keep_vars === true);
check("liaison ASSETS inchangée", wrangler.assets?.binding === "ASSETS" && wrangler.assets?.directory === ".open-next/assets");
check(
  "liaison WORKER_SELF_REFERENCE inchangée",
  wrangler.services?.length === 1 && wrangler.services[0].binding === "WORKER_SELF_REFERENCE" && wrangler.services[0].service === "konsent",
);
check("aucun secret ni variable déclarés dans le dépôt", !("vars" in wrangler) && !/sk_live|sk_test|postgres(ql)?:\/\//i.test(read("wrangler.jsonc")));
const toml = read("wrangler.toml");
check(
  "wrangler.toml présent (sinon la commande de build réécrit wrangler.jsonc) et sans configuration",
  toml.split("\n").every((l) => l.trim() === "" || l.trim().startsWith("#")),
);
const crons = wrangler.triggers?.crons ?? [];
check("des crons sont déclarés", crons.length > 0);
check(
  "wrangler.jsonc et lib/cron/schedule.ts déclarent les mêmes expressions",
  JSON.stringify([...crons].sort()) === JSON.stringify(Object.keys(SCHEDULES).sort()),
  `${JSON.stringify(crons)} contre ${JSON.stringify(Object.keys(SCHEDULES))}`,
);
for (const [cron, path] of Object.entries(SCHEDULES)) {
  const file = `app${path}/route.ts`;
  let exists = true;
  try {
    read(file);
  } catch {
    exists = false;
  }
  check(`« ${cron} » mène à une route existante (${path})`, exists);
}
check("la surveillance passe au moins une fois par heure", Object.entries(SCHEDULES).some(([c, p]) => p === "/api/cron/monitor" && /^\d+ \* \* \* \*$/.test(c)));
check("le bulletin part le lundi", Object.entries(SCHEDULES).some(([c, p]) => p === "/api/cron/bulletin" && / 1$/.test(c)));
check("une expression inconnue ne mène nulle part", routeForCron("0 0 * * *") === null);

const entry = read("cloudflare/worker.ts");
check("le Worker réexpose le fetch d'OpenNext", /fetch: handler\.fetch/.test(entry));
check("le Worker déclare scheduled", /async scheduled\(/.test(entry));
check("le jeton interne est révoqué après l'appel", /finally \{\s*revoke\(\);/.test(entry));
check("aucun appel réseau sortant : la route est servie dans l'isolat", !/(^|[^.\w])fetch\(\s*[`"'n]/.test(code(entry)));

/* ═══════════════════════ 2. autorisation des crons ═════════════════════ */

console.log("\nAutorisation");

const req = (headers = {}) => new Request("https://konsent.kayzen-lyon.com/api/cron/monitor", { headers });
const savedSecret = process.env.CRON_SECRET;
delete process.env.CRON_SECRET;

check("sans rien : refusé", !cronAuthorised(req()));
check("Bearer quelconque sans CRON_SECRET configuré : refusé", !cronAuthorised(req({ authorization: "Bearer x" })));
const { token, revoke } = issueScheduledToken();
check("jeton interne valide : admis", cronAuthorised(req({ [SCHEDULED_HEADER]: token })));
check("jeton interne forgé : refusé", !cronAuthorised(req({ [SCHEDULED_HEADER]: "forge" })));
revoke();
check("jeton interne révoqué : refusé", !cronAuthorised(req({ [SCHEDULED_HEADER]: token })));
process.env.CRON_SECRET = "secret-de-test";
check("CRON_SECRET exact : admis", cronAuthorised(req({ authorization: "Bearer secret-de-test" })));
check("CRON_SECRET inexact : refusé", !cronAuthorised(req({ authorization: "Bearer secret-de-tesT" })));
if (savedSecret === undefined) delete process.env.CRON_SECRET;
else process.env.CRON_SECRET = savedSecret;

for (const path of new Set(Object.values(SCHEDULES))) {
  const src = code(read(`app${path}/route.ts`));
  check(`${path} : contrôle cronAuthorised en tête`, /if \(!cronAuthorised\(request\)\)/.test(src));
}

/* ═══════════════════════ 3. refus respecté ou non ══════════════════════ */

console.log("\nRefus respecté ou non");

const scan = ({ mode = "headless", findings = [], notEvaluated = [], cookies = [], vendors = [], at = "2026-12-21T10:00:00Z" } = {}) => ({
  id: "t",
  url: "https://exemple.fr/",
  finalUrl: "https://exemple.fr/",
  hostname: "exemple.fr",
  mode,
  rulepackVersion: "2026.08.2",
  scannedAt: at,
  durationMs: 1,
  score: 50,
  grade: "D",
  gradeLabel: "t",
  findings,
  notEvaluatedRuleIds: notEvaluated,
  observation: { legalPages: [], cookies },
  vendors,
  outsideEea: [],
});
const breach = (labels) => ({
  ruleId: "KZC-REFUS-001",
  severity: "CRITICAL",
  family: "REFUS",
  title: "t",
  occurrences: labels.length,
  evidence: labels.map((label) => ({ kind: "cookie", label })),
  phase: "B",
});

check("analyse statique : non vérifié, jamais « respecté »", refusalVerdict(scan({ mode: "static" })).status === "not_evaluated");
check(
  "navigateur, refus non cliqué : non vérifié",
  refusalVerdict(scan({ notEvaluated: ["KZC-REFUS-001", "KZC-REFUS-002"] })).status === "not_evaluated",
);
check("navigateur, aucun constat : respecté", refusalVerdict(scan()).status === "respected");
const violated = refusalVerdict(scan({ findings: [breach(["_ga sur .exemple.fr", "_fbp sur .exemple.fr"])] }));
check("navigateur, traceur après refus : non respecté", violated.status === "violated" && violated.items.length === 2);

const clean = createBaseline(scan(), { detailed: true });
const dirty = createBaseline(scan({ findings: [breach(["_ga sur .exemple.fr"])] }), { detailed: true });
const dirtier = createBaseline(scan({ findings: [breach(["_ga sur .exemple.fr", "_fbp sur .exemple.fr"])] }), { detailed: true });
check("référence détaillée : rf et rx renseignés", dirty.rf === "violated" && dirty.rx?.[0] === "_ga sur .exemple.fr");
check("jeton public : ni cookies ni liste après refus (URL courte)", !("rx" in createBaseline(scan({ findings: [breach(["a"])] }))) && !("c" in createBaseline(scan())));
check("premier passage en infraction : alerte immédiate", newRefusalBreaches(null, dirty).length === 1);
check("refus respecté puis non respecté : alerte", newRefusalBreaches(clean, dirty).length === 1);
check("même infraction qu'au passage précédent : pas de nouvelle alerte", newRefusalBreaches(dirty, dirty).length === 0);
check("nouveau traceur après refus : alerte sur lui seul", JSON.stringify(newRefusalBreaches(dirty, dirtier)) === JSON.stringify(["_fbp sur .exemple.fr"]));
check("refus respecté : aucune alerte", newRefusalBreaches(dirty, clean).length === 0);
const legacy = { ...dirty, rf: undefined, rx: undefined };
check("ancienne référence portant déjà le constat : pas de doublon", newRefusalBreaches(legacy, dirty).length === 0);
check("ancienne référence sans le constat : alerte", newRefusalBreaches({ ...legacy, f: {} }, dirty).length === 1);

const cron = code(read("app/api/cron/monitor/route.ts"));
check("cron : la référence stockée est détaillée", /createBaseline\(scan, \{ detailed: true \}\)/.test(cron));
check("cron : l'alerte de refus passe par newRefusalBreaches", /newRefusalBreaches\(previous\?\.baseline \?\? null, baseline\)/.test(cron));
check("cron : liens construits depuis l'origine canonique", /const origin = siteOrigin\(\)/.test(cron));

const alert = refusalAlertEmail({ hostname: "exemple.fr", items: ["_ga sur .exemple.fr"], otherRegressions: 0, observedAt: "22/12/2026", reportUrl: "https://k/s" });
check("alerte : objet factuel", alert.subject === "exemple.fr — un traceur reste actif après le refus");
check("alerte : l'élément est cité", alert.text.includes("_ga sur .exemple.fr"));
check("alerte : aucune qualification d'infraction", /ne qualifie pas une infraction/.test(alert.text.replace(/\s+/g, " ")) && !/illégal|sanction|amende/i.test(alert.text));

/* ═══════════════════════════ 4. bulletin du lundi ═══════════════════════ */

console.log("\nBulletin du lundi");

const cookie = (name, tracker) => ({ name, domain: ".exemple.fr", tracker: { name: tracker } });
const ga = { slug: "google-analytics-4", effectiveJurisdiction: "US" };
const ads = { slug: "google-ads", effectiveJurisdiction: "US" };
const entry_ = (id, at, s, mode = "headless") => ({
  id,
  domainId: "d",
  scannedAt: at,
  engineMode: mode,
  rulepackVersion: "2026.08.2",
  score: 50,
  grade: "D",
  cappedBy: null,
  findingCount: 0,
  criticalCount: 0,
  vendorCount: 0,
  outsideEeaCount: 0,
  baseline: createBaseline(s, { detailed: true }),
});
const now = new Date("2026-12-28T06:41:00Z");
const history = [
  entry_("3", "2026-12-27T10:00:00Z", scan({ at: "2026-12-27T10:00:00Z", cookies: [cookie("_ga", "GA4"), cookie("_gcl_au", "Google Ads")], vendors: [ga, ads], findings: [breach(["_gcl_au sur .exemple.fr"])] })),
  entry_("2", "2026-12-24T10:00:00Z", scan({ at: "2026-12-24T10:00:00Z", cookies: [cookie("_ga", "GA4")], vendors: [ga] })),
  entry_("s", "2026-12-23T10:00:00Z", scan({ mode: "static", at: "2026-12-23T10:00:00Z" }), "static"),
  entry_("1", "2026-12-20T10:00:00Z", scan({ at: "2026-12-20T10:00:00Z", cookies: [cookie("_ga", "GA4")], vendors: [ga] })),
];
const b = buildWeeklyBulletin({ hostname: "exemple.fr", history, now });
check("analyses de la semaine comptées", b.scansThisWeek === 3);
check("référence : antérieure à la semaine et du même moteur", b.reference?.scannedAt === "2026-12-20T10:00:00.000Z" || b.reference?.scannedAt === "2026-12-20T10:00:00Z");
check("nouveau traceur relevé", JSON.stringify(b.newTrackers) === JSON.stringify(["_gcl_au sur .exemple.fr (Google Ads)"]));
check("destinataire apparu relevé", b.newRecipients.length === 1 && /Google Ads/.test(b.newRecipients[0].name));
check("refus non respecté signalé", b.refusal?.status === "violated" && !b.quiet);
const lines = bulletinLines(b).join("\n");
check("les trois questions, dans l'ordre", lines.indexOf("1. Nouveaux traceurs") < lines.indexOf("2. Destinataires apparus") && lines.indexOf("2. Destinataires apparus") < lines.indexOf("3. Le refus est-il respecté ?"));
check("l'élément actif après refus est cité", lines.includes("! _gcl_au sur .exemple.fr"));

const staticOnly = buildWeeklyBulletin({ hostname: "exemple.fr", history: [entry_("s", "2026-12-27T10:00:00Z", scan({ mode: "static" }), "static")], now });
check("analyse statique seule : refus « non vérifié », jamais « respecté »", staticOnly.refusal?.status === "not_evaluated");
check("première semaine : comparaison annoncée pour plus tard", staticOnly.reference === null && /semaine prochaine/.test(bulletinLines(staticOnly).join("\n")));

const calm = buildWeeklyBulletin({
  hostname: "exemple.fr",
  history: [history[1], history[3]],
  now,
});
check("semaine calme : bulletin marqué « rien de nouveau »", calm.quiet && calm.newTrackers?.length === 0);
const mail = weeklyBulletinEmail({ hostname: "exemple.fr", weekLabel: "22 décembre", lines: bulletinLines(calm), quiet: calm.quiet, reportUrl: "https://k/s" });
check("objet du bulletin", mail.subject === "exemple.fr — bulletin de la semaine du 22 décembre (rien de nouveau)");
check("bulletin en texte brut, sans lien de suivi", !/<img|<a /i.test(mail.text));
check("historique vide : rien à envoyer", buildWeeklyBulletin({ hostname: "x.fr", history: [], now }).latest === null);

const bulletinRoute = code(read("app/api/cron/bulletin/route.ts"));
check("route bulletin : un seul envoi", (bulletinRoute.match(/sendEmail\(/g) ?? []).length === 1);
check("route bulletin : l'envoi ne vise que domain.alertEmail", /sendEmail\(\{ \.\.\.message, to: domain\.alertEmail \}\)/.test(bulletinRoute));
check("route bulletin : garde sur l'adresse confirmée", /if \(!domain\.alertEmailConfirmedAt\)/.test(bulletinRoute));
check("route bulletin : sans expéditeur, le dit au lieu d'échouer en silence", /if \(!emailConfigured\(\)\)/.test(bulletinRoute));
check("route bulletin : ne relance aucune analyse", !/runVerdictScan|runStaticScan/.test(bulletinRoute));
const storage = code(read("lib/storage/index.ts"));
check(
  "storage : le bulletin ne vise que les adresses confirmées",
  /async bulletinDomains[\s\S]*?alert_email_confirmed_at is not null[\s\S]*?alert_email_confirmed_at is not null/.test(storage),
);

console.log(failures === 0 ? "\nTâches planifiées : tous les contrôles passent." : `\n${failures} contrôle(s) en échec.`);
process.exit(failures === 0 ? 0 : 1);
