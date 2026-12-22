/**
 * Contrôles de l'API publique : dérive, clés, quotas, journal.
 *
 * Le contrôle de dérive est le plus important du fichier. Une description
 * OpenAPI qui annonce une route disparue, tait une route ajoutée ou nomme mal
 * un paramètre est un mensonge de la même famille que ceux que Konsent relève
 * chez les autres — sauf qu'il est de notre fait, et qu'un intégrateur le
 * découvre en production.
 *
 * Ce contrôle a immédiatement servi : le registre annonçait `?token=` là où
 * `/api/diff` lit `?ref=`.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  API_ROUTES,
  INTERNAL_ROUTES,
  SCOPES,
  SCOPE_LABELS,
} from "../lib/api/registry.ts";
import { buildOpenApiDocument } from "../lib/api/openapi.ts";
import {
  KEY_PREFIX,
  extractKey,
  fingerprintKey,
  generateKey,
  hasScope,
  isActive,
  matches,
} from "../lib/api/keys.ts";
import { authenticate, journal, quotaHeaders, withApiAuth } from "../lib/api/auth.ts";
import { anonymousAllowed, isFirstPartyRequest, keyRequired } from "../lib/api/access.ts";
import { KEY_TABLES_DDL, inMemoryApiKeyStore } from "../lib/api/store.ts";
import { createKey, listKeys, normalizeLabel, normalizeScopes } from "../lib/api/self-service.ts";
import { API_MONTHLY_QUOTA, MAX_ACTIVE_API_KEYS, apiQuotaFor } from "../lib/billing/plans.ts";

let failures = 0;
const check = (label, condition, detail) => {
  if (condition) console.log(`  ✓ ${label}`);
  else {
    failures += 1;
    console.error(`  ✗ ${label}${detail ? ` — ${detail}` : ""}`);
  }
};

/* ═══════════════════════ 1. dérive registre ↔ code ═══════════════════════ */

console.log("Concordance entre le registre et les routes réelles");

const ROOT = new URL("../app/api", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");

function findRoutes(dir, prefix = "/api") {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...findRoutes(full, `${prefix}/${entry}`));
    } else if (entry === "route.ts") {
      out.push({ path: prefix, file: full, source: readFileSync(full, "utf8") });
    }
  }
  return out;
}

const onDisk = findRoutes(ROOT);
const declared = new Map(API_ROUTES.map((r) => [r.path, r]));
const internal = new Set(INTERNAL_ROUTES);

// Le fichier de description n'est pas une route au sens du registre.
const OPENAPI_PATH = "/api/openapi.json";

for (const route of onDisk) {
  if (route.path === OPENAPI_PATH) continue;
  check(
    `${route.path} est déclarée (publique ou interne)`,
    declared.has(route.path) || internal.has(route.path),
    "toute route servie doit être décidée, pas oubliée",
  );
}

const onDiskPaths = new Set(onDisk.map((r) => r.path));
for (const route of API_ROUTES) {
  check(`${route.path} existe sur le disque`, onDiskPaths.has(route.path));
}
for (const path of INTERNAL_ROUTES) {
  check(`${path} (interne) existe sur le disque`, onDiskPaths.has(path));
}

/* ─────────────── méthodes, enrobage et paramètres réellement lus ────────── */

console.log("\nMéthodes, contrôle d'accès et paramètres");

