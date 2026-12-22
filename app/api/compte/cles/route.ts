import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { SESSION_COOKIE, getAccounts } from "@/lib/accounts";
import { CREATE_KEY_ERRORS, createKey, listKeys } from "@/lib/api/self-service";
import { getApiKeyStore } from "@/lib/api/store";
import { DISCLAIMER_SHORT } from "@/lib/disclaimer";
import { sameOrigin } from "@/lib/security/origin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Clés d'API en libre-service.
 *
 *   GET  /api/compte/cles                          → clés du compte (sans secret ni empreinte)
 *   POST /api/compte/cles  { action: "create", label, scopes }  → secret affiché une seule fois
 *   POST /api/compte/cles  { action: "revoke", id }             → révocation immédiate
 *
 * Session par cookie et contrôle d'origine, jamais de clé d'API : une clé ne
 * doit pas pouvoir créer d'autres clés. Les réponses ne sont jamais mises en
 * cache, puisque l'une d'elles porte un secret.
 */

const NO_STORE = { "Cache-Control": "no-store" };

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json({ ...body, disclaimer: DISCLAIMER_SHORT }, { status, headers: NO_STORE });
}

async function currentAccount() {
  const accounts = getAccounts();
  if (!accounts.available) return null;
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return accounts.accountForSession(token).catch(() => null);
}

export async function GET() {
  const account = await currentAccount();
  if (!account) return json({ error: "Connexion requise." }, 401);
  const store = getApiKeyStore();
  if (!store.available) return json({ error: store.reason }, 503);
  return json({ keys: await listKeys(store, account.id) });
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: "Origine refusée." }, 403);

  const account = await currentAccount();
  if (!account) return json({ error: "Connexion requise." }, 401);

  const store = getApiKeyStore();
  if (!store.available) return json({ error: store.reason }, 503);

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object") throw new Error("corps");
    body = parsed as Record<string, unknown>;
  } catch {
    return json({ error: "Corps JSON attendu." }, 400);
  }

  try {
    if (body["action"] === "create") {
      const outcome = await createKey(store, account, { label: body["label"], scopes: body["scopes"] });
      if (!outcome.ok) return json({ error: CREATE_KEY_ERRORS[outcome.error], code: outcome.error }, 400);
      return json({ secret: outcome.secret, key: outcome.key }, 201);
    }

    if (body["action"] === "revoke") {
      const id = typeof body["id"] === "string" ? body["id"] : "";
      const revoked = await store.revokeOwned(id, account.id);
      if (!revoked) return json({ error: "Clé introuvable ou déjà révoquée." }, 404);
      return json({ revoked: true });
    }
  } catch (error) {
    console.error("[compte] clés d'API", error);
    return json({ error: "L'opération n'a pas abouti. Réessayez dans un instant." }, 500);
  }

  return json({ error: "Action inconnue : « create » ou « revoke »." }, 400);
}
