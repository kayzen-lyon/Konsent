// Compte KAYZEN côté navigateur (lot B, PRD « Monétisation unifiée »).
// Charge https://compte.kayzen-lyon.com/kayzen-compte.js (window.kayzen : moi, essai, droit, payer, connexion)
// et prévoit un repli quand le script n'est pas disponible. Le navigateur ne sert qu'à l'affichage :
// les droits et les quotas sont vérifiés par le serveur du site.
// Fichier identique sur Konforme, Nexus, Konsent, Kortex et Synaptik.

import { useEffect } from 'react'

export const COMPTE_URL = 'https://compte.kayzen-lyon.com'

export type OffreId =
  | 'rapport_site'
  | 'konforme_pro'
  | 'nexus_pro'
  | 'konsent_pro'
  | 'kayzen_pro'

export type Offre = {
  id: OffreId | string
  nom: string
  prix: string
  type: 'unique' | 'abonnement'
  acces: string
}

/** Catalogue de secours, identique à offres.json du PRD (utilisé tant que compte.kayzen-lyon.com ne répond pas). */
export const OFFRES_SECOURS: Offre[] = [
  { id: 'rapport_site', nom: 'Rapport complet d’un site', prix: '9,99 €', type: 'unique', acces: 'SEO, accessibilité, cookies et IA en un PDF' },
  { id: 'nexus_pro', nom: 'Nexus Pro', prix: '14,99 €/mois', type: 'abonnement', acces: '5 sites, suivi hebdomadaire, historique' },
  { id: 'konforme_pro', nom: 'Konforme Pro', prix: '19 €/mois', type: 'abonnement', acces: '10 sites, 25 pages par audit' },
  { id: 'konsent_pro', nom: 'Konsent Pro', prix: '4,99 €/mois', type: 'abonnement', acces: 'Surveillance des traceurs, alertes' },
  { id: 'kayzen_pro', nom: 'KAYZEN Pro', prix: '29 €/mois ou 290 €/an', type: 'abonnement', acces: 'Les outils pro KAYZEN, plus Kortex et Synaptik' },
]

export type EtatQuota = {
  /** pro = offre active ; gratuit = quota en cours ; bloque = quota épuisé ; repli = service compte injoignable */
  niveau: 'pro' | 'gratuit' | 'bloque' | 'repli'
  restant?: number | null
  connecte?: boolean
}

type KayzenGlobal = {
  moi?: () => Promise<unknown>
  essai?: (...a: unknown[]) => Promise<unknown>
  droit?: (offre: string) => Promise<unknown>
  payer?: (offre: string, opts?: unknown) => unknown
  connexion?: (opts?: unknown) => unknown
}
type SillageGlobal = {
  evenement?: (nom: string, donnees?: Record<string, unknown>) => void
  achat?: (montant: number, offre: string) => void
}

declare global {
  interface Window {
    kayzen?: KayzenGlobal
    sillage?: SillageGlobal
  }
}

let chargement: Promise<KayzenGlobal | null> | null = null

/** Charge kayzen-compte.js une seule fois ; résout null si le service ne répond pas en 4 s. */
export function chargerCompte(): Promise<KayzenGlobal | null> {
  if (typeof window === 'undefined') return Promise.resolve(null)
  if (window.kayzen) return Promise.resolve(window.kayzen)
  if (chargement) return chargement
  chargement = new Promise((resolve) => {
    const fin = () => resolve(window.kayzen ?? null)
    const s = document.createElement('script')
    s.src = `${COMPTE_URL}/kayzen-compte.js`
    s.async = true
    s.onload = fin
    s.onerror = () => { chargement = null; resolve(null) }
    document.head.appendChild(s)
    setTimeout(fin, 4_000)
  })
  return chargement
}

/**
 * Essai d'un visiteur SANS compte, décompté par le navigateur lui-même (empreinte du jour calculée par
 * compte.kayzen-lyon.com sur la vraie adresse du visiteur ; relayée par le serveur du site, elle serait
 * commune à tous les visiteurs). Avec un compte, c'est le serveur du site qui décompte (cookie kz_session).
 * Renvoie null quand rien n'est à faire ici (compte connecté, ou service injoignable : l'outil marche comme avant).
 * kayzen-compte.js envoie lui-même à Sillage les événements « essai » et « quota_atteint ».
 */
export async function essaiSansCompte(site: string, action = 'audit'): Promise<EtatQuota | null> {
  const k = await chargerCompte()
  if (!k?.moi || !k.essai) return null
  try {
    const moi = (await k.moi()) as { connecte?: boolean } | null
    if (moi?.connecte) return null
    const e = (await k.essai(action, { site, bandeau: false })) as { autorise?: boolean; restant?: number; illimite?: boolean } | null
    if (!e || typeof e.autorise !== 'boolean') return null
    if (e.illimite) return { niveau: 'pro' }
    return e.autorise
      ? { niveau: 'gratuit', restant: typeof e.restant === 'number' ? e.restant : null, connecte: false }
      : { niveau: 'bloque', restant: 0, connecte: false }
  } catch {
    return null
  }
}