for (const route of API_ROUTES) {
  const file = onDisk.find((r) => r.path === route.path);
  if (!file) continue;

  check(
    `${route.path} expose ${route.method}`,
    new RegExp(`export const ${route.method}\\b|export async function ${route.method}\\b`).test(
      file.source,
    ),
  );

  // Une route publique non enrobée n'est ni comptée ni journalisée, et sa clé
  // révoquée continuerait de passer. C'est exactement la route qu'on oublie.
  check(`${route.path} passe par withApiAuth`, file.source.includes("withApiAuth("));

  const readParams = new Set(
    [...file.source.matchAll(/(?:searchParams|params)\.get\("([a-zA-Z_]+)"\)/g)].map((m) => m[1]),
  );
  const declaredParams = new Set((route.params ?? []).map((p) => p.name));

  for (const name of declaredParams) {
    check(
      `${route.path} lit bien « ${name} »`,
      readParams.has(name),
      "paramètre annoncé que la route ignore",
    );
  }
  for (const name of readParams) {
    check(
      `${route.path} déclare « ${name} »`,
      declaredParams.has(name),
      "paramètre lu mais absent de la description",
    );
  }
}

/* ══════════════════════════ 2. document OpenAPI ══════════════════════════ */

console.log("\nDocument OpenAPI");

const doc = buildOpenApiDocument("https://konsent.fr");

check("version 3.1.0", doc.openapi === "3.1.0");
check(
  "toutes les routes déclarées y figurent",
  API_ROUTES.every((r) => doc.paths[r.path]?.[r.method.toLowerCase()]),
);
check(
  "aucune route interne n'y figure",
  INTERNAL_ROUTES.every((p) => !doc.paths[p]),
  "décrire un webhook de paiement revient à inviter à le sonder",
);
check(
  "le schéma d'authentification est en en-tête, jamais en URL",
  doc.components.securitySchemes.apiKey.type === "http" &&
    doc.components.securitySchemes.apiKey.scheme === "bearer",
);
const anonymousOk = (op) => op.security.some((s) => Object.keys(s).length === 0);
check(
  "une route ouverte admet l'appel anonyme, une route fermée l'exige",
  API_ROUTES.every((r) => anonymousOk(doc.paths[r.path][r.method.toLowerCase()]) === r.open),
  "le document OpenAPI doit dire exactement ce que fait withApiAuth",
);
check(
  "les routes fermées documentent leur 401",
  API_ROUTES.filter((r) => !r.open).every((r) => doc.paths[r.path][r.method.toLowerCase()].responses["401"]),
);
check(
  "les conditions d'accès sont dites dans chaque description",
  Object.values(doc.paths).every((methods) =>
    Object.values(methods).every((op) => op.description.includes("exigent une clé d'API")),
  ),
);
check(
  "les routes qui lancent une analyse sont fermées (décision du 22/12/2026)",
  ["/api/scan", "/api/outils/en-tetes", "/api/remediation", "/api/documents", "/api/evidence", "/api/diff", "/api/monitors"]
    .every((p) => API_ROUTES.find((r) => r.path === p)?.open === false),
);
check(
  "les lectures et le badge restent ouverts",
  ["/api/badge", "/api/rulepack", "/api/vendors", "/api/juridictions", "/api/regwatch", "/api/tcf"]
    .every((p) => API_ROUTES.find((r) => r.path === p)?.open === true),
);
check("l'avertissement figure dans les composants", Boolean(doc.components.schemas.Disclaimer));
check(
  "les portées sont documentées",
  SCOPES.every((s) => doc["x-scopes"][s] === SCOPE_LABELS[s]),
);
check("le document est sérialisable", (() => {
  try {
    JSON.parse(JSON.stringify(doc));
    return true;
  } catch {
    return false;
  }
})());

/* ═════════════════════════════ 3. les clés ══════════════════════════════ */

console.log("\nClés d'API");

const generated = generateKey();
check("le secret porte le préfixe reconnaissable", generated.secret.startsWith(KEY_PREFIX));
check("le secret a une entropie de 32 octets", generated.secret.length >= 40);
check("l'indice est un préfixe court", generated.hint.length === 12 && generated.secret.startsWith(generated.hint));
// L'empreinte ne doit pas permettre de reconstituer le secret, ni l'inverse.
check("l'empreinte n'est pas le secret", generated.fingerprint !== generated.secret);
check("l'empreinte est stable", fingerprintKey(generated.secret) === generated.fingerprint);
check(
  "deux clés successives diffèrent",
  generateKey().secret !== generateKey().secret,
);

