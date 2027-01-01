/**
 * Arrêt d'une analyse qui dépasse son délai.
 *
 * Le worker compte ses analyses pour ne pas saturer la machine, et cesse de
 * compter une analyse dès qu'il y a répondu. Si des navigateurs tournent
 * encore à cet instant, ils échappent à la limite : quelques pages qui ne se
 * stabilisent jamais suffisent alors à empiler les Chromium.
 *
 * Règle vérifiée : quand la réponse part, plus aucun navigateur n'est ouvert,
 * et aucun ne s'ouvre ensuite. Chromium est remplacé par un navigateur factice :
 * ni réseau, ni installation de Playwright.
 */
import { setTimeout as sleep } from "node:timers/promises";

process.env.KONSENT_WORKER_TIMEOUT_MS = "150";
process.env.KONSENT_WORKER_SECRET = "jeton-de-test";

// La même instance de playwright-core que celle du worker.
const resolved = import.meta.resolve("playwright-core", new URL("../worker/src/index.ts", import.meta.url));
const { chromium } = await import(resolved);
const { handleWorkerRequest } = await import("../worker/src/handler.ts");

let failures = 0;
const check = (label, condition, detail) => {
  if (condition) console.log(`  ✓ ${label}`);
  else {
    failures += 1;
    console.error(`  ✗ ${label}${detail ? ` — ${detail}` : ""}`);
  }
};

/** Remplace `chromium.launch` ; `newContext` décide du sort de chaque phase. */
function fakeChromium({ launchMs = 0, closeMs = 20, newContext }) {
  const state = { launched: 0, closed: 0 };
  chromium.launch = async () => {
    const rank = (state.launched += 1);
    await sleep(launchMs);
    let interrupt;
    const interrupted = new Promise((_, reject) => {
      interrupt = () => reject(new Error("Target closed"));
    });
    interrupted.catch(() => {});
    let closing;
    return {
      newContext: () => (newContext ? newContext(rank, interrupted) : interrupted),
      close: () =>
        (closing ??= (async () => {
          await sleep(closeMs);
          state.closed += 1;
          interrupt();
        })()),
    };
  };
  return state;
}

const scan = (launch) =>
  handleWorkerRequest(
    {
      method: "POST",
      path: "/scan",
      authorization: "Bearer jeton-de-test",
      body: JSON.stringify({ url: "https://exemple.fr/" }),
    },
    { launch },
  );

/** Un blocage du worker doit faire échouer l'essai, pas le figer. */
const bounded = (promise) => Promise.race([promise, sleep(6_000, { status: "bloqué", body: {} })]);

async function verify(label, launch, fake, { launches, message }) {
  console.log(`\n${label}`);
  const state = fakeChromium(fake);
  const response = await bounded(scan(launch));
  const open = state.launched - state.closed;
  check("la réponse est un échec", response.status === 502, `statut ${response.status}`);
  check(`motif : ${message}`, String(response.body.error).includes(message), String(response.body.error));
  check("aucun navigateur ouvert quand la réponse part", open === 0, `${open} encore ouvert(s)`);
  await sleep(300);
  check(`${launches} navigateur(s) lancé(s), pas un de plus ensuite`, state.launched === launches, `${state.launched} lancé(s)`);
  check("tous fermés", state.closed === state.launched, `${state.closed}/${state.launched}`);
}

await verify("Délai dépassé, phases l'une après l'autre", {}, {}, { launches: 1, message: "Analyse interrompue" });
await verify("Délai dépassé, phases en parallèle", { parallel: true }, {}, { launches: 3, message: "Analyse interrompue" });
await verify("Délai dépassé pendant le lancement", {}, { launchMs: 250 }, { launches: 1, message: "Analyse interrompue" });
await verify("Fermeture plus lente que 3 s", {}, { closeMs: 3_300 }, { launches: 1, message: "Analyse interrompue" });
await verify(
  "Une phase échoue, les deux autres tournent encore",
  { parallel: true },
  { newContext: (rank, interrupted) => (rank === 1 ? Promise.reject(new Error("site injoignable")) : interrupted) },
  { launches: 3, message: "site injoignable" },
);

console.log(failures === 0 ? "\nArrêt du worker : tous les contrôles passés." : `\n${failures} contrôle(s) en échec.`);
process.exit(failures === 0 ? 0 : 1);
