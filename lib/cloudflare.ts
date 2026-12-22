/**
 * Liaisons du Worker (`wrangler.jsonc`), telles qu'OpenNext les range pour la requête en cours.
 *
 * Lues par le symbole global plutôt que par `getCloudflareContext()`, qui LÈVE hors de Cloudflare :
 * en développement, au build et dans les contrôles, l'absence de liaison est un état normal.
 */
const CONTEXT = Symbol.for("__cloudflare-context__");

export function binding<T>(name: string): T | null {
  const context = (globalThis as Record<symbol, unknown>)[CONTEXT] as
    | { env?: Record<string, unknown> }
    | undefined;
  return (context?.env?.[name] as T | undefined) ?? null;
}
