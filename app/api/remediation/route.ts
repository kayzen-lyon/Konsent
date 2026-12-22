import { DISCLAIMER_SHORT } from "@/lib/disclaimer";
import { withApiAuth } from "@/lib/api/auth";
import { runVerdictScan } from "@/lib/engine/orchestrate";
import { ScanError, scanErrorStatus } from "@/lib/engine/scan";
import { STACKS, type Stack, buildQuote, detectStack } from "@/lib/remediation/quote";
import { computeExposure } from "@/lib/risk/exposure";
import { getRule } from "@/lib/rulepack";
import { RATE_RULES, limitAnonymousByIp } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";

/**
 * Plan de correction, devis et exposition théorique.
 *
 *   GET /api/remediation?url=exemple.fr&stack=wordpress&ca=4500000
 *
 * Les trois sortent du même appel parce qu'un dirigeant ne les lit jamais
 * séparément : il veut savoir ce qui cloche, ce que ça coûte de corriger, et
 * ce que ça coûte de ne pas corriger. Les présenter isolément, c'est laisser
 * le premier chiffre agir seul — ce que le garde-fou n°2 interdit.
 */
async function handleGET(request: Request) {
  const limited = await limitAnonymousByIp(request, RATE_RULES.remediation);
  if (limited) return limited;

  const params = new URL(request.url).searchParams;
  const url = params.get("url");
  if (!url) {
    return Response.json({ error: "Paramètre `url` requis." }, { status: 400 });
  }

  const stackParam = params.get("stack");
  const stack = STACKS.find((s) => s.id === stackParam)?.id as Stack | undefined;

  const revenueRaw = params.get("ca");
  const revenueEur = revenueRaw ? Number(revenueRaw) : undefined;
  if (revenueRaw && (!Number.isFinite(revenueEur) || (revenueEur ?? 0) < 0)) {
    return Response.json({ error: "Paramètre `ca` invalide." }, { status: 400 });
  }

  try {
    // Le devis se calcule depuis les constats : il doit reposer sur les mêmes
    // que le rapport, sinon l'estimation contredit ce que le client vient de lire.
    const { result: scan } = await runVerdictScan(url);
    const quote = buildQuote(scan, stack);

    // L'exposition n'est calculée que si un chiffre d'affaires est fourni.
    // Sans lui, afficher le plafond légal seul serait le contraire de ce que
    // le produit promet.
    const exposure =
      revenueEur === undefined
        ? null
        : computeExposure({ revenueEur, findings: scan.findings });

    return Response.json(
      {
        disclaimer: DISCLAIMER_SHORT,
        hostname: scan.hostname,
        score: scan.score,
        grade: scan.grade,
        detectedStack: detectStack(scan),
        appliedStack: quote.stack,
        plan: scan.findings
          .map((f) => {
            const rule = getRule(f.ruleId);
            if (!rule) return null;
            return {
              ruleId: f.ruleId,
              severity: f.severity,
              title: rule.title,
              occurrences: f.occurrences,
              effort: rule.remediation.effort,
              billable: rule.remediation.billable,
              steps: rule.remediation.steps,
              references: rule.references,
            };
          })
          .filter(Boolean),
        quote,
        exposure,
        exposureNote:
          exposure === null
            ? "Aucun chiffre d'affaires fourni : l'exposition n'est pas calculée. Un plafond légal affiché sans la fourchette réellement observée serait trompeur."
            : "Plafonds légaux théoriques, présentés avec la fourchette réellement constatée en procédure simplifiée. Ne préjugent d'aucune décision d'une autorité.",
        notEvaluatedRuleIds: scan.notEvaluatedRuleIds,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof ScanError) {
      return Response.json({ error: error.message, code: error.code }, { status: scanErrorStatus(error) });
    }
    return Response.json({ error: "L'analyse a échoué." }, { status: 500 });
  }
}

/**
 * Contrôle, quota et journal.
 *
 * Route qui consomme des ressources : clé exigée depuis le 22/12/2026, sauf
 * depuis les pages du site (voir `lib/api/access.ts`). Le verdict sans compte
 * reste offert par la page /scan. Une clé présentée est vérifiée, rattachée à
 * son organisation, décomptée de son quota et journalisée.
 */
export const GET = withApiAuth("scan:read", handleGET);
