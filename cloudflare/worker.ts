/**
 * Point d'entrée du Worker `konsent` : celui d'OpenNext, plus le
 * gestionnaire `scheduled`.
 *
 * OpenNext ne produit qu'un gestionnaire `fetch`. Les tâches planifiées de
 * `wrangler.jsonc` resteraient donc lettre morte — c'est ce qui s'est passé
 * après le départ de Vercel : `vercel.json` déclarait le cron, plus personne
 * ne l'exécutait. Ici, chaque déclenchement devient une requête INTERNE vers
 * la route Next correspondante, servie dans le même isolat, sans passer par
 * le réseau : la route est la même que pour un appel manuel, et elle reste
 * la seule à porter la logique.
 *
 * Exclu de `tsc` (il importe la sortie de build `.open-next/worker.js`) ;
 * Wrangler le compile au déploiement. La logique testable vit dans
 * `lib/cron/`.
 */
// @ts-expect-error -- produit par `opennextjs-cloudflare build`, absent avant le build.
import openNext from "../.open-next/worker.js";
import { issueScheduledToken, SCHEDULED_HEADER } from "../lib/cron/auth";
import { routeForCron } from "../lib/cron/schedule";

interface Env {
  KONSENT_SITE_URL?: string;
  [binding: string]: unknown;
}

interface Ctx {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

interface Controller {
  cron: string;
  scheduledTime: number;
}

const handler = openNext as {
  fetch(request: Request, env: Env, ctx: Ctx): Promise<Response>;
};

/** Origine canonique ; l'URL ne sort pas de l'isolat, elle sert au routage de Next. */
function origin(env: Env): string {
  const fromEnv = typeof env.KONSENT_SITE_URL === "string" ? env.KONSENT_SITE_URL.trim() : "";
  return /^https:\/\/[^/]+$/.test(fromEnv) ? fromEnv : "https://konsent.kayzen-lyon.com";
}

const worker = {
  fetch: handler.fetch,

  async scheduled(controller: Controller, env: Env, ctx: Ctx): Promise<void> {
    const path = routeForCron(controller.cron);
    if (!path) {
      console.error(`Tâche planifiée inconnue : « ${controller.cron} ».`);
      return;
    }

    const { token, revoke } = issueScheduledToken();
    try {
      const response = await handler.fetch(
        new Request(`${origin(env)}${path}`, {
          method: "GET",
          headers: { [SCHEDULED_HEADER]: token, "user-agent": "Konsent-Cron/1" },
        }),
        env,
        ctx,
      );
      // Corps lu jusqu'au bout : la route ne travaille que tant qu'on l'écoute.
      const body = await response.text();
      const line = `Tâche ${path} (${controller.cron}) : HTTP ${response.status} — ${body.slice(0, 600)}`;
      if (response.ok) console.log(line);
      else console.error(line);
    } finally {
      revoke();
    }
  },
};

export default worker;
