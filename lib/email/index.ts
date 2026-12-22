/**
 * Envoi d'e-mails.
 *
 * Ce module comble un manque que le contrôle de sincérité des offres a mis au
 * jour : la surveillance enregistrait consciencieusement ses alertes en base,
 * et personne ne les envoyait. Un client payant pour être prévenu qu'un pixel
 * est apparu sur son site ne l'aurait jamais été.
 *
 * Deux principes.
 *
 * 1. Un envoi qui échoue ne casse jamais l'appelant. Le cron de surveillance
 *    traite plusieurs domaines : un fournisseur d'e-mail indisponible ne doit
 *    pas faire tomber la surveillance des autres. Toutes les fonctions
 *    renvoient un résultat, aucune ne lève.
 *
 * 2. Un envoi non effectué se voit. `{ sent: false }` porte toujours un motif,
 *    et l'appelant le persiste. Une alerte réputée envoyée mais jamais partie
 *    est pire que pas d'alerte du tout : elle donne une fausse assurance.
 */

import { binding } from "../cloudflare";
import { EDITOR } from "../disclaimer";

const ENDPOINT = "https://api.resend.com/emails";

/**
 * Envoi par Cloudflare (liaison `EMAIL` de `wrangler.jsonc`) : ni clé, ni prestataire de plus que
 * l'hébergeur. Resend reste possible pour qui héberge Konsent ailleurs.
 */
export const MAIL_FROM = "konsent@kayzen-lyon.com";

interface EmailBinding {
  send(message: {
    from: { email: string; name: string };
    to: string;
    subject: string;
    text: string;
    replyTo: string;
    headers?: Record<string, string>;
  }): Promise<{ messageId?: string }>;
}

export interface SendResult {
  sent: boolean;
  /** Identifiant du message chez le fournisseur, pour retrouver une trace. */
  providerId?: string;
  reason?: string;
}

export function emailConfigured(): boolean {
  if (process.env["RESEND_API_KEY"] && process.env["KONSENT_MAIL_FROM"]) return true;
  // Pages construites à l'avance : la liaison n'existe qu'à l'exécution. Sa déclaration dans
  // `wrangler.jsonc` est contrôlée par `scripts/test-pro.mjs`.
  if (process.env["NEXT_PHASE"] === "phase-production-build") return true;
  return binding<EmailBinding>("EMAIL") !== null;
}

export interface EmailMessage {
  to: string;
  subject: string;
  /**
   * Corps en texte brut. Konsent n'envoie pas d'e-mail en HTML : un pixel de
   * suivi dans un message d'un auditeur de traceurs serait difficile à
   * défendre, et le texte brut ne peut pas en porter.
   */
  text: string;
  replyTo?: string;
  /** En-têtes supplémentaires (ex. `List-Unsubscribe`, RFC 8058). */
  headers?: Record<string, string>;
}

export async function sendEmail(message: EmailMessage): Promise<SendResult> {
  if (!isPlausibleAddress(message.to)) {
    return { sent: false, reason: "adresse destinataire invalide" };
  }

  const cloudflare = binding<EmailBinding>("EMAIL");
  if (cloudflare) {
    try {
      const sent = await cloudflare.send({
        from: { email: MAIL_FROM, name: "Konsent" },
        to: message.to,
        subject: message.subject,
        text: message.text,
        // Les messages invitent à répondre : la réponse doit arriver dans une boîte relevée.
        replyTo: message.replyTo ?? EDITOR.email,
        ...(message.headers ? { headers: message.headers } : {}),
      });
      return { sent: true, ...(sent?.messageId ? { providerId: sent.messageId } : {}) };
    } catch (error) {
      // Le message d'erreur peut citer l'adresse : seul le code est gardé.
      const code = (error as { code?: unknown } | null)?.code;
      return { sent: false, reason: `refus de l'envoi Cloudflare (${typeof code === "string" ? code : "sans code"})` };
    }
  }

  const apiKey = process.env["RESEND_API_KEY"];
  const from = process.env["KONSENT_MAIL_FROM"];

  if (!apiKey || !from) {
    return { sent: false, reason: "expéditeur non configuré sur cette instance" };
  }

  try {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [message.to],
        subject: message.subject,
        text: message.text,
        ...(message.replyTo ? { reply_to: message.replyTo } : {}),
        ...(message.headers ? { headers: message.headers } : {}),
      }),
      cache: "no-store",
    });

    if (!response.ok) {
      // Le corps de réponse peut contenir l'adresse et des détails de compte :
      // on n'en garde que le strict nécessaire au diagnostic.
      return { sent: false, reason: `refus du fournisseur (${response.status})` };
    }

    const payload = (await response.json()) as { id?: string };
    return { sent: true, ...(payload.id ? { providerId: payload.id } : {}) };
  } catch (error) {
    return {
      sent: false,
      reason: error instanceof Error ? `erreur réseau : ${error.message}` : "erreur réseau",
    };
  }
}

