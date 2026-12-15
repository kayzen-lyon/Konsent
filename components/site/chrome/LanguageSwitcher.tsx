"use client";

import { useEffect, useRef, useState } from "react";
import { Check } from "../icons";

/**
 * Sélecteur de langue, même construction que celui de www : le drapeau seul ouvre un
 * panneau, chaque langue porte son nom dans sa propre langue.
 *
 * Seules les langues dont le contenu existe réellement sont listées. Konsent n'est publié
 * qu'en français : le panneau n'a qu'une entrée. Ajouter une langue = ajouter une ligne
 * ici, une fois ses pages traduites.
 */
export interface SiteLocale {
  code: string;
  hreflang: string;
  endonym: string;
  flag: string;
  dir: "ltr" | "rtl";
}

export const LOCALES: readonly SiteLocale[] = [
  { code: "fr", hreflang: "fr", endonym: "Français", flag: "/flags/fr.svg", dir: "ltr" },
];

const CURRENT: SiteLocale = LOCALES[0] ?? { code: "fr", hreflang: "fr", endonym: "Français", flag: "/flags/fr.svg", dir: "ltr" };

export function LanguageSwitcher() {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  // Échap ferme et rend le focus au déclencheur ; les flèches parcourent la liste.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      const items = Array.from(rootRef.current?.querySelectorAll<HTMLElement>("[role='menuitem']") ?? []);
      if (!items.length) return;
      event.preventDefault();
      const at = items.indexOf(document.activeElement as HTMLElement);
      const next = event.key === "ArrowDown" ? at + 1 : at - 1;
      items[(next + items.length) % items.length]?.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  // Clic hors du composant : `mousedown`, pour fermer avant qu'une navigation ne l'emporte.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  // Ouverture : le focus entre dans le panneau.
  useEffect(() => {
    if (!open) return;
    rootRef.current?.querySelector<HTMLElement>("[role='menuitem']")?.focus();
  }, [open]);

  return (
    <div
      ref={rootRef}
      className="relative"
      onBlur={(event) => {
        const next = event.relatedTarget as Node | null;
        if (next && !event.currentTarget.contains(next)) setOpen(false);
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Langue : ${CURRENT.endonym}. Changer de langue`}
        className="flex h-11 w-11 items-center justify-center rounded-full text-muted transition-colors duration-150 hover:bg-surface-high hover:text-ink-2"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={CURRENT.flag}
          alt=""
          width={22}
          height={16}
          className="h-4 w-[22px] rounded-[2px] object-cover shadow-[0_0_0_1px_var(--color-line)]"
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Choisir la langue"
          className="absolute end-0 top-full z-50 mt-2 min-w-[13rem] overflow-y-auto rounded-2xl border border-line bg-surface py-2 shadow-lg"
        >
          {LOCALES.map((locale) => (
            <button
              key={locale.code}
              type="button"
              role="menuitem"
              lang={locale.hreflang}
              dir={locale.dir}
              onClick={() => setOpen(false)}
              aria-current={locale.code === CURRENT.code ? "true" : undefined}
              className="font-display flex w-full items-center gap-3 bg-surface-low px-4 py-2.5 text-start text-sm font-semibold text-flame transition-colors duration-150"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={locale.flag}
                alt=""
                width={22}
                height={16}
                loading="lazy"
                decoding="async"
                className="h-4 w-[22px] shrink-0 rounded-[2px] object-cover shadow-[0_0_0_1px_var(--color-line)]"
              />
              <span className="flex-1">{locale.endonym}</span>
              <Check className="h-4 w-4 shrink-0" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
