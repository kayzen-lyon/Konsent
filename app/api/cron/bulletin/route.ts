import { DISCLAIMER_SHORT } from "@/lib/disclaimer";
import { cronAuthorised } from "@/lib/cron/auth";
import { emailConfigured, sendEmail, weeklyBulletinEmail } from "@/lib/email";
import { buildWeeklyBulletin, bulletinLines } from "@/lib/monitoring/bulletin";
import { siteOrigin } from "@/lib/security/origin";
import { getStorage } from "@/lib/storage";

export const dynamic = "force-dynamic";

/** Domaines lus par page. */
const PAGE_SIZE = 50;

/**
 * Plafond par exécution. Chaque domaine coûte deux sous-requêtes (historique,
 * envoi) et presque aucun CPU : 400 domaines tiennent largement dans une
 * invocation. Au-delà, le reste est signalé (`remaining`) plutôt que coupé
 * en silence — et il faudra alors paginer sur plusieurs déclenchements.
 */
const MAX_PER_RUN = 400;

/** Historique lu par domaine : une semaine d'analyses quotidiennes et la référence. */
const HISTORY_DEPTH = 30;

/**
 * Bulletin du lundi.
 *
 *   GET /api/cron/bulletin   (cron Cloudflare, lundi matin — `cloudflare/worker.ts`)
 *
 * Pour chaque domaine surveillé dont l'adresse d'alerte est confirmée : ce
 * qui a changé en sept jours (nouveaux traceurs, destinataires apparus, refus
 * respecté ou non). Ne relance aucune analyse : il lit l'historique que la
 * surveillance horaire a déjà écrit, d'où un coût quasi nul.
 */
export async function GET(request: Request) {
  if (!cronAuthorised(request)) {
    return Response.json({ error: "Non autorisé." }, { status: 401 });
  }

  const storage = getStorage();
  if (!storage.available) {
    return Response.json({ skipped: true, reason: storage.reason, disclaimer: DISCLAIMER_SHORT });
  }
  // Annoncé, pas tu : sans expéditeur, rien ne part, et la réponse le dit.
  if (!emailConfigured()) {
    return Response.json({
      skipped: true,
      reason: "Envoi d'e-mails non configuré (liaison EMAIL, ou RESEND_API_KEY et KONSENT_MAIL_FROM).",
      disclaimer: DISCLAIMER_SHORT,
    });
  }

  const now = new Date();
  const weekLabel = new Date(now.getTime() - 6 * 86_400_000).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    timeZone: "Europe/Paris",
  });
  const origin = siteOrigin();

  let sent = 0;
  let failed = 0;
  let skipped = 0;
  let seen = 0;
  let cursor: string | null = null;
  let remaining = false;

  while (seen < MAX_PER_RUN) {
    const page = await storage.bulletinDomains(cursor, PAGE_SIZE);
    if (page.length === 0) break;

    for (const domain of page) {
      cursor = domain.id;
      if (seen >= MAX_PER_RUN) {
        remaining = true;
        break;
      }
      seen += 1;
      try {
        // Garde redondante avec la requête : une adresse non confirmée ne
        // reçoit rien, même si la sélection venait à changer.
        if (!domain.alertEmailConfirmedAt) {
          skipped += 1;
          continue;
        }
        const history = await storage.history(domain.id, HISTORY_DEPTH);
        const bulletin = buildWeeklyBulletin({ hostname: domain.hostname, history, now });
        // Rien à dire : jamais analysé, ou surveillance mensuelle sans
        // analyse cette semaine. Un bulletin vide chaque lundi apprend à ne
        // plus les ouvrir.
        if (!bulletin.latest || (bulletin.scansThisWeek === 0 && domain.frequency === "monthly")) {
          skipped += 1;
          continue;
        }
        const message = weeklyBulletinEmail({
          hostname: domain.hostname,
          weekLabel,
          lines: bulletinLines(bulletin),
          quiet: bulletin.quiet,
          reportUrl: `${origin}/surveillance?domaine=${encodeURIComponent(domain.hostname)}`,
        });
        const delivery = await sendEmail({ ...message, to: domain.alertEmail });
        if (delivery.sent) sent += 1;
        else {
          failed += 1;
          console.error(`Bulletin non délivré pour ${domain.hostname} : ${delivery.reason ?? "motif inconnu"}.`);
        }
      } catch (error) {
        failed += 1;
        console.error(`Bulletin non préparé pour ${domain.hostname}.`, error);
      }
    }
    if (page.length < PAGE_SIZE) break;
  }

  return Response.json(
    { disclaimer: DISCLAIMER_SHORT, seen, sent, failed, skipped, remaining },
    { headers: { "Cache-Control": "no-store" } },
  );
}
