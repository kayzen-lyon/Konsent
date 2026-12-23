// Compte KAYZEN côté navigateur (lot B, PRD « Monétisation unifiée »).
// Charge https://compte.kayzen-lyon.com/kayzen-compte.js (window.kayzen : moi, essai, droit, payer, connexion)
// et prévoit un repli quand le script n'est pas disponible. Le navigateur ne sert qu'à l'affichage :
// les droits et les quotas sont vérifiés par le serveur du site.
// Fichier identique sur Konforme, Nexus, Konsent, Kortex et Synaptik.

export const COMPTE_URL = 'https://compte.kayzen-lyon.com'

/** Offres en vente sur les outils (Konsent Pro est retiré de la vente) ; rapport_site n'existe que sur Konforme. */
export type OffreId =
  | 'rapport_site'
  | 'konforme_pro'
  | 'nexus_pro'
  | 'kayzen_pro'

/** Période de paiement attendue par compte.kayzen-lyon.com/payer (periode=mois | an ; unique pour un achat ponctuel). */
export type Periode = 'mois' | 'an' | 'unique'

export type Offre = {
  id: OffreId | string
  nom: string
  /** Prix affiché en une ligne (« 59 €/mois ou 590 €/an »). */
  prix: string
  type: 'unique' | 'abonnement'
  acces: string
  /** Montant affiché par période proposée (« 59 € », « 590 € »), dans l'ordre mois, an, unique. */
  tarifs: Partial<Record<Periode, string>>
}

/** Texte de KAYZEN Pro, identique au catalogue offres.json du compte KAYZEN. */
export const ACCES_KAYZEN_PRO = 'Nexus Pro, Konforme Pro et Kortex avec des analyses illimitées ; Konsent Pro et Square Pro compris ; LinkUp Pro inclus dès son ouverture'

/** Catalogue de secours, identique à https://compte.kayzen-lyon.com/offres.json (utilisé tant que le compte ne répond pas). */
export const OFFRES_SECOURS: Offre[] = [
  { id: 'rapport_site', nom: 'Rapport complet d’accessibilité', prix: '9,99 €', type: 'unique', acces: 'Audit automatique Konforme d’un site (95 règles RGAA et WCAG), tous les problèmes détectés détaillés ; limites sur konforme.kayzen-lyon.com/couverture-audit', tarifs: { unique: '9,99 €' } },
  { id: 'konforme_pro', nom: 'Konforme Pro', prix: '19 €/mois', type: 'abonnement', acces: '10 sites, 25 pages par audit', tarifs: { mois: '19 €' } },
  { id: 'nexus_pro', nom: 'Nexus Pro', prix: '59 €/mois ou 590 €/an', type: 'abonnement', acces: 'Analyses illimitées sur Nexus (audit SEO, GEO et AEO), sans limite de volume', tarifs: { mois: '59 €', an: '590 €' } },
  { id: 'kayzen_pro', nom: 'KAYZEN Pro', prix: '99 €/mois ou 990 €/an', type: 'abonnement', acces: ACCES_KAYZEN_PRO, tarifs: { mois: '99 €', an: '990 €' } },
]

/** Périodes proposées pour une offre : ['mois', 'an'], ['mois'] ou ['unique']. */
export function periodesDe(o: Pick<Offre, 'type' | 'tarifs'>): Periode[] {
  if (o.type === 'unique') return ['unique']
  const p = (['mois', 'an'] as const).filter((x) => o.tarifs[x])
  return p.length ? p : ['mois']
}

/** « 59 €/mois », « 590 €/an » ou « 9,99 € ». */
export function prixPeriode(o: Pick<Offre, 'tarifs'>, periode: Periode): string {
  const m = o.tarifs[periode] ?? ''
  return periode === 'mois' ? `${m}/mois` : periode === 'an' ? `${m}/an` : m
}

/** Montant en centimes → « 59 € », « 9,99 € », « 2 490 € ». */
export function euros(centimes: number): string {
  const n = centimes / 100
  const t = Number.isInteger(n) ? String(n) : n.toFixed(2).replace('.', ',')
  return `${t.replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f')} €`
}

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