/**
 * Contrôle volontairement grossier.
 *
 * Valider une adresse par expression régulière stricte rejette des adresses
 * légitimes ; on écarte seulement ce qui ne peut manifestement pas être une
 * adresse, et on laisse le fournisseur trancher le reste.
 */
export function isPlausibleAddress(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.length < 6 || trimmed.length > 254) return false;
  if (/\s/.test(trimmed)) return false;
  const at = trimmed.indexOf("@");
  if (at < 1 || at !== trimmed.lastIndexOf("@")) return false;
  const domain = trimmed.slice(at + 1);
  return domain.includes(".") && !domain.startsWith(".") && !domain.endsWith(".");
}

/* ------------------------------------------------------------ gabarits */

/**
 * Les corps d'e-mail sont écrits ici, pas assemblés sur place.
 *
 * Le garde-fou n°3 du PRD interdit toute fausse urgence et toute imitation
 * d'autorité. Un message d'alerte est le meilleur endroit pour dériver vers
 * l'un ou l'autre : centraliser les gabarits rend cette dérive visible en
 * revue.
 */

export function alertEmail(input: {
  hostname: string;
  summary: string;
  observedAt: string;
  reportUrl: string;
}): EmailMessage {
  return {
    to: "",
    subject: `${input.hostname} — un écart est apparu depuis la dernière analyse`,
    text: [
      `Bonjour,`,
      ``,
      `L'analyse automatique de ${input.hostname} du ${input.observedAt} relève un écart`,
      `par rapport à la référence précédente.`,
      ``,
      input.summary,
      ``,
      `Rapport complet : ${input.reportUrl}`,
      ``,
      `Ce message est produit par une analyse technique automatisée. Il constate un`,
      `écart, il ne qualifie pas une infraction : seule la CNIL ou un juge peut le`,
      `faire. Aucune action n'est urgente du seul fait de ce message.`,
      ``,
      `Pour ne plus recevoir ces alertes, retirez le domaine de la surveillance`,
      `depuis votre espace, ou répondez à ce message.`,
      ``,
      `Konsent — KAYZEN EI`,
    ].join("\n"),
  };
}

export function magicLinkEmail(input: {
  url: string;
  expiresMinutes: number;
}): EmailMessage {
  return {
    to: "",
    subject: "Votre lien de connexion Konsent",
    text: [
      `Bonjour,`,
      ``,
      `Voici votre lien de connexion :`,
      ``,
      input.url,
      ``,
      `Il expire dans ${input.expiresMinutes} minutes et ne fonctionne qu'une fois.`,
      ``,
      `Si vous n'avez pas demandé à vous connecter, ignorez ce message : personne`,
      `ne peut accéder à votre espace sans ce lien.`,
      ``,
      `Konsent — KAYZEN EI`,
    ].join("\n"),
  };
}

export function newsletterConfirmEmail(input: { url: string; expiresDays: number }): EmailMessage {
  return {
    to: "",
    subject: "Confirmez votre inscription à la veille Konsent",
    text: [
      `Bonjour,`,
      ``,
      `Une inscription à la lettre mensuelle de la veille réglementaire Konsent a été`,
      `demandée pour cette adresse. Pour la confirmer, ouvrez ce lien :`,
      ``,
      input.url,
      ``,
      `Sans confirmation, rien ne vous sera envoyé et l'adresse sera effacée sous`,
      `${input.expiresDays} jours.`,
      ``,
      `Si vous n'êtes pas à l'origine de cette demande, ignorez ce message.`,
      ``,
      `Konsent — KAYZEN EI`,
    ].join("\n"),
  };
}

export function newsletterDigestEmail(input: {
  monthLabel: string;
  entries: readonly { title: string; url: string; text: string }[];
  veilleUrl: string;
  unsubscribeUrl: string;
}): EmailMessage {
  const body = input.entries.flatMap((e, i) => [
    `${i + 1}. ${e.title}`,
    e.url,
    ``,
    e.text,
    ``,
    `—`,
    ``,
  ]);
  return {
    to: "",
    subject: `Veille réglementaire Konsent — ${input.monthLabel}`,
    text: [
      `Bonjour,`,
      ``,
      `Voici les entrées ajoutées à la veille réglementaire pour ${input.monthLabel}.`,
      `Chacune porte son statut : un projet n'est pas un texte en vigueur.`,
      ``,
      ...body,
      `Toute la veille : ${input.veilleUrl}`,
      ``,
      `Ce message résume des sources publiques. Il ne constitue pas un avis juridique.`,
      ``,
      `Vous recevez cette lettre parce que vous vous y êtes inscrit et l'avez confirmé.`,
      `Pour vous désabonner (l'adresse est alors effacée) : ${input.unsubscribeUrl}`,
      ``,
      `Konsent — KAYZEN EI`,
    ].join("\n"),
  };
}

