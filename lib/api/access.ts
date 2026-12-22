import { siteOrigin } from "../security/origin";
import { API_ROUTES } from "./registry";

/**
 * Qui peut appeler sans clé une route qui consomme des ressources ?
 *
 * Décision de l'éditeur (22/12/2026) : les routes qui lancent une analyse
 * (réseau, navigateur distant, CPU) exigent une clé. Restent ouvertes sans
 * clé : la documentation OpenAPI, les lectures de référentiel, le badge
 * (intégré tel quel sur des sites tiers, mis en cache 24 h) et, surtout,
 * l'analyse de la page d'accueil, qui passe par la page /scan et non par
 * l'API.
 *
 * Deux exceptions, dites sans arrondi :
 *
 *  1. Les pages du site lui-même (analyse en lot, téléchargement JSON du
 *     rapport, archive de preuve, outil d'en-têtes, inscription à la
 *     surveillance). Le navigateur signe ces appels `Sec-Fetch-Site:
 *     same-origin`, ou à défaut `Origin` / `Referer` de notre domaine.
 *  2. L'extension WordPress déjà distribuée, qui interroge `/api/scan` avec
 *     l'agent `Konsent-WordPress/…` et promettait « sans clé ni compte ».
 *     La fermer casserait des tableaux de bord installés chez des tiers.
 *
 * Ces en-têtes se falsifient depuis un script : ce n'est PAS un contrôle
 * d'accès contre un acteur déterminé — la limite de débit par adresse IP
 * reste ce qui protège les ressources. C'est le contrat de l'API : un
 * intégrateur appelle avec une clé, attribuée, comptée et révocable.
 */

const OFFICIAL_CLIENTS: readonly { path: string; userAgentPrefix: string }[] = [
  { path: "/api/scan", userAgentPrefix: "Konsent-WordPress/" },
];

function hostOf(value: string | null): string | null {
  if (!value) return null;
  try {
    return new URL(value).host;
  } catch {
    return null;
  }
}

/** Appel émis par une page du site lui-même. */
export function isFirstPartyRequest(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site === "same-origin") return true;
  // `cross-site` ou `same-site` (autre sous-domaine de kayzen-lyon.com) :
  // le navigateur l'a dit, on ne cherche pas plus loin.
  if (site) return false;

  const own = new Set([new URL(siteOrigin()).host, new URL(request.url).host]);
  const origin = hostOf(request.headers.get("origin"));
  if (origin) return own.has(origin);
  const referer = hostOf(request.headers.get("referer"));
  return referer !== null && own.has(referer);
}

export function isOfficialClient(request: Request, path: string): boolean {
  const agent = request.headers.get("user-agent") ?? "";
  return OFFICIAL_CLIENTS.some((c) => c.path === path && agent.startsWith(c.userAgentPrefix));
}

/** La route exige-t-elle une clé ? Source : le registre (`open`). */
export function keyRequired(path: string, method: string): boolean {
  const route = API_ROUTES.find((r) => r.path === path && r.method === method.toUpperCase());
  return route ? !route.open : false;
}

/** Un appel anonyme est-il admis sur cette route ? */
export function anonymousAllowed(request: Request): boolean {
  const path = new URL(request.url).pathname;
  if (!keyRequired(path, request.method)) return true;
  return isFirstPartyRequest(request) || isOfficialClient(request, path);
}
