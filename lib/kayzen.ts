// Compte KAYZEN côté navigateur (lot B, PRD « Monétisation unifiée »).
// Charge https://compte.kayzen-lyon.com/kayzen-compte.js (window.kayzen : moi, essai, droit, payer, connexion)
// et prévoit un repli quand le script n'est pas disponible. Le navigateur ne sert qu'à l'affichage :
// les droits et les quotas sont vérifiés par le serveur du site.
// Fichier identique sur Konforme, Nexus, Konsent, Kortex et Synaptik.

export const COMPTE_URL = 'https://compte.kayzen-lyon.com'

/** Offres en vente sur les outils. Nexus Pro et Konsent Pro sont retirés de la vente ; rapport_site n'existe que sur Konforme. */
export type OffreId =
  | 'rapport_site'
  | 'konforme_pro'
  | 'nexus_pro'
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
  { id: 'rapport_site', nom: 'Rapport complet d’accessibilité', prix: '9,99 €', type: 'unique', acces: 'Audit Konforme complet d’un site (RGAA/EAA), tous les problèmes détaillés' },
  { id: 'konforme_pro', nom: 'Konforme Pro', prix: '19 €/mois', type: 'abonnement', acces: '10 sites, 25 pages par audit' },
  { id: 'nexus_pro', nom: 'Nexus Pro', prix: '59 €/mois ou 590 €/an', type: 'abonnement', acces: 'Analyses illimitées sur Nexus (audit SEO, GEO et AEO), sans limite de volume' },
  { id: 'kayzen_pro', nom: 'KAYZEN Pro', prix: '99 €/mois ou 990 €/an', type: 'abonnement', acces: 'Nexus Pro, Konforme Pro, Square Pro, LinkUp Pro, Kortex et Synaptik, avec des analyses illimitées' },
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

/** Événement Sillage (essai, quota_atteint, paiement_ouvert…) ; sans effet si Sillage est absent. */
export function evenement(nom: string, donnees?: Record<string, unknown>) {
  try { window.sillage?.evenement?.(nom, donnees) } catch { /* mesure facultative */ }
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
  // Rien n'est ajouté à l'adresse de retour : au retour de Stripe (kz_paiement=ok), kayzen-compte.js
  // mesure lui-même l'achat dans Sillage. Il mesure aussi « paiement_ouvert » ; sinon, on le mesure ici.
  const u = new URL(retour())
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
    return liste.filter((o: Record<string, unknown>) => o.en_vente !== false).map((o: Record<string, unknown>) => {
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

/** Mention de TVA de la franchise en base : art. 293 B du CGI jusqu'au 31/12/2026, art. L. 233-3 du CIBS à partir du 01/01/2027 (heure de Paris). */
export function mentionTva(date: Date = new Date()): string {
  return date.getTime() >= Date.UTC(2026, 11, 31, 23) ? 'TVA non applicable, art. L. 233-3 du CIBS' : 'TVA non applicable, art. 293 B du CGI'
}

export const MENTION_TVA = mentionTva()

/** Liens légaux communs des applications KAYZEN (pied de page de chaque site payant et bloc des offres). */
export const LIENS_LEGAUX = [
  { libelle: 'CGV des applications', href: 'https://www.kayzen-lyon.com/cgv-applications' },
  { libelle: 'Confidentialité', href: 'https://www.kayzen-lyon.com/applications/confidentialite' },
  { libelle: 'Renoncer au contrat ici', href: 'https://www.kayzen-lyon.com/applications/renoncer' },
  { libelle: 'Résilier votre contrat', href: 'https://www.kayzen-lyon.com/applications/resilier' },
]

/** Liens du bloc des offres : le compte, puis les liens légaux communs. */
export const LIENS_COMPTE = [{ libelle: 'Compte KAYZEN', href: `${COMPTE_URL}/espace` }, ...LIENS_LEGAUX]

/** Page commune des offres KAYZEN (lien discret là où rien de payant n'est proposé). */
export const URL_OFFRES_KAYZEN = 'https://www.kayzen-lyon.com/applications/tarifs'
