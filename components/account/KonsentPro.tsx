import { KONSENT_PRO } from "@/lib/billing/plans";
import { COMPTE_URL } from "@/lib/kayzen";
import type { ProStatus } from "@/lib/pro";

const fmt = (n: number) => n.toLocaleString("fr-FR");
const BUTTON =
  "inline-flex min-h-11 items-center rounded-full bg-flame px-5 text-sm font-semibold text-white hover:bg-flame-dark";

/** Bloc Konsent Pro de l'espace client : état réel du droit, achat, gestion. */
export function KonsentPro({ status, arrival }: { status: ProStatus; arrival: string | undefined }) {
  const until =
    status.until && !status.until.startsWith("2999")
      ? new Date(status.until).toLocaleDateString("fr-FR", { dateStyle: "long", timeZone: "Europe/Paris" })
      : null;
  return (
    <section id="konsent-pro" aria-labelledby="konsent-pro-titre" className="mt-8 rounded-3xl border border-line bg-surface p-6">
      <h2 id="konsent-pro-titre" className="font-display text-lg font-bold text-ink-2">
        Konsent Pro
      </h2>
      {status.active ? (
        <>
          <p className="mt-2 text-[15px] leading-relaxed text-muted" role="status">
            <strong className="text-ink-2">Actif</strong>
            {status.offre === "kayzen_pro" ? ", compris dans votre offre KAYZEN Pro" : ""}
            {until ? ` ; période en cours jusqu'au ${until}` : ""}. {KONSENT_PRO.domains} domaines surveillés
            et {fmt(KONSENT_PRO.apiQuota)} appels d&apos;API par clé et par période de 30 jours.
          </p>
          <p className="mt-3 text-[15px] leading-relaxed text-muted">
            Factures et résiliation :{" "}
            <a href={`${COMPTE_URL}/espace`} className="font-medium text-flame underline underline-offset-4">
              votre compte KAYZEN
            </a>
            . Supprimer votre espace Konsent n&apos;arrête pas l&apos;abonnement : résiliez-le d&apos;abord.
          </p>
        </>
      ) : (
        <>
          {arrival === "retour" ? (
            <p className="mt-2 rounded-lg border-l-2 border-line px-4 py-2 text-[14px] text-ink-2" role="status">
              Aucun abonnement actif pour l&apos;instant. Si vous venez de payer, l&apos;activation prend
              quelques secondes : rechargez cette page.
            </p>
          ) : null}
          <p className="mt-2 text-[15px] leading-relaxed text-muted">
            Votre espace gratuit reste complet. Konsent Pro ajoute du volume : {KONSENT_PRO.domains} domaines
            surveillés et {fmt(KONSENT_PRO.apiQuota)} appels d&apos;API par clé et par période de 30 jours,
            pour {KONSENT_PRO.price} par mois, résiliable à tout moment.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            {/* Lien ordinaire : la route pose un cookie et redirige, elle ne se précharge pas. */}
            <a href="/api/auth/kayzen?suite=payer" className={BUTTON}>
              S&apos;abonner, {KONSENT_PRO.price}/mois
            </a>
            {!status.linked ? (
              <a href="/api/auth/kayzen" className="text-sm font-medium text-flame underline underline-offset-4">
                Déjà abonné ? Relier mon compte KAYZEN
              </a>
            ) : null}
          </div>
        </>
      )}
    </section>
  );
}
