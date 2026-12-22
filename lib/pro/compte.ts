import { COMPTE_URL } from "../kayzen";
import { KONSENT_PRO } from "../billing/plans";

/** Le compte KAYZEN de la personne, lu avec son seul cookie `kz_session`. */
export interface CompteKayzen {
  id: string;
  email: string;
}

const COOKIE = "kz_session";

/** Valeur du cookie, ou `null`. Bornée : elle est recopiée dans un en-tête. */
export function kzSession(cookieHeader: string | null): string | null {
  const raw = (cookieHeader ?? "")
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1);
  return raw && /^[A-Za-z0-9._~%-]{8,512}$/.test(raw) ? raw : null;
}

/** `null` : non connecté. Lève si le compte ne répond pas : les deux cas ne se traitent pas pareil. */
export async function compteKayzen(cookieHeader: string | null): Promise<CompteKayzen | null> {
  const session = kzSession(cookieHeader);
  if (!session) return null;
  const response = await fetch(`${COMPTE_URL}/api/moi`, {
    headers: { cookie: `${COOKIE}=${session}`, accept: "application/json" },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(6_000),
  });
  if (!response.ok) throw new Error(`compte KAYZEN : HTTP ${response.status}`);
  const body = (await response.json()) as { connecte?: boolean; compte?: { id?: unknown; email?: unknown } };
  const id = body.compte?.id;
  const email = body.compte?.email;
  if (!body.connecte || typeof id !== "string" || typeof email !== "string" || !email.includes("@")) return null;
  return { id, email };
}

export function connexionUrl(origin: string, suite: "payer" | null): string {
  const retour = `${origin}/api/auth/kayzen?retour=1${suite ? `&suite=${suite}` : ""}`;
  return `${COMPTE_URL}/connexion?${new URLSearchParams({ site: "konsent", retour })}`;
}

export function paiementUrl(origin: string): string {
  return `${COMPTE_URL}/payer?${new URLSearchParams({
    offre: KONSENT_PRO.offre,
    periode: "mois",
    site: "konsent",
    retour: `${origin}/espace?pro=retour`,
  })}`;
}