const req = (headers = {}, url = "https://konsent.fr/api/scan?url=exemple.fr") =>
  new Request(url, { headers });

check("une clé en en-tête est extraite", extractKey(req({ authorization: `Bearer ${generated.secret}` })) === generated.secret);
check("aucune clé sans en-tête", extractKey(req()) === null);
check("un schéma autre que Bearer est ignoré", extractKey(req({ authorization: `Basic ${generated.secret}` })) === null);
// Une clé en chaîne de requête se retrouve dans les journaux, l'historique et
// l'en-tête Referer. La refuser est le point du garde-fou.
check(
  "une clé en paramètre d'URL n'est jamais lue",
  extractKey(req({}, `https://konsent.fr/api/scan?key=${generated.secret}`)) === null,
);

/* ═══════════════════ 4. authentification de bout en bout ═══════════════ */

console.log("\nAuthentification, portées et quota");

const store = inMemoryApiKeyStore();
const record = await store.create({
  orgId: "org-1",
  label: "Intégration continue",
  hint: generated.hint,
  fingerprint: generated.fingerprint,
  scopes: ["scan:read"],
  monthlyQuota: 2,
});

const bearer = (secret) => req({ authorization: `Bearer ${secret}` });

const anon = await authenticate(req(), "scan:read", store);
check("sans clé : anonyme, et la route reste ouverte", anon.kind === "anonymous");

const ok = await authenticate(bearer(generated.secret), "scan:read", store);
check("clé valide et portée présente : accepté", ok.kind === "accepted");
check("le quota est renvoyé à l'appelant", ok.kind === "accepted" && ok.usage.quota === 2);
check(
  "les en-têtes de quota anticipent le mur",
  quotaHeaders(ok)["X-Konsent-Quota-Limit"] === "2",
);

const wrongScope = await authenticate(bearer(generated.secret), "evidence:read", store);
check("portée absente : refusé en 403", wrongScope.kind === "refused" && wrongScope.status === 403);

const unknown = await authenticate(bearer(`${KEY_PREFIX}inexistante`), "scan:read", store);
check("clé inconnue : refusé en 401", unknown.kind === "refused" && unknown.status === 401);

const noStore = await authenticate(bearer(generated.secret), "scan:read", { available: false });
check(
  "clé présentée sans base : refusé plutôt qu'ignoré",
  noStore.kind === "refused",
  "ignorer laisserait l'appelant croire qu'il est authentifié",
);

// Le quota se consomme par le journal : deux appels réussis l'épuisent.
await journal(bearer(generated.secret), ok, 200, store);
await journal(bearer(generated.secret), ok, 200, store);
const exhausted = await authenticate(bearer(generated.secret), "scan:read", store);
check("quota épuisé : refusé en 429", exhausted.kind === "refused" && exhausted.status === 429);

check(
  "le journal porte le motif, pas seulement le statut",
  store.calls.length === 2 && store.calls.every((c) => c.refusal === null && c.orgId === "org-1"),
);
check(
  "le journal ne contient jamais le secret ni son empreinte",
  !JSON.stringify(store.calls).includes(generated.secret) &&
    !JSON.stringify(store.calls).includes(generated.fingerprint),
);

// Un appel anonyme ne laisse aucune trace : c'est ce qu'annonce la politique
// de confidentialité pour l'audit libre.
const before = store.calls.length;
await journal(req(), anon, 200, store);
check("un appel anonyme n'est pas journalisé", store.calls.length === before);

/* ─────────────────────────────── révocation ───────────────────────────── */

console.log("\nRévocation");

