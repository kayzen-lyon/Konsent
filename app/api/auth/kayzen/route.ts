import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { SESSION_COOKIE, SESSION_MAX_AGE_SECONDS, getAccounts } from "@/lib/accounts";
import { linkCompte } from "@/lib/pro";
import { compteKayzen, connexionUrl, paiementUrl } from "@/lib/pro/compte";
import { siteOrigin } from "@/lib/security/origin";
import { RATE_RULES, limitByIp } from "@/lib/security/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Connexion par le compte KAYZEN.
 *
 *   GET /api/auth/kayzen               → ouvre l'espace Konsent
 *   GET /api/auth/kayzen?suite=payer   → relie les comptes, puis ouvre le paiement de Konsent Pro
 *
 * Le compte KAYZEN a déjà prouvé l'adresse (lien reçu par e-mail). Session Konsent ouverte : c'est
 * CE compte qui est relié, même si l'adresse diffère. Sinon, le compte Konsent de la même adresse est
 * ouvert, ou créé. Le lien est posé AVANT le paiement : aucun achat ne reste sans compte à servir.
 */
export async function GET(request: Request) {
  const origin = siteOrigin();
  const to = (url: string) => {
    const r = NextResponse.redirect(url, 303);
    r.headers.set("Cache-Control", "no-store");
    return r;
  };

  const limited = await limitByIp(request, RATE_RULES.kayzenIp);
  if (limited) return limited;

  const accounts = getAccounts();
  if (!accounts.available) return to(`${origin}/connexion?erreur=indisponible`);

  const params = new URL(request.url).searchParams;
  const suite = params.get("suite") === "payer" ? ("payer" as const) : null;

  try {
    const compte = await compteKayzen(request.headers.get("cookie"));
    if (!compte) {
      // Déjà revenu une fois du compte KAYZEN : ne pas tourner en rond.
      return to(params.has("retour") ? `${origin}/connexion?erreur=kayzen` : connexionUrl(origin, suite));
    }

    const current = (await cookies()).get(SESSION_COOKIE)?.value;
    let account = current ? await accounts.accountForSession(current) : null;
    let sessionToken: string | null = null;
    if (!account) {
      const opened = await accounts.openVerifiedSession(compte.email);
      account = opened.account;
      sessionToken = opened.sessionToken;
    }

    const status = await linkCompte(account.id, compte.id);
    const response = to(suite && !status.active ? paiementUrl(origin) : `${origin}/espace${suite ? "?pro=actif" : ""}`);
    if (sessionToken) {
      response.cookies.set(SESSION_COOKIE, sessionToken, {
        httpOnly: true,
        secure: true,
        sameSite: "lax",
        path: "/",
        maxAge: SESSION_MAX_AGE_SECONDS,
      });
    }
    return response;
  } catch (error) {
    console.error("Connexion par le compte KAYZEN en échec :", error);
    return to(`${origin}/connexion?erreur=technique`);
  }
}
