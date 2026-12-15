"use client";

import { useEffect, useId, useRef, useState } from "react";
import { applyPref, readPref, type PrefName } from "./theme";
import { Accessibility } from "./icons";

/**
 * Bouton d'accessibilité flottant, même emplacement et même construction que sur www
 * (en bas à gauche, panneau ouvert au clic, Échap et clic extérieur ferment). Les réglages
 * sont ceux de Konsent : taille du texte, contraste renforcé, animations réduites. Mêmes clés
 * de stockage qu'avant (lues avant le premier rendu par le script de thème) ; rien n'est écrit
 * tant que le visiteur ne choisit pas, et rien ne quitte le navigateur.
 */
const GROUPS: { name: PrefName; legend: string; options: { value: string | null; label: string; sr?: string }[] }[] = [
  {
    name: "text",
    legend: "Taille du texte",
    options: [
      { value: null, label: "A", sr: "Taille normale" },
      { value: "lg", label: "A+", sr: "Texte agrandi" },
      { value: "xl", label: "A++", sr: "Texte très agrandi" },
    ],
  },
  {
    name: "contrast",
    legend: "Contraste",
    options: [
      { value: null, label: "Normal" },
      { value: "high", label: "Renforcé" },
    ],
  },
  {
    name: "motion",
    legend: "Animations",
    options: [
      { value: null, label: "Normales" },
      { value: "reduce", label: "Réduites" },
    ],
  },
];

export function AccessibilityToggle() {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<Record<PrefName, string | null> | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    setValues({ text: readPref("text"), contrast: readPref("contrast"), motion: readPref("motion") });
  }, []);

  // Fermeture à Échap et au clic extérieur : un panneau resté ouvert masquerait le bas de page.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        btnRef.current?.focus();
      }
    };
    const onClick = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open]);

  function set(name: PrefName, value: string | null) {
    applyPref(name, value);
    setValues((v) => (v ? { ...v, [name]: value } : v));
  }

  return (
    <div
      ref={rootRef}
      className="fixed bottom-[calc(1.25rem+env(safe-area-inset-bottom,0px))] left-[max(0.5rem,env(safe-area-inset-left))] z-40 print:hidden md:bottom-8 md:left-[max(1.5rem,env(safe-area-inset-left))]"
    >
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex h-11 w-11 items-center justify-center rounded-full bg-secondary text-white shadow-lg transition-colors hover:bg-ink"
        aria-label="Options d’accessibilité"
        aria-expanded={open}
        aria-controls={panelId}
      >
        <Accessibility className="h-5 w-5" />
      </button>

      {open && (
        <div
          id={panelId}
          role="group"
          aria-label="Options d’accessibilité"
          className="absolute bottom-14 left-0 w-64 space-y-4 rounded-2xl border border-line bg-surface p-5 shadow-lg"
        >
          <p className="font-display text-sm font-bold text-ink-2">Accessibilité</p>
          {GROUPS.map((group) => (
            <fieldset key={group.name} className="space-y-2">
              <legend className="font-display text-xs font-semibold uppercase tracking-[0.14em] text-muted">
                {group.legend}
              </legend>
              <div className="flex gap-2">
                {group.options.map((opt) => {
                  const active = values !== null && values[group.name] === opt.value;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      aria-pressed={active}
                      onClick={() => set(group.name, opt.value)}
                      className={`font-display flex min-h-11 flex-1 items-center justify-center rounded-xl border px-2 text-sm font-semibold transition-colors ${
                        active
                          ? "border-flame bg-flame-bg text-flame-deep"
                          : "border-line text-ink-2 hover:bg-surface-high"
                      }`}
                    >
                      {opt.label}
                      {opt.sr ? <span className="sr-only"> : {opt.sr}</span> : null}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ))}
        </div>
      )}
    </div>
  );
}
