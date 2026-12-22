import { MAX_ACTIVE_API_KEYS, apiQuotaFor, type PlanId } from "../billing/plans";
import { generateKey, isValidScope } from "./keys";
import { SCOPES, type Scope } from "./registry";
import type { ApiKeyStore } from "./store";

/**
 * Clés d'API en libre-service, depuis l'espace connecté.
 *
 * Jusqu'au 22/12/2026, une clé s'attribuait à la main, en base. Ce module est
 * la délivrance : création nommée, portées choisies, quota fixé par l'offre,
 * révocation, dernière utilisation. Il ne fait qu'orchestrer `keys.ts` et le
 * magasin : le secret est généré, montré UNE fois dans la réponse de
 * création, et seule son empreinte SHA-256 est conservée.
 *
 * Le quota n'est pas un choix de l'utilisateur : il découle de l'offre du
 * compte au moment de la création (`apiQuotaFor`). Le laisser saisir
 * reviendrait à laisser chacun fixer son propre plafond.
 */

export const LABEL_MAX = 60;

export interface ApiKeyView {
  id: string;
  label: string;
  hint: string;
  scopes: readonly Scope[];
  monthlyQuota: number;
  /** Appels comptés sur les 30 derniers jours. */
  used: number;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

export type CreateKeyError = "LABEL" | "SCOPES" | "TOO_MANY";

export const CREATE_KEY_ERRORS: Record<CreateKeyError, string> = {
  LABEL: `Donnez un nom à la clé (1 à ${LABEL_MAX} caractères), par exemple « CI préproduction ».`,
  SCOPES: "Choisissez au moins une portée.",
  TOO_MANY: `Ce compte a déjà ${MAX_ACTIVE_API_KEYS} clés actives. Révoquez-en une avant d'en créer une autre.`,
};

/** Nom lisible, sans caractère de contrôle : il s'affiche tel quel dans la liste. */
export function normalizeLabel(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const label = raw.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (label.length === 0 || label.length > LABEL_MAX) return null;
  return label;
}

/** Portées demandées, dédoublonnées, inconnues écartées. Absentes : toutes. */
export function normalizeScopes(raw: unknown): Scope[] | null {
  if (raw === undefined || raw === null) return [...SCOPES];
  if (!Array.isArray(raw)) return null;
  const scopes = [...new Set(raw.filter((s): s is string => typeof s === "string"))].filter(isValidScope);
  return scopes.length > 0 ? scopes : null;
}

export async function listKeys(store: ApiKeyStore, orgId: string): Promise<ApiKeyView[]> {
  const records = await store.listForOrg(orgId);
  return Promise.all(
    records.map(async (r) => ({
      id: r.id,
      label: r.label,
      hint: r.hint,
      scopes: r.scopes,
      monthlyQuota: r.monthlyQuota,
      used: r.revokedAt ? 0 : (await store.usage(r)).used,
      createdAt: r.createdAt,
      lastUsedAt: r.lastUsedAt,
      revokedAt: r.revokedAt,
    })),
  );
}

export async function createKey(
  store: ApiKeyStore,
  account: { id: string; plan: PlanId },
  input: { label: unknown; scopes: unknown },
): Promise<{ ok: true; secret: string; key: ApiKeyView } | { ok: false; error: CreateKeyError }> {
  const label = normalizeLabel(input.label);
  if (!label) return { ok: false, error: "LABEL" };
  const scopes = normalizeScopes(input.scopes);
  if (!scopes) return { ok: false, error: "SCOPES" };

  const existing = await store.listForOrg(account.id);
  if (existing.filter((k) => !k.revokedAt).length >= MAX_ACTIVE_API_KEYS) {
    return { ok: false, error: "TOO_MANY" };
  }

  const generated = generateKey();
  const record = await store.create({
    orgId: account.id,
    label,
    hint: generated.hint,
    fingerprint: generated.fingerprint,
    scopes,
    monthlyQuota: apiQuotaFor(account.plan),
  });

  return {
    ok: true,
    // Seule occurrence du secret en clair : il n'est ni journalisé ni stocké.
    secret: generated.secret,
    key: {
      id: record.id,
      label: record.label,
      hint: record.hint,
      scopes: record.scopes,
      monthlyQuota: record.monthlyQuota,
      used: 0,
      createdAt: record.createdAt,
      lastUsedAt: null,
      revokedAt: null,
    },
  };
}
