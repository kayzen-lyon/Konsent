import type { ScanHistoryEntry } from "../storage";
import { getTrackerBySlug } from "../trackers/db";
import { REFUSAL_LABELS, baselineRefusal, type RefusalStatus } from "./refusal";

/**
 * « Bulletin du lundi » — ce qui a changé en une semaine sur un domaine.
 *
 * Module pur : il lit un historique déjà chargé et rend un contenu. Ni base,
 * ni réseau, ni horloge implicite (`now` est un paramètre), pour être éprouvé
 * à chaque `npm run check`.
 *
 * Trois questions, toujours dans le même ordre, parce que c'est l'ordre dans
 * lequel un responsable de site les pose :
 *   1. De nouveaux traceurs se sont-ils installés ?
 *   2. De nouveaux destinataires reçoivent-ils des données ?
 *   3. Le refus est-il respecté ?
 *
 * Une comparaison n'est faite qu'entre deux analyses du MÊME moteur : sinon
 * le passage du statique au navigateur ferait « apparaître » des dizaines de
 * traceurs qui étaient là depuis toujours (voir `diff.ts`).
 */

export const BULLETIN_WINDOW_DAYS = 7;

export interface WeeklyBulletin {
  hostname: string;
  /** Analyses réalisées pendant la semaine écoulée. */
  scansThisWeek: number;
  latest: { scannedAt: string; score: number; grade: string; engineMode: string } | null;
  /** Analyse de comparaison (même moteur), si elle existe. */
  reference: { scannedAt: string; score: number; grade: string } | null;
  /** Cookies de traceurs apparus. `null` : la comparaison n'est pas possible. */
  newTrackers: readonly string[] | null;
  newRecipients: readonly { name: string; jurisdiction: string }[];
  goneRecipients: readonly string[];
  newJurisdictions: readonly string[];
  refusal: { status: RefusalStatus; items: readonly string[] } | null;
  /** Rien à signaler et rien de nouveau : le bulletin le dit en une ligne. */
  quiet: boolean;
}

/**
 * `history` : analyses du domaine, de la plus récente à la plus ancienne
 * (ordre de `Storage.history`).
 */
export function buildWeeklyBulletin(input: {
  hostname: string;
  history: readonly ScanHistoryEntry[];
  now: Date;
}): WeeklyBulletin {
  const windowStart = input.now.getTime() - BULLETIN_WINDOW_DAYS * 86_400_000;
  const latest = input.history[0] ?? null;
  const thisWeek = input.history.filter((h) => Date.parse(h.scannedAt) > windowStart);

  if (!latest) {
    return {
      hostname: input.hostname,
      scansThisWeek: 0,
      latest: null,
      reference: null,
      newTrackers: null,
      newRecipients: [],
      goneRecipients: [],
      newJurisdictions: [],
      refusal: null,
      quiet: true,
    };
  }

  // Référence : la dernière analyse du même moteur ANTÉRIEURE à la semaine ;
  // à défaut (surveillance plus récente qu'une semaine), la plus ancienne de
  // la semaine, si ce n'est pas l'analyse courante elle-même.
  const sameEngine = input.history.filter((h) => h.engineMode === latest.engineMode && h.id !== latest.id);
  const reference =
    sameEngine.find((h) => Date.parse(h.scannedAt) <= windowStart) ?? sameEngine.at(-1) ?? null;

  const now = latest.baseline;
  const before = reference?.baseline ?? null;

  let newTrackers: readonly string[] | null = null;
  if (before && now.c && before.c) {
    const known = new Set(before.c);
    newTrackers = now.c.filter((c) => !known.has(c));
  }

  const previousVendors = new Set(before?.d ?? now.d);
  const currentVendors = new Set(now.d);
  const newRecipients = before
    ? [...currentVendors]
        .filter((slug) => !previousVendors.has(slug))
        .map((slug) => {
          const tracker = getTrackerBySlug(slug);
          return {
            name: tracker ? `${tracker.name} (${tracker.entity})` : slug,
            jurisdiction: tracker?.effectiveJurisdiction ?? "inconnue",
          };
        })
    : [];
  const goneRecipients = before
    ? [...previousVendors]
        .filter((slug) => !currentVendors.has(slug))
        .map((slug) => getTrackerBySlug(slug)?.name ?? slug)
    : [];
  const previousJurisdictions = new Set(before?.j ?? now.j);
  const newJurisdictions = before ? now.j.filter((j) => !previousJurisdictions.has(j)) : [];

  const refusal = baselineRefusal(now);

  const quiet =
    (newTrackers?.length ?? 0) === 0 &&
    newRecipients.length === 0 &&
    newJurisdictions.length === 0 &&
    refusal?.status !== "violated";

  return {
    hostname: input.hostname,
    scansThisWeek: thisWeek.length,
    latest: {
      scannedAt: latest.scannedAt,
      score: latest.score,
      grade: latest.grade,
      engineMode: latest.engineMode,
    },
    reference: reference
      ? { scannedAt: reference.scannedAt, score: reference.score, grade: reference.grade }
      : null,
    newTrackers,
    newRecipients,
    goneRecipients,
    newJurisdictions,
    refusal: refusal ? { status: refusal.status, items: refusal.items } : null,
    quiet,
  };
}