await store.revoke(record.id);
const revoked = await authenticate(bearer(generated.secret), "scan:read", store);
check("une clé révoquée ne passe plus", revoked.kind === "refused" && revoked.reason === "REVOKED");
check("isActive reflète la révocation", !isActive({ ...record, revokedAt: new Date(0).toISOString() }));
check(
  "la révocation prime sur la route ouverte",
  revoked.kind === "refused",
  "laisser passer viderait la révocation de son sens",
);

/* ──────────────────────── comparaisons et portées ─────────────────────── */

console.log("\nComparaisons");

check("une empreinte concordante est reconnue", matches(record, generated.secret));
check("une autre clé n'est pas reconnue", !matches(record, generateKey().secret));
check("une portée absente est refusée", !hasScope(record, "evidence:read"));
check("une route sans portée exigée accepte toute clé active", hasScope(record, null));

/* ──────────────────── routes fermées : qui passe sans clé ──────────────── */

console.log("\nAccès sans clé aux routes qui lancent une analyse");

const SITE = "https://konsent.kayzen-lyon.com";
const call = (path, headers = {}, method = "GET") =>
  new Request(`${SITE}${path}`, { method, headers });

check("/api/scan exige une clé", keyRequired("/api/scan", "GET"));
check("/api/rulepack n'en exige pas", !keyRequired("/api/rulepack", "GET"));
check("route inconnue du registre : non fermée par ce contrôle", !keyRequired("/api/inconnue", "GET"));
check("script anonyme sur /api/scan : refusé", !anonymousAllowed(call("/api/scan?url=exemple.fr")));
check(
  "page du site (Sec-Fetch-Site: same-origin) : admise",
  anonymousAllowed(call("/api/scan?url=exemple.fr", { "sec-fetch-site": "same-origin" })),
);
check(
  "autre sous-domaine (same-site) : refusé",
  !anonymousAllowed(call("/api/scan?url=exemple.fr", { "sec-fetch-site": "same-site", origin: SITE })),
);
check(
  "site tiers (cross-site) : refusé",
  !anonymousAllowed(call("/api/evidence?url=exemple.fr", { "sec-fetch-site": "cross-site" })),
);
check(
  "navigateur ancien, Origin du site : admis",
  isFirstPartyRequest(call("/api/monitors", { origin: SITE }, "POST")),
);
check(
  "Origin étrangère : refusée",
  !isFirstPartyRequest(call("/api/monitors", { origin: "https://evil.example" }, "POST")),
);
check(
  "Referer du site sans Origin : admis",
  isFirstPartyRequest(call("/api/outils/en-tetes?url=x.fr", { referer: `${SITE}/outils/en-tetes` })),
);
check(
  "extension WordPress officielle sur /api/scan : admise",
  anonymousAllowed(call("/api/scan?url=exemple.fr", { "user-agent": "Konsent-WordPress/1.0.0" })),
);
check(
  "agent WordPress sur une autre route fermée : refusé",
  !anonymousAllowed(call("/api/evidence?url=exemple.fr", { "user-agent": "Konsent-WordPress/1.0.0" })),
);
check("route ouverte : toujours admise", anonymousAllowed(call("/api/vendors")));

let reached = false;
const gated = withApiAuth("scan:read", async () => {
  reached = true;
  return Response.json({ ok: true });
});
const refusedCall = await gated(call("/api/scan?url=exemple.fr"));
check(
  "withApiAuth : 401 NO_KEY sans clé, gestionnaire jamais atteint",
  refusedCall.status === 401 && (await refusedCall.json()).code === "NO_KEY" && !reached,
);
const sitePage = await gated(call("/api/scan?url=exemple.fr", { "sec-fetch-site": "same-origin" }));
check("withApiAuth : page du site servie", sitePage.status === 200 && reached);

/* ═════════════════════ 5. clés en libre-service ═════════════════════════ */

console.log("\nClés d'API en libre-service");

