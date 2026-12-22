/**
 * Tâches planifiées du Worker Cloudflare : une expression cron, une route.
 *
 * Les expressions sont celles de `wrangler.jsonc` (`triggers.crons`), à
 * l'identique : Cloudflare transmet au gestionnaire `scheduled` la chaîne
 * exacte qui a déclenché. `scripts/test-cron.mjs` vérifie que les deux
 * listes ne divergent pas.
 *
 * Heures en UTC. Minutes décalées du « pile » pour ne pas tomber sur les
 * pointes de la plateforme.
 */
export const SCHEDULES: Readonly<Record<string, string>> = {
  // Surveillance : toutes les heures, par petits lots (voir la route).
  "23 * * * *": "/api/cron/monitor",
  // Bulletin du lundi : 06:41 UTC, soit 07:41 à Paris en hiver, 08:41 en été.
  "41 6 * * 1": "/api/cron/bulletin",
};

export function routeForCron(cron: string): string | null {
  return SCHEDULES[cron] ?? null;
}
