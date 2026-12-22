import { DISCLAIMER_SHORT } from "@/lib/disclaimer";
import { alertEmail, refusalAlertEmail, sendEmail } from "@/lib/email";
import { cronAuthorised } from "@/lib/cron/auth";
import { newRefusalBreaches } from "@/lib/monitoring/refusal";
import { runVerdictScan } from "@/lib/engine/orchestrate";
import { ScanError } from "@/lib/engine/scan";
import { createBaseline } from "@/lib/monitoring/baseline";
import { alertSummary, diffAgainstBaseline, type DiffResult } from "@/lib/monitoring/diff";
import { getStorage, nextRun, type MonitoredDomain, type Storage } from "@/lib/storage";
import { deliverWebhook, type WebhookAlert } from "@/lib/webhooks";
import { dbConfigured } from "@/lib/db";
import { siteOrigin } from "@/lib/security/origin";
import { purgeUnconfirmedSubscribers, sendMonthlyDigest } from "@/lib/newsletter";
import { refreshProLinks } from "@/lib/pro";
import { purgeExpiredSharedReports } from "@/lib/report/shared";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Nombre de domaines traités par exécution.
 *
 * Le cron Cloudflare passe toutes les heures (`wrangler.jsonc`) : de petits
 * lots fréquents plutôt qu'un gros lot quotidien. Une analyse est surtout de
 * l'attente réseau (non décomptée du temps CPU), mais l'évaluation du HTML et
 * l'initialisation de Next en consomment ; douze domaines par passage restent
 * en deçà des 30 s de CPU d'une invocation Workers Paid, et 288 analyses par
 * jour couvrent la capacité annoncée, Konsent Pro compris. `KONSENT_CRON_BATCH` l'ajuste
 * (1 à 25) sans redéploiement de code.
 */
function batchSize(): number {
  const raw = Number.parseInt(process.env["KONSENT_CRON_BATCH"] ?? "", 10);
  return Number.isFinite(raw) && raw >= 1 && raw <= 25 ? raw : 12;
}

/**
 * Au-delà, on n'entame plus de nouveau domaine : une analyse peut attendre
 * le worker 110 s puis se replier sur le moteur statique. Les domaines non
 * traités restent échus et passent au prochain cron, au lieu d'être coupés
 * en plein travail par la limite de 300 s.
 */
const STOP_STARTING_AFTER_MS = 140_000;

/**
 * Envoi au webhook du domaine, s'il y en a un. `null` : aucun webhook.
 * Ne lève jamais : un webhook en panne ne coûte pas son tour aux suivants.
 */
async function notifyWebhook(
  storage: Storage,
  domain: MonitoredDomain,
  alert: WebhookAlert,
): Promise<boolean | null> {
  try {
    const hook = await storage.getWebhook(domain.id);
    if (!hook) return null;
    const delivery = await deliverWebhook(hook, alert);
    const status = delivery.sent
      ? `alerte envoyée (${delivery.status})`
      : `échec : ${delivery.reason ?? "motif inconnu"}`;
    if (!delivery.sent) console.error(`Webhook non délivré pour ${domain.hostname} : ${status}.`);
    await storage.recordWebhookAttempt(domain.id, status).catch(() => undefined);
    return delivery.sent;
  } catch (error) {
    console.error(`Webhook non délivré pour ${domain.hostname}.`, error);
    return false;
  }
}

/**
 * Surveillance planifiée.
 *
 *   GET /api/cron/monitor   (cron Cloudflare, toutes les heures — `cloudflare/worker.ts`)
 *
 * Pour chaque domaine échu : nouvelle analyse, comparaison à la dernière
 * référence connue, enregistrement de l'historique, et alerte en cas de
 * régression. La purge de rétention s'exécute à chaque passage — une durée
 * de conservation annoncée mais non appliquée serait un manquement.
 */