const self = inMemoryApiKeyStore();
const owner = { id: "org-self", plan: "starter" };
const created = await createKey(self, owner, { label: "  CI   préproduction ", scopes: ["scan:read", "inconnue"] });
check("création : acceptée", created.ok);
check("création : secret au format kzc_", created.ok && created.secret.startsWith(KEY_PREFIX));
check("création : nom normalisé", created.ok && created.key.label === "CI préproduction");
check("création : portée inconnue écartée", created.ok && created.key.scopes.join() === "scan:read");
check(
  "création : quota fixé par l'offre, pas par l'utilisateur",
  created.ok && created.key.monthlyQuota === apiQuotaFor("starter"),
);
const stored = (await self.listForOrg(owner.id))[0];
check(
  "le secret n'est jamais stocké, seule son empreinte",
  created.ok && stored && !JSON.stringify(stored).includes(created.secret) &&
    stored.fingerprint === fingerprintKey(created.secret),
);
check(
  "la vue de liste ne porte ni secret ni empreinte",
  created.ok &&
    !JSON.stringify(await listKeys(self, owner.id)).includes(created.secret) &&
    !JSON.stringify(await listKeys(self, owner.id)).includes(stored?.fingerprint ?? "§"),
);
if (created.ok) {
  const authOk = await authenticate(
    new Request("https://konsent.kayzen-lyon.com/api/scan?url=exemple.fr", {
      headers: { authorization: `Bearer ${created.secret}` },
    }),
    "scan:read",
    self,
  );
  check("la clé créée authentifie aussitôt", authOk.kind === "accepted");
}
check("nom vide refusé", !(await createKey(self, owner, { label: "   ", scopes: undefined })).ok);
check("nom trop long refusé", normalizeLabel("x".repeat(61)) === null);
check("aucune portée valide : refusé", normalizeScopes(["inconnue"]) === null);
check("portées absentes : toutes", (normalizeScopes(undefined) ?? []).length === SCOPES.length);

check("révocation par un autre compte : refusée", !(await self.revokeOwned(stored?.id ?? "", "org-autre")));
check("révocation par le titulaire : acceptée", await self.revokeOwned(stored?.id ?? "", owner.id));
check("double révocation : refusée", !(await self.revokeOwned(stored?.id ?? "", owner.id)));

for (let i = 0; i < MAX_ACTIVE_API_KEYS; i += 1) await createKey(self, owner, { label: `clé ${i}`, scopes: undefined });
const tooMany = await createKey(self, owner, { label: "une de trop", scopes: undefined });
check("plafond de clés actives appliqué", !tooMany.ok && tooMany.error === "TOO_MANY");
check(
  "quotas croissants avec l'offre",
  API_MONTHLY_QUOTA.libre < API_MONTHLY_QUOTA.starter &&
    API_MONTHLY_QUOTA.starter < API_MONTHLY_QUOTA.pro &&
    API_MONTHLY_QUOTA.pro < API_MONTHLY_QUOTA.agence,
);
check("/api/compte/cles reste hors de la surface publique", INTERNAL_ROUTES.includes("/api/compte/cles"));

/* ══════════════ 6. tables créées par l'application elle-même ══════════════ */

console.log("\nCréation paresseuse des tables des clés");
const SCHEMA_SQL = readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8").replace(/\s+/g, " ");
check("quatre instructions (deux tables, leurs index)", KEY_TABLES_DDL.length >= 4);
check(
  "uniquement des create table / index if not exists",
  KEY_TABLES_DDL.every((q) => /^create (table|index) if not exists /.test(q) && !/\b(alter|drop|truncate)\b|delete from/i.test(q)),
);
check(
  "copie exacte de db/schema.sql",
  KEY_TABLES_DDL.every((q) => SCHEMA_SQL.includes(q.replace(/\s+/g, " "))),
);

/* ────────────────────────────────────────────────────────────────────────── */

console.log(
  failures === 0
    ? "\nContrôles de l'API : tous passés."
    : `\n${failures} contrôle(s) en échec.`,
);
process.exit(failures === 0 ? 0 : 1);
