"use client";

import { ArrowRight, ArrowUpRight } from "../icons";
import { AGENCY_LINKS, FEATURED_APPS, GROUP_LINKS, QUOTE_LABEL } from "@/lib/groupe";

interface MegaMenuProps {
  onMouseEnter: () => void;
  onMouseLeave: () => void;
}

const GROUP_TITLE = "font-display mb-3 text-xs font-bold uppercase tracking-widest text-flame";
const ITEM = "block text-sm text-muted transition-colors duration-200 hover:text-ink-2 focus-visible:text-ink-2";

/**
 * Panneau « KAYZEN » du méga-menu, même enveloppe que celui de www : panneau pleine largeur
 * suspendu à l'en-tête, le site de l'agence à gauche, les six applications en vignettes à
 * droite, bandeau d'actions en bas. Le panneau « Outils gratuits » reste celui de ToolsMenu.
 */
export function MegaMenu({ onMouseEnter, onMouseLeave }: MegaMenuProps) {
  return (
    <div
      data-mega-menu=""
      id="mega-group"
      className="mega-menu-active absolute left-0 top-full z-40 hidden w-full border-b border-line bg-surface shadow-lg lg:block"
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      <div className="mx-auto max-w-7xl px-6 py-8">
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] gap-10">
          <div role="group" aria-label="Le site KAYZEN">
            <p className={GROUP_TITLE}>Le site KAYZEN</p>
            <ul className="space-y-2.5">
              {AGENCY_LINKS.map((link) => (
                <li key={link.href}>
                  <a href={link.href} className={ITEM}>
                    <span className="font-semibold text-ink-2">{link.label}</span>
                    <span className="block text-xs">{link.desc}</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
          <div role="group" aria-label="Applications KAYZEN">
            <p className={GROUP_TITLE}>Applications KAYZEN</p>
            <ul className="grid grid-cols-4 gap-x-4 gap-y-4">
              {FEATURED_APPS.map((app) => (
                <li key={app.id}>
                  <a href={app.href} target="_blank" rel="noopener noreferrer" className="group block">
                    <span className="block aspect-[16/10] overflow-hidden rounded-lg border border-line bg-surface-low">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={app.thumb}
                        alt=""
                        width={400}
                        height={225}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover object-top transition-transform duration-500 group-hover:scale-[1.04] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
                      />
                    </span>
                    <span className="mt-2 flex items-center gap-1 text-sm font-semibold text-ink-2">
                      {app.name}
                      <ArrowUpRight className="h-3.5 w-3.5 text-muted" />
                      <span className="sr-only">(nouvel onglet)</span>
                    </span>
                    <span className="block text-xs text-muted">{app.blurb}</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
      <div className="border-t border-line bg-surface-low">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <a
            href={GROUP_LINKS.products}
            className="font-display inline-flex items-center gap-1.5 text-sm font-semibold text-flame hover:underline"
          >
            Toutes les applications <ArrowRight className="h-4 w-4" />
          </a>
          <a
            href={GROUP_LINKS.quote}
            className="font-display btn-primary inline-flex h-10 items-center rounded-full bg-flame px-5 text-sm font-bold text-on-primary"
          >
            {QUOTE_LABEL}
          </a>
        </div>
      </div>
    </div>
  );
}