export async function GET(request: Request) {
  if (!cronAuthorised(request)) {
    return Response.json({ error: "Non autorisé." }, { status: 401 });
  }
  const startedAt = Date.now();

  // Indépendants de la surveillance : lettre mensuelle et purges de
  // rétention (inscriptions non confirmées, liens de partage expirés).
  const newsletter = await sendMonthlyDigest(new Date());
  const purgedUnconfirmedSubscribers = await purgeUnconfirmedSubscribers();
  const purgedSharedReports = dbConfigured()
    ? await purgeExpiredSharedReports().catch(() => 0)
    : 0;
  const refreshedPro = await refreshProLinks().catch((error: unknown) => {
    console.error("Droits Konsent Pro non relus.", error);
    return 0;
  });
  const extra = { newsletter, purgedUnconfirmedSubscribers, purgedSharedReports, refreshedPro };

  const storage = getStorage();
  if (!storage.available) {
    return Response.json(
      { skipped: true, reason: storage.reason, disclaimer: DISCLAIMER_SHORT, ...extra },
      { status: 200 },
    );
  }

  // Origine canonique, jamais l'en-tête Host : ces liens partent par e-mail.
  const origin = siteOrigin();
  const due = await storage.dueDomains(batchSize());
  const results: unknown[] = [];

  let deferred = 0;
  for (const domain of due) {
    if (Date.now() - startedAt > STOP_STARTING_AFTER_MS) {
      deferred += 1;
      continue;
    }
    try {
      // Le mode est déjà enregistré avec chaque scan (`engineMode` plus bas) :
      // c'est ce qui permet au différentiel de refuser de conclure quand la
      // veille bascule d'un moteur à l'autre, plutôt que d'envoyer une alerte
      // nominative pour des régressions qui n'ont pas eu lieu.
      const { result: scan } = await runVerdictScan(domain.hostname);
      // Référence détaillée (cookies de traceurs, ce qui survit au refus) :
      // elle reste en base et nourrit le bulletin du lundi.
      const baseline = createBaseline(scan, { detailed: true });
      // Référence prise dans le MÊME moteur : sinon un passage dégradé
      // (statique) devient la référence, les deux comparaisons qui l'entourent
      // sont non concluantes, et une régression apparue entre-temps est
      // absorbée sans jamais déclencher d'alerte.
      const previous = await storage.latestScan(domain.id, scan.mode);

      await storage.recordScan({
        domainId: domain.id,
        scannedAt: scan.scannedAt,
        engineMode: scan.mode,
        rulepackVersion: scan.rulepackVersion,
        score: scan.score,
        grade: scan.grade,
        cappedBy: scan.cappedBy ?? null,
        findingCount: scan.findings.length,
        criticalCount: scan.findings.filter((f) => f.severity === "CRITICAL").length,
        vendorCount: scan.vendors.length,
        outsideEeaCount: scan.outsideEea.length,
        baseline,
      });

      let regressions = 0;
      let delivered = false;
      let webhookDelivered: boolean | null = null;
      let diff: DiffResult | null = null;
      if (previous) {
        diff = diffAgainstBaseline(previous.baseline, scan);
        regressions = diff.regressions;
      }

      // Alerte immédiate : un traceur agit encore après un refus explicite,
      // et ce n'était pas le cas à l'analyse précédente du même moteur. Elle
      // part dès le premier passage : un site qui ignore le refus doit le
      // savoir tout de suite, pas au bulletin du lundi.
      const refusalBreaches = newRefusalBreaches(previous?.baseline ?? null, baseline);

      if (refusalBreaches.length > 0 || regressions > 0) {
        const observedAt = new Date().toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" });
        const summary =
          refusalBreaches.length > 0
            ? `Refus non respecté sur ${domain.hostname} : ${refusalBreaches.length} élément(s) actif(s) après le clic sur le refus (${refusalBreaches.slice(0, 3).join(" ; ")}${refusalBreaches.length > 3 ? " ; …" : ""}).`
            : ((diff && alertSummary(diff)) ?? "Régressions détectées.");

        await storage.recordAlert({
          domainId: domain.id,
          kind: "regression",
          regressionCount: Math.max(regressions, refusalBreaches.length),
          summary,
          changes: diff ? diff.changes.filter((c) => c.regression) : [],
        });

        // L'alerte était jusqu'ici enregistrée en base et jamais envoyée :
        // le client payait pour être prévenu et ne l'était pas. L'envoi est
        // tenté ici, et son ÉCHEC est journalisé plutôt que tu — une alerte
        // réputée partie mais jamais envoyée donne une fausse assurance,
        // ce qui est pire que pas d'alerte.
        const reportUrl = `${origin}/surveillance?domaine=${encodeURIComponent(domain.hostname)}`;

        // Double opt-in : une adresse non confirmée ne reçoit RIEN. Sans
        // cette garde, inscrire l'adresse d'un tiers suffirait à lui faire
        // recevoir des alertes qu'il n'a jamais demandées.
        if (domain.alertEmailConfirmedAt) {
          const message =
            refusalBreaches.length > 0
              ? refusalAlertEmail({
                  hostname: domain.hostname,
                  items: refusalBreaches,
                  otherRegressions: Math.max(0, regressions - 1),
                  observedAt,
                  reportUrl,
                })
              : alertEmail({ hostname: domain.hostname, summary, observedAt, reportUrl });
          const delivery = await sendEmail({ ...message, to: domain.alertEmail });
          if (!delivery.sent) {
            console.error(
              `Alerte non délivrée pour ${domain.hostname} : ${delivery.reason ?? "motif inconnu"}.`,
            );
          }
          delivered = delivery.sent;
        } else {
          console.error(`Alerte non envoyée pour ${domain.hostname} : adresse d'alerte non confirmée.`);
        }

        // Webhook : tenté indépendamment du courriel, jamais bloquant. Son
        // échec est journalisé et noté sur le webhook, pas propagé.
        webhookDelivered = await notifyWebhook(storage, domain, {
          hostname: domain.hostname,
          summary,
          regressions: Math.max(regressions, refusalBreaches.length),
          observedAt,
          reportUrl,
        });
      }

      await storage.scheduleNext(domain.id, nextRun(domain.frequency));

      results.push({
        hostname: domain.hostname,
        ok: true,
        score: scan.score,
        grade: scan.grade,
        regressions,
        refusalBreaches: refusalBreaches.length,
        alertDelivered: delivered,
        webhookDelivered,
        firstRun: previous === null,
      });
    } catch (error) {
      // Un domaine injoignable ne doit pas bloquer les suivants, ni faire
      // perdre son tour au domaine : on replanifie quand même.
      await storage.recordAlert({
        domainId: domain.id,
        kind: "scan_failed",
        regressionCount: 0,
        summary:
          error instanceof ScanError
            ? `Analyse impossible : ${error.message}`
            : "Analyse impossible pour une raison inattendue.",
        changes: [],
      });
      await storage.scheduleNext(domain.id, nextRun(domain.frequency));

      results.push({
        hostname: domain.hostname,
        ok: false,
        error: error instanceof ScanError ? error.message : "échec",
      });
    }
  }

  const purged = await storage.purgeExpired().catch(() => 0);

  return Response.json(
    {
      disclaimer: DISCLAIMER_SHORT,
      processed: results.length,
      deferred,
      purgedHistoryRows: purged,
      ...extra,
      results,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
