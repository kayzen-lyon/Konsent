"use client";

import { useEffect, useState } from "react";

/**
 * Copie d'un correctif dans le presse-papiers.
 *
 * Absent sans JavaScript (il ne pourrait rien faire) et à l'impression : le
 * texte du correctif reste lisible dans le rapport, ce bouton n'est qu'un
 * raccourci.
 */
export function CopyFixButton({
  text,
  label = "Copier le correctif",
  context,
}: {
  text: string;
  label?: string;
  /** Règle concernée, ajoutée au nom accessible : les boutons sont nombreux. */
  context?: string;
}) {
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState("");
  useEffect(() => setReady(true), []);

  async function copy() {
    // La zone est vidée d'abord, puis remplie un instant après : sans ce
    // battement, une deuxième copie (même texte) ne serait pas réannoncée.
    setStatus("");
    let message: string;
    try {
      await navigator.clipboard.writeText(text);
      message = "Correctif copié dans le presse-papiers.";
    } catch {
      message = "La copie a échoué : sélectionnez le texte manuellement.";
    }
    window.setTimeout(() => setStatus(message), 100);
  }

  return (
    <span className="mt-2 flex flex-wrap items-center gap-2 print:hidden">
      {ready ? (
        <button
          type="button"
          onClick={copy}
          className="font-display inline-flex min-h-9 items-center rounded-full border border-line px-3 text-[12px] font-semibold text-ink-2 transition-colors hover:border-flame hover:text-flame"
        >
          {label}
          {context ? <span className="sr-only"> : {context}</span> : null}
        </button>
      ) : null}
      <span role="status" className="text-[11px] text-muted">
        {status}
      </span>
    </span>
  );
}