const dateFr = (iso: string) =>
  new Date(iso).toLocaleDateString("fr-FR", { dateStyle: "long", timeZone: "Europe/Paris" });

/** Corps en texte brut, section par section. Les gabarits d'e-mail l'enrobent. */
export function bulletinLines(b: WeeklyBulletin): string[] {
  if (!b.latest) return ["Aucune analyse n'a encore été réalisée pour ce domaine."];

  const lines: string[] = [];
  lines.push(
    b.scansThisWeek > 0
      ? `Analyses cette semaine : ${b.scansThisWeek}. Dernière : ${dateFr(b.latest.scannedAt)}, score indicatif ${b.latest.score}/100 (${b.latest.grade}).`
      : `Aucune analyse cette semaine. Dernière en date : ${dateFr(b.latest.scannedAt)}, score indicatif ${b.latest.score}/100 (${b.latest.grade}).`,
  );
  if (b.reference) {
    lines.push(`Comparaison avec l'analyse du ${dateFr(b.reference.scannedAt)} (${b.reference.score}/100, même moteur).`);
  } else {
    lines.push("Pas encore d'analyse antérieure du même moteur : la comparaison commencera la semaine prochaine.");
  }
  lines.push("");

  lines.push("1. Nouveaux traceurs");
  if (b.newTrackers === null) {
    lines.push(b.reference ? "   Comparaison impossible : l'analyse de référence ne listait pas encore les cookies." : "   —");
  } else if (b.newTrackers.length === 0) {
    lines.push("   Aucun nouveau cookie de traceur.");
  } else {
    for (const t of b.newTrackers) lines.push(`   + ${t}`);
  }
  lines.push("");

  lines.push("2. Destinataires apparus");
  if (!b.reference) {
    lines.push("   —");
  } else if (b.newRecipients.length === 0 && b.newJurisdictions.length === 0) {
    lines.push("   Aucun nouveau destinataire.");
  } else {
    for (const r of b.newRecipients) lines.push(`   + ${r.name}, juridiction effective ${r.jurisdiction}`);
    for (const j of b.newJurisdictions) lines.push(`   + nouvelle juridiction de destination : ${j}`);
  }
  for (const g of b.goneRecipients) lines.push(`   − retiré : ${g}`);
  lines.push("");

  lines.push("3. Le refus est-il respecté ?");
  if (!b.refusal) {
    lines.push("   Non vérifié : l'analyse date d'avant ce contrôle.");
  } else {
    lines.push(`   ${REFUSAL_LABELS[b.refusal.status].replace(/^./, (c) => c.toUpperCase())}.`);
    for (const item of b.refusal.items) lines.push(`   ! ${item}`);
  }
  return lines;
}