/** Événement Sillage (essai, quota_atteint, paiement_ouvert…) ; sans effet si Sillage est absent. */
export function evenement(nom: string, donnees?: Record<string, unknown>) {
  try { window.sillage?.evenement?.(nom, donnees) } catch { /* mesure facultative */ }
}

const MONTANTS: Record<string, number> = { rapport_site: 9.99, nexus_pro: 14.99, konforme_pro: 19, konsent_pro: 4.99, kayzen_pro: 29 }

/** Achat confirmé (retour de Stripe avec ?achat=offre) : mesuré une seule fois. */
export function mesurerRetourAchat() {
  if (typeof window === 'undefined') return
  const u = new URL(window.location.href)
  const offre = u.searchParams.get('achat') || u.searchParams.get('kz_achat')
  const montant = offre ? MONTANTS[offre] : undefined
  if (!offre || montant === undefined) return
  try { window.sillage?.achat?.(montant, offre) } catch { /* mesure facultative */ }
  u.searchParams.delete('achat'); u.searchParams.delete('kz_achat')
  window.history.replaceState(null, '', u.toString())
}

/** Mesure le retour de paiement (sillage.achat) au premier affichage. */
export function useRetourAchat() {
  useEffect(() => { mesurerRetourAchat() }, [])
}

const retour = () => window.location.href

/** Ouvre la connexion / création de compte KAYZEN, puis revient sur la page. */
export async function connexion() {
  const k = await chargerCompte()
  if (k?.connexion) { k.connexion({ retour: retour() }); return }
  window.location.href = `${COMPTE_URL}/connexion?retour=${encodeURIComponent(retour())}`
}

/** Ouvre le paiement Stripe (mode test tant que Tarek n'a pas validé le compte réel). */
export async function payer(offre: OffreId, contexte?: Record<string, unknown>) {
  const k = await chargerCompte()
  const u = new URL(retour()); u.searchParams.set('achat', offre)
  // kayzen-compte.js mesure lui-même « paiement_ouvert » ; sinon, on le mesure ici.
  if (k?.payer) { k.payer(offre, { retour: u.toString(), ...contexte }); return }
  evenement('paiement_ouvert', { offre, ...contexte })
  try {
    const r = await fetch(`${COMPTE_URL}/api/paiement`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ offre, retour: u.toString(), ...contexte }),
    })
    const j = await r.json().catch(() => ({}))
    const adresse = j.url || j.adresse
    if (r.ok && typeof adresse === 'string' && adresse.startsWith('https://')) { window.location.href = adresse; return }
    if (r.status === 401) { await connexion(); return }
  } catch { /* service compte injoignable */ }
  window.alert('Le paiement est momentanément indisponible. Réessayez dans quelques minutes.')
}

/** Catalogue en ligne (offres.json), sinon le catalogue de secours. */
export async function chargerOffres(): Promise<Offre[]> {
  try {
    const r = await fetch(`${COMPTE_URL}/offres.json`, { signal: AbortSignal.timeout(4_000) })
    if (!r.ok) throw new Error(String(r.status))
    const j = await r.json()
    const liste = Array.isArray(j) ? j : Array.isArray(j?.offres) ? j.offres : null
    if (!liste?.length) throw new Error('vide')
    return liste.map((o: Record<string, unknown>) => {
      const secours = OFFRES_SECOURS.find((s) => s.id === o.id)
      return {
        id: String(o.id),
        nom: String(o.nom ?? o.nom_affiche ?? secours?.nom ?? o.id),
        prix: String(o.prix_affiche ?? o.prix_texte ?? (typeof o.prix === 'string' ? o.prix : secours?.prix ?? '')),
        type: (o.type === 'unique' || o.type === 'abonnement' ? o.type : secours?.type ?? 'abonnement') as Offre['type'],
        acces: String(o.acces ?? o.donne_acces ?? o.description ?? secours?.acces ?? ''),
      }
    })
  } catch {
    return OFFRES_SECOURS
  }
}

export const MENTION_TVA = 'TVA non applicable, art. 293 B du CGI'

/** Liens communs du pied de page commercial (CGV, rétractation, résiliation). */
export const LIENS_COMPTE = [
  { libelle: 'Compte KAYZEN', href: `${COMPTE_URL}/espace` },
  { libelle: 'CGV', href: 'https://www.kayzen-lyon.com/cgv' },
  { libelle: 'Renoncer au contrat ici', href: `${COMPTE_URL}/espace#retractation` },
  { libelle: 'Résilier', href: `${COMPTE_URL}/espace#resiliation` },
]
