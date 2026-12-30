import Link from "next/link";
import { EDITOR } from "@/lib/disclaimer";
import { FEATURED_APPS, GROUP_LINKS } from "@/lib/groupe";
import { LIENS_LEGAUX } from "@/lib/kayzen";
import { ArrowRight, ArrowUpRight } from "./icons";
import { Logo } from "@/components/Logo";
import { BackToTop } from "./chrome/BackToTop";
import { InViewGroup } from "./chrome/InViewGroup";
import { delayVar } from "./chrome/delai";

/* Titres de groupe en casse normale, comme sur www : pas de petites capitales sur chaque bloc. */
const GROUP_TITLE = "font-display text-sm font-semibold text-white";
const COLUMN_LINK =
  "flex min-h-11 items-center text-sm text-white/75 transition-colors duration-150 hover:text-white sm:min-h-8";
const LEGAL_LINK = "inline-flex min-h-11 items-center text-xs text-white/75 transition-colors hover:text-white";

interface FooterLink {
  label: string;
  href: string;
}

const COLUMNS: { title: string; links: FooterLink[] }[] = [
  {
    title: "Konsent",
    links: [
      { label: "Audit RGPD gratuit", href: "/#scan" },
      { label: "Fonctionnalités", href: "/fonctionnalites" },
      { label: "Surveillance", href: "/surveillance" },
      { label: "Tarifs", href: "/tarifs" },
      { label: "Intégrations (API, MCP)", href: "/integrations" },
    ],
  },
  {
    title: "Outils et références",
    links: [
      { label: "Tous les outils gratuits", href: "/outils" },
      { label: "Référentiel des règles", href: "/regles" },
      { label: "Guides par secteur", href: "/secteurs" },
      { label: "Méthodologie", href: "/methodologie" },
      { label: "Statut du service", href: "/statut" },
    ],
  },
  {
    title: "Ressources",
    links: [
      { label: "À propos", href: "/a-propos" },
      { label: "Presse", href: "/presse" },
      { label: "Signaler une vulnérabilité", href: "/securite" },
      { label: "Plan du site", href: "/plan-du-site" },
      { label: "Nous écrire", href: "/contact" },
    ],
  },
];

const GROUP_COLUMN = {
  title: "Groupe KAYZEN",
  links: [
    { label: "Site KAYZEN", href: GROUP_LINKS.home },
    { label: "Services", href: GROUP_LINKS.services },
    { label: "Produits", href: GROUP_LINKS.products },
    { label: "Portfolio", href: GROUP_LINKS.portfolio },
    { label: "Méthode", href: GROUP_LINKS.method },
  ],
};

const LEGAL_LINKS: FooterLink[] = [
  { label: "Mentions légales", href: "/mentions-legales" },
  { label: "CGU", href: "/cgu" },
  { label: "CGV", href: "/cgv" },
  { label: "Confidentialité", href: "/confidentialite" },
  { label: "Cookies : aucun traceur", href: "/confidentialite#cookies" },
  { label: "Index des cookies", href: "/cookies" },
  { label: "Accessibilité : partiellement conforme", href: "/accessibilite" },
  { label: "Version facile à lire", href: "/facile-a-lire" },
];

/**
 * Pied de page en ligne, même construction que celui de www (guide « footer et animations
 * KAYZEN ») : bande contact sur une ligne, six applications phares en vignettes, marque et
 * plan du site, liens légaux dans la barre du bas. Une information n'apparaît qu'une fois.
 */
