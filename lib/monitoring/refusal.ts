import type { ScanResult } from "../engine/types";
import type { Baseline } from "./baseline";

/**
 * Le refus est-il respecté ?
 *
 * C'est la question que le visiteur pose sans le savoir quand il clique sur
 * « Tout refuser », et celle qu'aucune plateforme de consentement ne pose à
 * sa propre place : elle affiche le bandeau, elle ne vérifie pas ce que le
 * site fait ensuite. Konsent la pose à chaque analyse en navigateur.
 *
 * Trois réponses, jamais deux. Une analyse statique ne clique sur rien : elle
 * ne peut ni condamner ni absoudre le site, et le dire « respecté » faute
 * d'avoir regardé serait le faux négatif que tout le produit refuse.
 */
export type RefusalStatus = "respected" | "violated" | "not_evaluated";

/** Règles dont le constat signifie « un traceur agit encore après le refus ». */
export const REFUSAL_BREACH_RULES = ["KZC-REFUS-001", "KZC-REFUS-002"] as const;

/** Plafond de la liste conservée dans la référence : la base n'est pas un journal. */
const MAX_ITEMS = 50;

export interface RefusalVerdict {
  status: RefusalStatus;
  /** Ce qui reste actif après le refus : cookies (« nom sur domaine ») et destinataires. */
  items: readonly string[];
}

export function refusalVerdict(scan: ScanResult): RefusalVerdict {
  if (scan.mode !== "headless") return { status: "not_evaluated", items: [] };

  const breaches = scan.findings.filter((f) =>
    (REFUSAL_BREACH_RULES as readonly string[]).includes(f.ruleId),
  );
  if (breaches.length > 0) {
    const items = [...new Set(breaches.flatMap((f) => f.evidence.map((e) => e.label)))].sort();
    return { status: "violated", items: items.slice(0, MAX_ITEMS) };
  }

  // Ni constat ni évaluation : le refus n'a pas été cliqué (bouton
  // introuvable, bandeau non reconnu). Le moteur le reporte en « non
  // évalué », la surveillance aussi.
  const undecided = REFUSAL_BREACH_RULES.every((id) => scan.notEvaluatedRuleIds.includes(id));
  if (undecided) return { status: "not_evaluated", items: [] };

  return { status: "respected", items: [] };
}

/** Lecture tolérante d'une référence ancienne, émise avant ce champ. */
export function baselineRefusal(baseline: Baseline): RefusalVerdict | null {
  if (baseline.rf) return { status: baseline.rf, items: baseline.rx ?? [] };
  return null;
}

/**
 * Ce qui agit après le refus et n'agissait pas lors de l'analyse précédente
 * (même moteur). C'est ce qui déclenche l'alerte immédiate.
 *
 * Sans référence (premier passage), tout ce qui est constaté est nouveau :
 * un site surveillé pour la première fois qui ignore le refus doit le savoir
 * tout de suite, pas lundi prochain.
 */
export function newRefusalBreaches(previous: Baseline | null, current: Baseline): readonly string[] {
  if (current.rf !== "violated") return [];
  const now = current.rx ?? [];
  if (!previous) return now;

  const before = baselineRefusal(previous);
  if (before) {
    if (before.status !== "violated") return now;
    const known = new Set(before.items);
    return now.filter((item) => !known.has(item));
  }
  // Référence d'avant ce champ : seul le constat de règle est connu. S'il y
  // était déjà, la situation n'est pas nouvelle et l'alerte générique de
  // régression (aggravation) suffit.
  const alreadyKnown = REFUSAL_BREACH_RULES.some((id) => id in previous.f);
  return alreadyKnown ? [] : now;
}

export const REFUSAL_LABELS: Record<RefusalStatus, string> = {
  respected: "respecté : aucun traceur actif après le clic sur le refus",
  violated: "non respecté : des traceurs restent actifs après le clic sur le refus",
  not_evaluated:
    "non vérifié : le refus n'a pas pu être testé lors de cette analyse (analyse sans navigateur, ou bouton de refus introuvable)",
};
