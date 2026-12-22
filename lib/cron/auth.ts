import { timingSafeEqual } from "node:crypto";

/**
 * Autorisation des tâches planifiées.
 *
 * Deux chemins, et seulement deux :
 *
 *  1. `Authorization: Bearer <CRON_SECRET>` — appel manuel ou planificateur
 *     externe. Sans secret configuré, ce chemin est fermé.
 *  2. Le jeton d'invocation interne posé par le gestionnaire `scheduled` du
 *     Worker (`cloudflare/worker.ts`). Il est tiré au hasard à chaque
 *     déclenchement, vit dans la mémoire de l'isolat le temps de l'appel, et
 *     la requête ne quitte jamais le Worker : personne au-dehors ne peut le
 *     connaître. C'est ce qui permet au cron Cloudflare de tourner sans
 *     dépendre d'un secret partagé.
 */

export const SCHEDULED_HEADER = "x-konsent-scheduled";

const REGISTRY = Symbol.for("konsent.scheduled-tokens");

function tokens(): Set<string> {
  const g = globalThis as unknown as Record<symbol, Set<string> | undefined>;
  g[REGISTRY] ??= new Set<string>();
  return g[REGISTRY];
}

/** Émis par le gestionnaire `scheduled`, retiré dès la réponse rendue. */
export function issueScheduledToken(): { token: string; revoke: () => void } {
  const token = crypto.randomUUID() + crypto.randomUUID();
  tokens().add(token);
  return { token, revoke: () => tokens().delete(token) };
}

function equal(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  // Longueurs en octets, pas en caractères : timingSafeEqual lève sinon.
  return x.length === y.length && timingSafeEqual(x, y);
}

export function cronAuthorised(request: Request): boolean {
  const scheduled = request.headers.get(SCHEDULED_HEADER);
  if (scheduled && tokens().has(scheduled)) return true;

  const expected = process.env["CRON_SECRET"];
  if (!expected) return false;
  const header = request.headers.get("authorization") ?? "";
  const provided = header.startsWith("Bearer ") ? header.slice(7) : "";
  return equal(provided, expected);
}