export function reportEmail(input: {
  hostname: string;
  score: number;
  grade: string;
  scannedAt: string;
  /** Vrai si l'analyse vient d'être relancée faute d'historique. */
  fresh: boolean;
  priorities: readonly { title: string; severityLabel: string }[];
  scanUrl: string;
  synthesisUrl: string;
}): EmailMessage {
  const priorities =
    input.priorities.length > 0
      ? input.priorities.map((p, i) => `${i + 1}. [${p.severityLabel}] ${p.title}`)
      : [`Aucun écart relevé par cette analyse.`];
  return {
    to: "",
    subject: `${input.hostname} — résumé de l'analyse Konsent`,
    text: [
      `Bonjour,`,
      ``,
      `Vous avez demandé depuis votre espace le résumé de l'analyse de ${input.hostname}.`,
      ``,
      `Analyse du ${input.scannedAt}${input.fresh ? " (relancée à votre demande)" : ""}`,
      `Score indicatif : ${input.score} / 100 — note ${input.grade}`,
      ``,
      `Points à examiner en priorité :`,
      ...priorities,
      ``,
      `Rapport complet : ${input.scanUrl}`,
      `Synthèse : ${input.synthesisUrl}`,
      ``,
      `Ce message est produit par une analyse technique automatisée. Il constate des`,
      `écarts, il ne qualifie pas une infraction : seule la CNIL ou un juge peut le`,
      `faire.`,
      ``,
      `Konsent — KAYZEN EI`,
    ].join("\n"),
  };
}

/**
 * Alerte immédiate : un traceur agit encore après un refus explicite.
 *
 * C'est le constat le plus grave que produise la surveillance (KZC-REFUS-001,
 * critique) et le seul qui n'attend pas le bulletin du lundi. Le ton reste
 * celui d'un constat : ce que l'analyse a vu, quand, et où le vérifier.
 */
export function refusalAlertEmail(input: {
  hostname: string;
  items: readonly string[];
  otherRegressions: number;
  observedAt: string;
  reportUrl: string;
}): EmailMessage {
  return {
    to: "",
    subject: `${input.hostname} — un traceur reste actif après le refus`,
    text: [
      `Bonjour,`,
      ``,
      `L'analyse automatique de ${input.hostname} du ${input.observedAt} a cliqué sur le`,
      `bouton de refus du bandeau de consentement, puis observé ce qui suit :`,
      ``,
      ...input.items.map((item) => `  - ${item}`),
      ``,
      `Ces éléments n'apparaissaient pas après le refus lors de l'analyse précédente.`,
      ...(input.otherRegressions > 0
        ? [``, `La même analyse relève ${input.otherRegressions} autre(s) écart(s) nouveau(x).`]
        : []),
      ``,
      `Rapport complet, avec les captures de chaque phase : ${input.reportUrl}`,
      ``,
      `Ce message est produit par une analyse technique automatisée, dans un`,
      `navigateur et à un instant donné. Il constate un écart, il ne qualifie pas une`,
      `infraction : seule la CNIL ou un juge peut le faire.`,
      ``,
      `Pour ne plus recevoir ces alertes, retirez le domaine de la surveillance`,
      `depuis votre espace, ou répondez à ce message.`,
      ``,
      `Konsent — KAYZEN EI`,
    ].join("\n"),
  };
}

/** Bulletin du lundi : le corps vient de `lib/monitoring/bulletin.ts`. */
export function weeklyBulletinEmail(input: {
  hostname: string;
  weekLabel: string;
  lines: readonly string[];
  quiet: boolean;
  reportUrl: string;
}): EmailMessage {
  return {
    to: "",
    subject: `${input.hostname} — bulletin de la semaine du ${input.weekLabel}${input.quiet ? " (rien de nouveau)" : ""}`,
    text: [
      `Bonjour,`,
      ``,
      `Voici ce que la surveillance Konsent a observé sur ${input.hostname} cette semaine.`,
      ``,
      ...input.lines,
      ``,
      `Historique et rapport : ${input.reportUrl}`,
      ``,
      `Ce bulletin résume des analyses techniques automatisées. Il constate des écarts,`,
      `il ne qualifie pas une infraction : seule la CNIL ou un juge peut le faire.`,
      ``,
      `Vous le recevez parce que vous surveillez ce domaine et avez confirmé cette`,
      `adresse. Pour ne plus le recevoir, retirez le domaine de la surveillance depuis`,
      `votre espace, ou répondez à ce message.`,
      ``,
      `Konsent — KAYZEN EI`,
    ].join("\n"),
  };
}
