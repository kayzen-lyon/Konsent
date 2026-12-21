'use client'

// Offre « Rapport complet d'un site » (rapport_site, 9,99 €) : un PDF qui réunit SEO, accessibilité,
// cookies et visibilité IA. Sur Konsent, tout reste gratuit (page Tarifs) : rien n'est masqué ici.
import { payer } from '@/lib/kayzen'

export function EncartRapportComplet({ site }: { site: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-5 text-left" data-kz-encart>
      <p className="font-semibold text-ink-2">Rapport complet du site : SEO, accessibilité, cookies et IA en un PDF</p>
      <p className="mt-1 text-sm text-muted">
        Ce rapport reste gratuit. Le rapport complet ajoute le SEO (Nexus), l’accessibilité (Konforme) et la visibilité IA dans un seul document à transmettre.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => payer('rapport_site', { site })}
          className="inline-flex items-center justify-center rounded-lg bg-ink-2 px-4 py-2.5 text-sm font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          Débloquer le rapport complet — 9,99 €
        </button>
        <a href="/exemple-rapport" className="text-sm font-medium underline underline-offset-2">Voir un exemple de rapport complet</a>
      </div>
      <p className="mt-2 text-xs text-muted">Paiement unique. TVA non applicable, art. 293 B du CGI.</p>
    </div>
  )
}
