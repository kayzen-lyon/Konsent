/**
 * Liens vers www.kayzen-lyon.com et les autres applications du groupe.
 *
 * Source unique pour le bandeau haut, le panneau « KAYZEN » du méga-menu, le panneau mobile
 * et le pied de page. Les adresses reprennent `ecosystem.json` de www ; le paramètre
 * `ref=konsent` identifie le site d'origine du visiteur.
 */

export const WWW = "https://www.kayzen-lyon.com";

export const GROUP_LINKS = {
  home: `${WWW}/`,
  services: `${WWW}/services`,
  products: `${WWW}/produits`,
  pricing: `${WWW}/tarifs`,
  portfolio: `${WWW}/portfolio`,
  method: `${WWW}/expertise`,
  contact: `${WWW}/contact`,
  /** « Réserver un échange de 30 min ». */
  appointment: `${WWW}/rendez-vous`,
  /** « Obtenir mon devis ». */
  quote: `${WWW}/#devis`,
} as const;

export const APPOINTMENT_LABEL = "Réserver un échange de 30 min";
export const QUOTE_LABEL = "Obtenir mon devis";

/** Même remise et même date de fin que www (src/data/promo.ts de kayzen-cf). */
export const PROMO = {
  percent: 30,
  endsLabel: "31/12/2026",
} as const;

/** Premier instant où l'offre n'est plus valable (heure de Paris). */
const PROMO_END = Date.parse("2027-01-01T00:00:00+01:00");

export const isPromoActive = (now: number = Date.now()): boolean => now < PROMO_END;

const REF = "konsent";

export interface GroupApp {
  id: string;
  name: string;
  /** Adresse de l'application, avec le paramètre d'origine. */
  href: string;
  /** Vignette 400 × 225 servie par ce site. */
  thumb: string;
  /** Phrase courte pour les menus. */
  blurb: string;
}

const withRef = (url: string): string => `${url}?ref=${REF}`;

/** Les neuf applications phares (pied de page et méga-menu). */
export const FEATURED_APPS: readonly GroupApp[] = [
  { id: "email", name: "Em@il by KAYZEN", href: withRef("https://email.kayzen-lyon.com/"), thumb: "/apps/email.webp", blurb: "Messagerie sécurisée pour Windows, version de test" },
  { id: "uptosell", name: "UptoSell", href: withRef("https://uptosell.kayzen-lyon.com/"), thumb: "/apps/uptosell.webp", blurb: "Prospection B2B, chaque message validé" },
  { id: "juris", name: "JURIS LIMEN", href: withRef("https://juris.kayzen-lyon.com/"), thumb: "/apps/juris.webp", blurb: "Assistant juridique" },
  { id: "crm", name: "KAYZEN CRM", href: withRef("https://crm.kayzen-lyon.com/"), thumb: "/apps/crm.webp", blurb: "Relation client installée par KAYZEN" },
  { id: "inbox", name: "KAYZEN Inbox", href: withRef("https://www.kayzen-lyon.com/portfolio/kayzen-inbox"), thumb: "/apps/inbox.webp", blurb: "Tri de boîte mail, en développement" },
  { id: "kleaner", name: "Kleaner by KAYZEN", href: withRef("https://kleaner.kayzen-lyon.com/"), thumb: "/apps/kleaner.webp", blurb: "Nettoyage de l’ordinateur" },
  { id: "zip", name: "K. Zip", href: withRef("https://zip.kayzen-lyon.com/"), thumb: "/apps/zip.webp", blurb: "Compresser, extraire et analyser ses archives" },
  { id: "kayz", name: "KAYZ", href: withRef("https://assistant.kayzen-lyon.com/"), thumb: "/apps/kayz.webp", blurb: "Assistant IA, chat et voix" },
  { id: "kloud", name: "Kayzen Kloud", href: withRef("https://kloud.kayzen-lyon.com/"), thumb: "/apps/kloud.webp", blurb: "Votre compte Telegram en lecteur Windows" },
];

/** Entrées du panneau « KAYZEN » : le site de l'agence. */
export const AGENCY_LINKS: readonly { label: string; href: string; desc: string }[] = [
  { label: "Services", href: GROUP_LINKS.services, desc: "Sites, applications métier, référencement, conformité" },
  { label: "Produits", href: GROUP_LINKS.products, desc: "Toutes les applications KAYZEN" },
  { label: "Tarifs", href: GROUP_LINKS.pricing, desc: "Prix publiés, paiement en trois étapes" },
  { label: "Portfolio", href: GROUP_LINKS.portfolio, desc: "Réalisations documentées" },
  { label: "Méthode", href: GROUP_LINKS.method, desc: "Comment nous travaillons" },
  { label: "Contact", href: GROUP_LINKS.contact, desc: "Écrire à l’équipe" },
];
