import Link from "next/link";
import { FREE_PLAN, KONSENT_PRO, apiQuotaFor } from "@/lib/billing/plans";
import { DOMAIN_QUOTA } from "@/lib/agency/tenancy";
import { misconfigured } from "@/lib/billing/readiness";
import type { Metadata } from "next";
import { Disclaimer } from "@/components/primitives";
import { LIENS_COMPTE, URL_OFFRES_KAYZEN } from "@/lib/kayzen";
import { EDITOR } from "@/lib/disclaimer";

export const metadata: Metadata = {
  title: "Tarifs",
  description:
    "Konsent est gratuit : analyse RGPD des cookies et traceurs, surveillance, archive de preuve et espace agence. Konsent Pro, facultatif, à 4,99 € par mois pour 100 domaines surveillés. Code source public sous licence FSL-1.1-MIT.",
};

/**
 * La grille n'est plus définie ici : elle vient de `lib/billing/plans.ts`, que
 * lisent aussi le paiement et le contrôle de sincérité. Deux définitions
 * auraient fini par diverger, et l'écart ne se serait vu qu'au premier litige.
 */


const SERVICES = [
  ["Mise en conformité technique standard", "1 490 €"],
  ["Mise en conformité e-commerce ou multi-domaines", "2 900 €"],
  ["Pose et configuration d'un bandeau (agnostique)", "890 €"],
  ["Pack documentaire rédigé et personnalisé", "690 €"],
  ["Accompagnement en cas de contrôle", "1 900 €"],
  ["Référent RGPD externalisé", "190 € / mois"],
];

