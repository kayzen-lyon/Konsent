"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ArrowUpRight, Close } from "../icons";
import { MobileToolsMenu } from "../MobileToolsMenu";
import { AGENCY_LINKS, APPOINTMENT_LABEL, FEATURED_APPS, GROUP_LINKS, QUOTE_LABEL } from "@/lib/groupe";

export const NAV = [
  { href: "/fonctionnalites", label: "Fonctionnalités" },
  { href: "/surveillance", label: "Surveillance" },
  { href: "/outils", label: "Outils gratuits" },
  { href: "/regles", label: "Référentiel" },
  { href: "/tarifs", label: "Tarifs" },
  { href: "/contact", label: "Contact" },
];

const SECTION_TITLE = "font-display mb-3 text-sm font-bold uppercase tracking-[0.18em] text-flame";

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

interface MobileMenuProps {
  open: boolean;
  currentPath: string;
  onClose: () => void;
}

/**
 * Panneau du menu mobile, même enveloppe que celui de www : dialogue modal suspendu sous le
 * bandeau et l'en-tête, navigation du produit, appel à l'action, puis le groupe KAYZEN.
 * Focus piégé, Échap ferme, le focus revient au bouton d'ouverture.
 */
export function MobileMenu({ open, currentPath, onClose }: MobileMenuProps) {
  const [mounted, setMounted] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const lastFocused = useRef<HTMLElement | null>(null);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    lastFocused.current = document.activeElement as HTMLElement;
    const focusables = () =>
      Array.from(
        panelRef.current?.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      ).filter((el) => el.offsetParent !== null);
    focusables()[0]?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusables();
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      lastFocused.current?.focus();
    };
  }, [open, onClose]);

  if (!mounted || !open) return null;

  return createPortal(
    <div
      ref={panelRef}
      id="mobile-menu-panel"
      className="menu-panel-enter fixed inset-x-0 bottom-0 top-[calc(var(--topbanner-h)+var(--header-h))] z-[80] overflow-y-auto bg-paper lg:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Menu de navigation"
    >
      <div className="mx-auto max-w-5xl px-5 py-6">
        <div className="space-y-6">
          <div className="flex items-start gap-3">
            <ul className="flex flex-1 flex-wrap gap-2">
              {NAV.filter((link) => link.href !== "/outils").map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    onClick={onClose}
                    aria-current={isActive(currentPath, link.href) ? "page" : undefined}
                    className={`font-display flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold transition-colors duration-200 ${
                      isActive(currentPath, link.href)
                        ? "border-flame bg-flame text-on-primary"
                        : "border-line bg-surface text-ink-2 hover:border-flame hover:text-flame"
                    }`}
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer le menu"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-ink-2 transition-colors duration-150 hover:bg-surface-high"
            >
              <Close className="h-5 w-5" />
            </button>
          </div>

          <MobileToolsMenu active={isActive(currentPath, "/outils")} onNavigate={onClose} />

          <div className="flex flex-col gap-3 sm:flex-row">
            <Link
              href="/#scan"
              onClick={onClose}
              className="font-display btn-primary flex h-14 w-full items-center justify-center rounded-full bg-flame px-8 font-bold text-on-primary sm:w-auto"
            >
              Auditer mon site
            </Link>
            <Link
              href="/connexion"
              onClick={onClose}
              className="font-display flex h-14 w-full items-center justify-center rounded-full border border-line bg-surface px-8 font-semibold text-ink-2 transition-colors hover:bg-surface-high sm:w-auto"
            >
              Mon espace
            </Link>
          </div>

          <section aria-labelledby="mobile-kayzen" className="rounded-3xl border border-line bg-surface p-4 shadow-lg">
            <h2 id="mobile-kayzen" className={SECTION_TITLE}>
              KAYZEN
            </h2>
            <ul className="mb-4 grid grid-cols-1 gap-1 sm:grid-cols-2">
              {AGENCY_LINKS.map((link) => (
                <li key={link.href}>
                  <a
                    href={link.href}
                    className="block rounded-2xl border border-transparent px-3 py-2 transition-colors duration-200 hover:border-line hover:bg-surface-low"
                  >
                    <span className="font-display block text-sm font-semibold text-ink-2">{link.label}</span>
                    <span className="block text-xs text-muted">{link.desc}</span>
                  </a>
                </li>
              ))}
            </ul>
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {FEATURED_APPS.map((app) => (
                <li key={app.id}>
                  <a
                    href={app.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-12 items-center gap-1.5 rounded-xl border border-line px-3 text-sm font-semibold leading-tight text-ink-2 transition-colors hover:border-flame hover:text-flame"
                  >
                    {app.name}
                    <ArrowUpRight className="ml-auto h-3.5 w-3.5 shrink-0 text-muted" />
                    <span className="sr-only">(nouvel onglet)</span>
                  </a>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex flex-col gap-3 sm:flex-row">
              <a
                href={GROUP_LINKS.appointment}
                className="font-display flex h-12 w-full items-center justify-center rounded-full border border-line bg-surface-low px-6 text-sm font-semibold text-ink-2 transition-colors hover:bg-surface-high sm:w-auto"
              >
                {APPOINTMENT_LABEL}
              </a>
              <a
                href={GROUP_LINKS.quote}
                className="font-display btn-primary flex h-12 w-full items-center justify-center rounded-full bg-flame px-6 text-sm font-bold text-on-primary sm:w-auto"
              >
                {QUOTE_LABEL}
              </a>
            </div>
          </section>
        </div>
      </div>
    </div>,
    document.body,
  );
}