/**
 * Ouvre la page de paiement du compte KAYZEN (compte.kayzen-lyon.com/payer?offre=…&periode=…).
 * periode : 'mois' ou 'an' pour un abonnement (mensuel par défaut), ignorée pour un achat unique.
 */
export async function payer(offre: OffreId, contexte: { periode?: Periode } & Record<string, unknown> = {}) {
  const connue = OFFRES_SECOURS.find((o) => o.id === offre)
  const periode: Periode = connue?.type === 'unique' ? 'unique' : contexte.periode === 'an' ? 'an' : 'mois'
  const k = await chargerCompte()
  // Rien n'est ajouté à l'adresse de retour : au retour de Stripe (kz_paiement=ok), kayzen-compte.js
  // mesure lui-même l'achat dans Sillage. Il mesure aussi « paiement_ouvert » ; sinon, on le mesure ici.
  const u = new URL(retour())
  if (k?.payer) { k.payer(offre, { ...contexte, retour: u.toString(), periode }); return }
  evenement('paiement_ouvert', { offre, ...contexte, periode })
  try {
    const r = await fetch(`${COMPTE_URL}/api/paiement`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...contexte, offre, periode, retour: u.toString() }),
    })
    const j = await r.json().catch(() => ({}))
    const adresse = j.url || j.adresse
    if (r.ok && typeof adresse === 'string' && adresse.startsWith('https://')) { window.location.href = adresse; return }
    if (r.status === 401) { await connexion(); return }
  } catch { /* service compte injoignable */ }
  // Dernier recours : la page de paiement du compte, qui demande la connexion si besoin.
  const q = new URLSearchParams({ offre, periode, retour: u.toString() })
  if (typeof contexte.site === 'string') q.set('site', contexte.site)
  window.location.href = `${COMPTE_URL}/payer?${q.toString()}`
}

/** Convertit une offre du catalogue en ligne ({ prix: { mois: 5900, an: 59000 } } en centimes). */
export function offreDuCatalogue(id: string, o: Record<string, unknown>): Offre {
  const secours = OFFRES_SECOURS.find((s) => s.id === id)
  const type = (o.type === 'unique' || o.type === 'abonnement' ? o.type : secours?.type ?? 'abonnement') as Offre['type']
  const brut = (o.prix && typeof o.prix === 'object' ? o.prix : {}) as Record<string, unknown>
  const tarifs: Offre['tarifs'] = {}
  for (const p of ['mois', 'an', 'unique'] as const) if (typeof brut[p] === 'number') tarifs[p] = euros(brut[p] as number)
  const complet = Object.keys(tarifs).length ? tarifs : secours?.tarifs ?? {}
  const prix = typeof o.prix_affiche === 'string' ? o.prix_affiche
    : periodesDe({ type, tarifs: complet }).map((p) => prixPeriode({ tarifs: complet }, p)).join(' ou ') || secours?.prix || ''
  return { id, nom: String(o.nom ?? secours?.nom ?? id), prix, type, acces: String(o.acces ?? secours?.acces ?? ''), tarifs: complet }
}

/** Catalogue en ligne (offres.json), sinon le catalogue de secours. */
export async function chargerOffres(): Promise<Offre[]> {
  try {
    const r = await fetch(`${COMPTE_URL}/offres.json`, { signal: AbortSignal.timeout(4_000) })
    if (!r.ok) throw new Error(String(r.status))
    const j = await r.json()
    // Format du compte : { offres: { nexus_pro: {...}, ... } } ; un tableau [{ id, ... }] est aussi accepté.
    const brut: [string, Record<string, unknown>][] = Array.isArray(j?.offres ?? j)
      ? (j?.offres ?? j).map((o: Record<string, unknown>) => [String(o.id), o])
      : j?.offres && typeof j.offres === 'object' ? Object.entries(j.offres as Record<string, Record<string, unknown>>) : []
    const liste = brut.filter(([, o]) => o && o.en_vente !== false).map(([id, o]) => offreDuCatalogue(id, o))
    if (!liste.length) throw new Error('vide')
    return liste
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
