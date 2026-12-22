'use client'

// Bloc « Offres KAYZEN » commun aux pages Tarifs (lot B, PRD « Monétisation unifiée »).
// Alimenté par https://compte.kayzen-lyon.com/offres.json, catalogue de secours sinon.
import { useEffect, useState } from 'react'
import { chargerOffres, LIENS_COMPTE, mentionTva, OFFRES_SECOURS, payer, periodesDe, prixPeriode, type Offre, type OffreId, type Periode } from '@/lib/kayzen'

const ACTION: Record<Periode, string> = { mois: 'S’abonner au mois', an: 'S’abonner à l’année', unique: 'Acheter' }

const ACCROCHE = 'Un seul compte KAYZEN pour tous les outils : 1 analyse sans compte, 3 par mois avec un compte gratuit, illimité avec une offre.'

export function OffresKayzen({ site, offres, titre = 'Offres KAYZEN', accroche = ACCROCHE }: { site: string; offres: OffreId[]; titre?: string; accroche?: string }) {
  const [catalogue, setCatalogue] = useState<Offre[]>(OFFRES_SECOURS)
  useEffect(() => {
    let actif = true
    chargerOffres().then((c) => { if (actif) setCatalogue(c) })
    return () => { actif = false }
  }, [])
  const liste = offres.map((id) => catalogue.find((o) => o.id === id) ?? OFFRES_SECOURS.find((o) => o.id === id)).filter(Boolean) as Offre[]

  return (
    <section aria-labelledby="offres-kayzen" className="mx-auto mt-16 max-w-5xl rounded-3xl border border-slate-200 bg-white p-6 text-slate-900 md:p-10" data-kz-offres>
      <h2 id="offres-kayzen" className="text-center text-2xl font-extrabold md:text-3xl">{titre}</h2>
      <p className="mx-auto mt-2 max-w-2xl text-center text-sm text-slate-600">
        {accroche}
      </p>
      <ul className="mt-8 grid gap-4 md:grid-cols-3">
        {liste.map((o) => (
          <li key={o.id} className="flex flex-col rounded-2xl border border-slate-200 p-5">
            <h3 className="text-lg font-bold">{o.nom}</h3>
            <p className="mt-1 text-2xl font-extrabold">{o.prix}</p>
            <p className="mt-1 text-xs uppercase tracking-wide text-slate-500">{o.type === 'unique' ? 'Paiement unique' : 'Abonnement, résiliable à tout moment'}</p>
            <p className="mt-3 flex-1 text-sm text-slate-700">{o.acces}</p>
            <div className="mt-4 flex flex-col gap-2">
              {periodesDe(o).map((p, i) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => payer(o.id as OffreId, { site, periode: p })}
                  className={`inline-flex items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${i === 0 ? 'bg-slate-900 text-white' : 'border border-slate-300 bg-white text-slate-900'}`}
                >
                  {`${ACTION[p]} — ${prixPeriode(o, p)}`}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-6 text-center text-xs text-slate-500">
        Prix en euros. {mentionTva()}. Paiement sécurisé par Stripe (carte, Link, Apple Pay, Google Pay).
      </p>
      <nav aria-label="Compte et contrat KAYZEN" className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs">
        {LIENS_COMPTE.map((l) => (
          <a key={l.libelle} href={l.href} className="text-slate-700 underline">{l.libelle}</a>
        ))}
      </nav>
    </section>
  )
}
