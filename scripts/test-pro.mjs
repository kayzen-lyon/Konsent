/**
 * Contrôles de Konsent Pro et de l'envoi d'e-mails par Cloudflare.
 *
 * Deux fautes à empêcher : prendre l'argent sans servir le volume promis, et servir un volume payé à
 * qui ne paie plus. S'y ajoute la connexion par le compte KAYZEN, qui ouvre une session sans lien e-mail.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { KONSENT_PRO, apiQuotaFor } from "../lib/billing/plans.ts";
import { misconfigured } from "../lib/billing/readiness.ts";
import { FREE_PLAN } from "../lib/billing/plans.ts";
import { DOMAIN_QUOTA, canAddDomain, domainQuotaFor, isAgency, visibleAccountIds } from "../lib/agency/tenancy.ts";
import { effectiveQuota } from "../lib/api/store.ts";
import { GRACE_DAYS, LINK_TABLE_DDL, isActive, isStale, untilOf } from "../lib/pro/index.ts";
import { compteKayzen, connexionUrl, kzSession, paiementUrl } from "../lib/pro/compte.ts";
import { MAIL_FROM, emailConfigured, sendEmail } from "../lib/email/index.ts";

let failures = 0;
const check = (label, ok, detail) => {
  if (ok) console.log(`  ✓ ${label}`);
  else { failures += 1; console.error(`  ✗ ${label}${detail ? ` — ${detail}` : ""}`); }
};
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const DAY = 86_400_000;
const now = Date.now();
const at = (d) => new Date(now + d * DAY).toISOString();

console.log("Volumes");
const libre = { id: "a", plan: "libre", parentId: null };
const pro = { ...libre, pro: true };
const owned = (n) => Array.from({ length: n }, () => ({ accountId: "a" }));
check("le gratuit garde 25 domaines", domainQuotaFor(libre) === 25 && DOMAIN_QUOTA.agence === 25);
check("le gratuit garde 20 000 appels", apiQuotaFor("libre") === 20_000);
check("Pro : 100 domaines", domainQuotaFor(pro) === 100);
check("Pro : le 26e et le 100e domaine passent, pas le 101e", canAddDomain(pro, owned(25)) && canAddDomain(pro, owned(99)) && !canAddDomain(pro, owned(100)));
check("gratuit : le 26e domaine est refusé", !canAddDomain(libre, owned(25)));
check("un sous-compte abonné reçoit ce qu'il paie", domainQuotaFor({ ...pro, parentId: "z" }) === 100);
check("Pro n'ouvre aucun droit d'accès", !isAgency({ ...pro, parentId: "z" }) && visibleAccountIds(pro, [{ id: "x", plan: "libre", parentId: "autre" }]).join() === "a");
check("clé : Pro relève le quota, sans Pro il ne bouge pas", effectiveQuota(20_000, true) === KONSENT_PRO.apiQuota && effectiveQuota(20_000, false) === 20_000);
check("clé : un quota supérieur accordé n'est jamais abaissé", effectiveQuota(90_000, true) === 90_000);

console.log("\nDroit");
check("en cours, puis délai de grâce, puis terminé", isActive(at(5), now) && isActive(at(-GRACE_DAYS + 0.1), now) && !isActive(at(-GRACE_DAYS - 0.1), now));
check("absent ou illisible : inactif", !isActive(null) && !isActive("n'importe quoi"));
check("réponse « aucun droit » : effet immédiat", untilOf({ connu: true, droit: false, fin: at(20), par_offre: null }) === null);
check("droit sans terme : reste actif", isActive(untilOf({ connu: true, droit: true, fin: null, par_offre: "kayzen_pro" })));
check("sans droit, on redemande vite ; avec, une fois par heure", isStale(new Date(now - 60_000).toISOString(), false, now) && !isStale(new Date(now - 60_000).toISOString(), true, now) && isStale(null, true));

console.log("\nCompte KAYZEN");
check("seul kz_session est lu", kzSession("a=1; kz_session=abcdefgh123; konsent_session=secret") === "abcdefgh123");
check("cookie absent, piégé ou trop long : ignoré", [null, "x=1", "xkz_session=abcdefgh123", 'kz_session=a"b\r\nX: y', `kz_session=${"a".repeat(600)}`].every((c) => kzSession(c) === null));
const realFetch = globalThis.fetch;
let seen = null;
const answer = (body, status = 200) => { globalThis.fetch = async (url, init) => { seen = { url: String(url), cookie: init.headers.cookie }; return new Response(JSON.stringify(body), { status }); }; };
answer({ connecte: true, compte: { id: "c1", email: "a@b.fr" } });
check("connecté : identifiant et adresse", (await compteKayzen("konsent_session=s3; kz_session=abcdefgh123"))?.id === "c1");
check("aucun autre cookie ne sort de Konsent", seen.cookie === "kz_session=abcdefgh123" && seen.url === "https://compte.kayzen-lyon.com/api/moi");
answer({ connecte: false });
check("non connecté : null", (await compteKayzen("kz_session=abcdefgh123")) === null);
answer({ connecte: true, compte: { id: "c1" } });
check("réponse incomplète : null, aucune session", (await compteKayzen("kz_session=abcdefgh123")) === null);
answer({}, 500);
check("panne : lève, au lieu de passer pour « non connecté »", await compteKayzen("kz_session=abcdefgh123").then(() => false, () => true));
globalThis.fetch = realFetch;
const pay = new URL(paiementUrl("https://konsent.kayzen-lyon.com"));
check("paiement : offre, période, site et retour", pay.pathname === "/payer" && pay.searchParams.get("offre") === "konsent_pro" && pay.searchParams.get("periode") === "mois" && pay.searchParams.get("site") === "konsent" && pay.searchParams.get("retour") === "https://konsent.kayzen-lyon.com/espace?pro=retour");
check("connexion : la suite « payer » survit à l'aller-retour", new URL(connexionUrl("https://k.fr", "payer")).searchParams.get("retour") === "https://k.fr/api/auth/kayzen?retour=1&suite=payer");

const route = read("app/api/auth/kayzen/route.ts");
check("la session vient du compte lu au serveur, jamais de l'adresse web", /openVerifiedSession\(compte\.email\)/.test(route) && !/params\.get\("(email|compte|id)"\)/.test(route));
check("le lien est posé avant le paiement", route.indexOf("await linkCompte(") < route.indexOf("paiementUrl(origin)"));
check("cookie de session : HttpOnly, Secure, SameSite", /httpOnly: true/.test(route) && /secure: true/.test(route) && /sameSite: "lax"/.test(route));
const files = (d) => readdirSync(new URL(`../${d}`, import.meta.url)).flatMap((f) => { const p = `${d}/${f}`; return statSync(new URL(`../${p}`, import.meta.url)).isDirectory() ? files(p) : [p]; });
const users = [...files("app"), ...files("lib")].filter((f) => /\.tsx?$/.test(f) && read(f).includes("openVerifiedSession("));
check("openVerifiedSession : un seul appelant", users.sort().join() === "app/api/auth/kayzen/route.ts,lib/accounts/index.ts", users.join());

console.log("\nBase et déploiement");
const squash = (s) => s.replace(/\s+/g, " ").trim();
check("kayzen_links : même définition dans db/schema.sql", squash(read("db/schema.sql")).includes(squash(LINK_TABLE_DDL)));
const wrangler = JSON.parse(read("wrangler.jsonc").replace(/^\s*\/\/.*$/gm, ""));
check("liaison EMAIL limitée à l'expéditeur du code", wrangler.send_email?.[0]?.name === "EMAIL" && wrangler.send_email[0].allowed_sender_addresses.join() === MAIL_FROM);
const built = JSON.parse(read("wrangler.jsonc").replace(/^\s*\/\/.*$/gm, "").replace(/"name": *"[^"]*"/g, '"name": "konsent"'));
check("la commande de build ne renomme pas la liaison EMAIL", built.name === "konsent" && built.send_email[0].name === "EMAIL");
check("liaison COMPTE vers l'entrée Droits", wrangler.services.some((s) => s.binding === "COMPTE" && s.service === "kayzen-compte" && s.entrypoint === "Droits"));
check("le cron relit les droits", /refreshProLinks\(\)/.test(read("app/api/cron/monitor/route.ts")));
check("la page tarifs écrit le prix et renvoie aux CGV", KONSENT_PRO.price === "4,99 €" && /KONSENT_PRO\.price/.test(read("app/tarifs/page.tsx")) && /LIENS_COMPTE/.test(read("app/tarifs/page.tsx")));

console.log("\nEnvoi d'e-mails");
const symbol = Symbol.for("__cloudflare-context__");
check("sans liaison ni clé : non configuré, et l'envoi le dit", !emailConfigured() && !(await sendEmail({ to: "a@b.fr", subject: "s", text: "t" })).sent);
check("sans liaison, les alertes sont annoncées non configurées", misconfigured(FREE_PLAN).some((m) => m.missing.includes("EMAIL")));
let message = null;
globalThis[symbol] = { env: { EMAIL: { send: async (m) => { message = m; return { messageId: "m1" }; } } } };
const sent = await sendEmail({ to: "client@exemple.fr", subject: "s", text: "t", headers: { "List-Unsubscribe": "<https://x.fr>" } });
check("avec la liaison : envoyé, identifiant gardé", emailConfigured() && sent.sent && sent.providerId === "m1");
check("expéditeur, réponse vers une boîte relevée, en-têtes", message.from.email === MAIL_FROM && message.replyTo === "contact@kayzen-lyon.fr" && message.headers["List-Unsubscribe"] && !("html" in message));
check("adresse invalide : rien ne part", !(await sendEmail({ to: "abc", subject: "s", text: "t" })).sent);
globalThis[symbol] = { env: { EMAIL: { send: async () => { throw Object.assign(new Error("a@b.fr refusée"), { code: "E_X" }); } } } };
const refused = await sendEmail({ to: "a@b.fr", subject: "s", text: "t" });
check("refus : ne lève pas, motif sans adresse", !refused.sent && refused.reason.includes("E_X") && !refused.reason.includes("a@b.fr"));
delete globalThis[symbol];

if (failures) { console.error(`\n${failures} contrôle(s) en échec.`); process.exit(1); }
console.log("\nKonsent Pro : tous les contrôles passent.");