export default function PricingPage() {
  const delivered = FREE_PLAN.features.filter((f) => f.delivered);
  const upcoming = FREE_PLAN.features.filter((f) => !f.delivered);
  const notConfigured = new Set(misconfigured(FREE_PLAN).map((m) => m.label));

  return (
    <div className="mx-auto max-w-6xl px-5 py-12 sm:py-16">
      <header className="max-w-2xl">
        <p className="tech text-[11px] text-flame">Tarifs</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-ink-2 sm:text-4xl">
          Konsent est gratuit.
        </h1>
        <p className="mt-4 text-[15px] leading-relaxed text-muted">
          Toutes les fonctionnalités, pour tous : analyse, surveillance, archive de preuve,
          espace agence. Sans carte bancaire. Un abonnement facultatif, Konsent Pro, ajoute du
          volume à qui surveille beaucoup de sites.
        </p>
        <p className="mt-4 text-[15px] leading-relaxed text-muted">
          Le code source est public, sous licence{" "}
          <a
            href="https://fsl.software/"
            className="font-semibold text-flame underline-offset-2 hover:underline"
            rel="noopener noreferrer"
          >
            FSL-1.1-MIT
          </a>{" "}
          : vous pouvez le lire, l&apos;utiliser et le modifier, sauf pour en faire un service
          concurrent ; chaque version devient libre sous licence MIT deux ans après sa
          publication.
        </p>
      </header>

      <div className="mt-10 grid gap-5 lg:grid-cols-[3fr_2fr]">
        <section
          aria-labelledby="inclus"
          className="rounded-xl border border-secondary bg-surface p-6 ring-1 ring-secondary"
        >
          <h2 id="inclus" className="display text-2xl text-ink-2">
            Ce qui est inclus
          </h2>
          <p className="mt-1 tabular text-3xl font-semibold text-ink-2">0 €</p>
          <ul className="mt-5 space-y-2">
            {delivered.map((f) => (
              <li key={f.label} className="text-sm leading-snug text-ink-2">
                <span aria-hidden="true" className="mr-2 font-bold text-ok">✓</span>
                {f.label}
                {notConfigured.has(f.label) ? (
                  <span className="mt-0.5 block pl-6 text-[13px] text-muted">
                    Prête, pas encore activée sur ce site.
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/#scan"
              className="rounded-full bg-flame px-5 py-2.5 text-sm font-semibold text-white hover:bg-flame-dark"
            >
              Analyser un site
            </Link>
            <Link
              href="/connexion"
              className="rounded-full border-2 border-flame px-5 py-2.5 text-sm font-semibold text-flame hover:bg-surface-high"
            >
              Créer un compte
            </Link>
          </div>
        </section>

        <section aria-labelledby="a-venir" className="rounded-xl border border-line bg-surface p-6">
          <h2 id="a-venir" className="display text-2xl text-ink-2">
            Pas encore livré
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Ce que nous ne savons pas encore faire, écrit en clair plutôt que promis.
          </p>
          <ul className="mt-4 space-y-3">
            {upcoming.map((f) => (
              <li key={f.label} className="text-sm leading-snug text-ink-2">
                {f.label}
                {f.gap ? <span className="mt-0.5 block text-[13px] text-muted">{f.gap}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section
        id="konsent-pro"
        aria-labelledby="konsent-pro-titre"
        className="mt-10 scroll-mt-28 rounded-xl border border-line bg-surface p-6"
      >
        <h2 id="konsent-pro-titre" className="display text-2xl text-ink-2">
          Konsent Pro
        </h2>
        <p className="mt-1 text-ink-2">
          <span className="tabular text-3xl font-semibold">{KONSENT_PRO.price}</span> par mois
        </p>
        <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-muted">
          L&apos;analyse et les outils sont gratuits. L&apos;abonnement augmente deux volumes, et rien d&apos;autre.
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full max-w-2xl text-left text-sm text-ink-2">
            <caption className="sr-only">Volumes gratuits et volumes de Konsent Pro</caption>
            <thead>
              <tr className="border-b border-line text-muted">
                <th scope="col" className="py-2 pr-4 font-semibold">Volume</th>
                <th scope="col" className="py-2 pr-4 font-semibold">Gratuit</th>
                <th scope="col" className="py-2 font-semibold">Konsent Pro</th>
              </tr>
            </thead>
            <tbody className="tabular">
              <tr className="border-b border-line">
                <th scope="row" className="py-2 pr-4 font-normal">Domaines surveillés par compte</th>
                <td className="py-2 pr-4">{DOMAIN_QUOTA.agence}</td>
                <td className="py-2 font-semibold">{KONSENT_PRO.domains}</td>
              </tr>
              <tr>
                <th scope="row" className="py-2 pr-4 font-normal">Appels d&apos;API par clé, sur 30 jours</th>
                <td className="py-2 pr-4">{apiQuotaFor("agence").toLocaleString("fr-FR")}</td>
                <td className="py-2 font-semibold">{KONSENT_PRO.apiQuota.toLocaleString("fr-FR")}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <a
          href="/api/auth/kayzen?suite=payer"
          className="mt-5 inline-flex min-h-11 items-center rounded-full bg-flame px-5 text-sm font-semibold text-white hover:bg-flame-dark"
        >
          S&apos;abonner, {KONSENT_PRO.price}/mois
        </a>
        <p className="mt-4 max-w-2xl text-[13px] leading-relaxed text-muted">
          Paiement par Stripe, avec votre compte KAYZEN (gratuit, sans mot de passe). Résiliable à tout
          moment, effet à la fin du mois payé : vos domaines et leur historique restent, mais seuls les
          25 premiers continuent d&apos;être analysés. Compris dans KAYZEN Pro. {EDITOR.vatMention}.
        </p>
        <nav aria-label="Compte et contrat KAYZEN" className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
          {LIENS_COMPTE.map((l) => (
            <a key={l.libelle} href={l.href} className="text-ink-2 underline underline-offset-2">
              {l.libelle}
            </a>
          ))}
        </nav>
      </section>

      <p className="mt-10 text-sm text-muted">
        Les fonctionnalités de Konsent restent gratuites.{" "}
        <a href={URL_OFFRES_KAYZEN} className="underline underline-offset-2">
          Offres KAYZEN
        </a>
      </p>

      <section className="mt-14">
        <h2 className="text-xl font-semibold tracking-tight text-ink-2">
          Prestations de correction, facultatives
        </h2>
        <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-muted">
          Konsent reste gratuit. Pour qui préfère déléguer la correction, l&apos;équipe
          technique de KAYZEN propose ces prestations à part, validées ensuite par une nouvelle
          analyse. Rien ne vous oblige à y recourir : chaque constat du rapport donne sa
          procédure de correction.
        </p>
        <div className="mt-5 overflow-hidden rounded-xl border border-line bg-surface">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Prestations de correction et tarifs indicatifs</caption>
            <thead className="sr-only">
              <tr>
                <th scope="col">Prestation</th>
                <th scope="col">Tarif</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {SERVICES.map(([label, price]) => (
                <tr key={label}>
                  <th scope="row" className="px-5 py-3 font-normal text-ink-2">
                    {label}
                  </th>
                  <td className="tabular px-5 py-3 text-right font-semibold text-ink-2">
                    {price}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-muted">
          Tarifs indicatifs nets. {EDITOR.vatMention}. Ils sont susceptibles d&apos;évoluer selon le périmètre réel.
        </p>
      </section>

      <div className="mt-12">
        <Disclaimer variant="short" />
      </div>
    </div>
  );
}
