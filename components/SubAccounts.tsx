"use client";

import { useRef, useState } from "react";

interface SubAccount {
  id: string;
  email: string;
  createdAt: string;
}

/**
 * Gestion des sous-comptes clients d'une agence.
 *
 * Le composant n'arbitre rien : il affiche ce que la route renvoie et les
 * refus tels qu'ils lui parviennent. Toute la décision d'accès vit dans
 * `lib/agency/tenancy.ts`, et une vérification recopiée ici finirait par
 * diverger — c'est toujours la copie oubliée qui laisse passer.
 */
export function SubAccounts({
  initial,
  quota,
}: {
  initial: readonly SubAccount[];
  quota: number;
}) {
  const [list, setList] = useState<readonly SubAccount[]>(initial);
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState<{ tone: "error" | "ok"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const titleRef = useRef<HTMLParagraphElement>(null);

  const full = list.length >= quota;

  async function attach(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/agence/sous-comptes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = (await res.json()) as { invited?: boolean; message?: string; error?: string };
      if (!res.ok || !data.invited) {
        setMessage({ tone: "error", text: data.error ?? "Invitation impossible." });
        return;
      }
      // Rien n'est ajouté à la liste : le rattachement n'existe qu'une fois
      // l'invitation acceptée par le titulaire de l'adresse.
      setEmail("");
      setMessage({
        tone: "ok",
        text:
          data.message ??
          "Invitation enregistrée. Le client apparaîtra ici dès qu'il l'aura acceptée depuis son espace.",
      });
    } catch {
      setMessage({ tone: "error", text: "Le service n'a pas répondu." });
    } finally {
      setBusy(false);
    }
  }

  async function detach(id: string) {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/agence/sous-comptes", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setMessage({ tone: "error", text: data.error ?? "Détachement impossible." });
        return;
      }
      setList((current) => current.filter((c) => c.id !== id));
      // Le bouton activé disparaît avec la ligne : le focus revient au titre.
      titleRef.current?.focus();
      // Le détachement ne supprime pas le compte : le dire évite de laisser
      // croire à un effacement qui n'a pas eu lieu.
      setMessage({
        tone: "ok",
        text: "Client détaché. Son compte subsiste et redevient autonome ; ses données ne vous sont plus visibles.",
      });
    } catch {
      setMessage({ tone: "error", text: "Le service n'a pas répondu." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl bg-surface p-5 ring-1 ring-line shadow-md">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p ref={titleRef} tabIndex={-1} className="tech text-[10px] text-muted outline-none">
          Sous-comptes clients
        </p>
        <p className="tabular text-[12px] text-muted">
          {list.length} / {quota}
        </p>
      </div>

      {list.length === 0 ? (
        <p className="mt-3 text-sm text-muted">
          Aucun client rattaché. Un sous-compte donne à votre client l&apos;accès à ses seuls
          domaines — il ne voit ni les vôtres, ni ceux de vos autres clients.
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-line">
          {list.map((client) => (
            <li key={client.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-[14px] text-ink-2">{client.email}</p>
                <p className="text-[11px] text-muted">
                  rattaché le {new Date(client.createdAt).toLocaleDateString("fr-FR")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void detach(client.id)}
                disabled={busy}
                className="tech rounded border border-ink/20 px-3 py-1.5 text-[10px] text-ink-2 transition hover:border-crit hover:text-crit disabled:opacity-50"
              >
                Détacher<span className="sr-only"> {client.email}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={attach} className="mt-4 flex flex-wrap gap-2">
        <label className="sr-only" htmlFor="client-email">
          Adresse du client à inviter
        </label>
        <input
          id="client-email"
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="client@exemple.fr"
          disabled={busy || full}
          className="min-w-0 flex-1 rounded border border-line px-3 py-2 text-sm text-ink-2 disabled:bg-paper"
        />
        <button
          type="submit"
          disabled={busy || full}
          className="tech rounded-full bg-flame shadow-md px-4 py-2 text-[10px] text-white transition hover:bg-flame-dark disabled:opacity-50"
        >
          {busy ? "…" : "Inviter"}
        </button>
      </form>

      {full ? (
        <p className="mt-2 text-[12px] text-warn">
          Les {quota} sous-comptes inclus dans votre offre sont utilisés.
        </p>
      ) : null}

      {/* Zone d'annonce toujours présente : les confirmations y sont lues ;
          les erreurs passent par role="alert". */}
      <div role="status">
        {message?.tone === "ok" ? (
          <p className="mt-3 text-[13px] leading-relaxed text-ok">{message.text}</p>
        ) : null}
      </div>
      {message?.tone === "error" ? (
        <p role="alert" className="mt-3 text-[13px] leading-relaxed text-crit">
          {message.text}
        </p>
      ) : null}
    </div>
  );
}