export function Footer() {
  const year = new Date().getFullYear();

  return (
    <>
      <footer id="pied-de-page" tabIndex={-1} className="site-footer mt-24 bg-navy-deep text-white outline-none">
        {/* Avis demandé à tous, sans contrepartie : la gratuité ne dépend jamais d'un avis (règles de Google). */}
        <div className="border-b border-white/10">
          <div className="mx-auto flex max-w-7xl flex-col gap-2 px-6 py-5 lg:flex-row lg:items-center lg:justify-between lg:gap-8">
            <p className="max-w-3xl text-sm leading-relaxed text-white/80">
              <strong className="font-semibold text-white">{"Les outils gratuits de Konsent s'utilisent sans inscription."}</strong> {"Ce site vous a été utile ? Votre avis Google, positif ou non, aide d'autres personnes à nous découvrir."}
            </p>
            <div className="flex shrink-0 flex-wrap gap-x-6">
              <a href="https://www.kayzen-lyon.com/avis-google" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-sm font-semibold text-gold-bright underline underline-offset-4 transition-colors hover:text-white">
                {"Laisser un avis Google"} <span className="sr-only">{"(nouvel onglet)"}</span>
              </a>
              <a href="https://www.kayzen-lyon.com/produits" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-sm font-semibold text-gold-bright underline underline-offset-4 transition-colors hover:text-white">
                {"Tous les outils KAYZEN"} <span className="sr-only">{"(nouvel onglet)"}</span>
              </a>
            </div>
          </div>
        </div>
        <div className="border-b border-white/[0.12]">
          <div className="mx-auto flex max-w-7xl flex-col gap-6 px-6 py-8 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-baseline sm:gap-x-8">
              <a
                href={`mailto:${EDITOR.email}`}
                className="font-display break-words text-lg font-semibold tracking-tight text-white transition-colors hover:text-gold md:text-xl"
              >
                {EDITOR.email}
              </a>
              <a
                href={`tel:${EDITOR.phoneE164}`}
                className="font-display text-lg font-semibold tracking-tight text-white/75 transition-colors hover:text-white md:text-xl"
              >
                {EDITOR.phone}
              </a>
            </div>
            <Link
              href="/contact"
              className="font-display btn-primary group inline-flex h-12 shrink-0 items-center justify-center gap-2 self-start rounded-full bg-flame px-6 text-sm font-bold text-on-primary lg:self-auto"
            >
              Contact
              <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
            </Link>
          </div>
        </div>

        <InViewGroup className="mx-auto max-w-7xl px-6 pb-8 pt-12">
          <nav aria-label="Applications KAYZEN" className="rv-clip" style={delayVar(0)}>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="font-display text-xl font-bold tracking-tight text-white">Nos applications</p>
                <p className="mt-1 max-w-xl text-sm text-white/65">
                  Des applications conçues par l’équipe KAYZEN, avec un accès direct aux versions disponibles.
                </p>
              </div>
              <a
                href={GROUP_LINKS.products}
                className="group inline-flex min-h-11 shrink-0 items-center gap-1.5 text-sm font-semibold text-gold transition-colors hover:text-white"
              >
                <span className="link-grow">Produits</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-0.5" />
              </a>
            </div>
            <ul className="mt-5 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-4 xl:grid-cols-9">
              {FEATURED_APPS.map((app) => (
                <li key={app.id}>
                  <a
                    href={app.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group block overflow-hidden rounded-xl border border-white/[0.12] bg-white/[0.04] transition-colors duration-200 hover:border-gold/50 focus-visible:border-gold"
                  >
                    <div className="aspect-[16/10] overflow-hidden bg-white/[0.06]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={app.thumb}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        width={400}
                        height={225}
                        className="h-full w-full object-cover object-top transition-transform duration-500 group-hover:scale-[1.04] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
                      />
                    </div>
                    <div className="flex items-center gap-2 px-3 py-2.5">
                      <span className="min-w-0 text-sm font-medium leading-tight text-white/90 group-hover:text-white">
                        {app.name}
                      </span>
                      <ArrowUpRight className="ml-auto hidden h-3.5 w-3.5 shrink-0 text-white/40 transition-colors group-hover:text-white sm:block" />
                      <span className="sr-only">(nouvel onglet)</span>
                    </div>
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <div className="mt-12 grid grid-cols-1 gap-10 border-t border-white/[0.12] pt-10 lg:grid-cols-12 lg:gap-8">
            <div className="rv-pop lg:col-span-3" style={delayVar(0.1)}>
              <Link
                href="/"
                className="inline-flex items-center gap-2 rounded-xl bg-white px-3 py-2"
                aria-label="Konsent, retour à l’accueil"
              >
                <Logo className="h-7 w-9" fond="clair" />
                <span className="font-display text-base font-extrabold tracking-tight text-[#1f2937]">Konsent</span>
              </Link>
              <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/70">
                Audit RGPD, cookies et traceurs, indépendant de toute plateforme de consentement. Un outil édité par
                KAYZEN.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-8 sm:grid-cols-4 lg:col-span-9">
              {[...COLUMNS, GROUP_COLUMN].map((column, index) => (
                <nav
                  key={column.title}
                  aria-label={column.title}
                  className="rv-pop"
                  style={delayVar(0.16 + index * 0.08)}
                >
                  <p className={`${GROUP_TITLE} mb-2`}>{column.title}</p>
                  <ul className="list-none p-0">
                    {column.links.map((link) => (
                      <li key={link.label}>
                        {link.href.startsWith("/") ? (
                          <Link href={link.href} className={COLUMN_LINK}>
                            <span className="link-grow">{link.label}</span>
                          </Link>
                        ) : (
                          <a href={link.href} className={COLUMN_LINK}>
                            <span className="link-grow">{link.label}</span>
                          </a>
                        )}
                      </li>
                    ))}
                  </ul>
                </nav>
              ))}
            </div>
          </div>

          <div className="mt-8 flex flex-col gap-2 border-t border-white/[0.12] pt-4 md:flex-row md:items-center md:justify-between">
            <p className="text-xs text-white/75">© {year} KAYZEN EI</p>
            <ul className="flex list-none flex-wrap items-center gap-x-5 p-0">
              {LEGAL_LINKS.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className={LEGAL_LINK}>
                    <span className="link-grow">{link.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          {/* Liens légaux communs des applications KAYZEN (compte KAYZEN : CGV, rétractation, résiliation). */}
          <nav aria-label="Contrat des applications KAYZEN">
            <ul className="flex list-none flex-wrap items-center gap-x-5 p-0 md:justify-end">
              {LIENS_LEGAUX.map((lien) => (
                <li key={lien.href}>
                  <a href={lien.href} className={LEGAL_LINK}>
                    <span className="link-grow">{lien.libelle}</span>
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <p className="mt-3 text-xs leading-relaxed text-white/65">
            Les montants affichés sont des plafonds légaux théoriques, jamais une prévision de sanction. Analyse
            technique automatisée, sans valeur de consultation juridique.
          </p>
        </InViewGroup>

        {/* Signature en filigrane, 14 vw comme sur www. Décor pur, écrit en CSS : le nom est déjà
            lu plus haut, et ce n'est pas un texte à contraster. */}
        <div aria-hidden="true" className="pointer-events-none select-none overflow-hidden">
          <p className="font-display -mb-[3vw] text-center text-[14vw] font-extrabold leading-[0.8] tracking-tighter text-white/[0.06] after:content-['KONSENT']" />
        </div>
      </footer>
      <BackToTop />
    </>
  );
}
