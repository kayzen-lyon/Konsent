"use client";

import { useId, useState, type FormEvent } from "react";

/** Vue d'une clé, telle que la route la renvoie : jamais de secret ni d'empreinte. */
export interface ApiKeyItem {
  id: string;
  label: string;
  hint: string;
  scopes: readonly string[];
  monthlyQuota: number;
  used: number;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

const when = (value: string | null) =>
  value ? new Date(value).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" }) : "jamais";

const fmt = (n: number) => n.toLocaleString("fr-FR");

/**
 * Clés d'API en libre-service.
 *
 * Le secret n'existe en clair qu'une fois : dans la réponse de création,
 * gardé en mémoire par ce composant le temps de le copier. Il n'est ni écrit
 * dans l'URL, ni stocké dans le navigateur, ni relisible ensuite.
 */
export function ApiKeys({
  initial,
  scopes,
  quota,
  maxActive,
}: {
  initial: readonly ApiKeyItem[];
  /** Portées disponibles et leur libellé. */
  scopes: readonly { id: string; label: string }[];
  /** Quota mensuel attribué par l'offre du compte. */
  quota: number;
  maxActive: number;
}) {
  const uid = useId();
  const [keys, setKeys] = useState<readonly ApiKeyItem[]>(initial);
  const [label, setLabel] = useState("");
  const [chosen, setChosen] = useState<readonly string[]>(scopes.map((s) => s.id));
  const [secret, setSecret] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const active = keys.filter((k) => !k.revokedAt);

  async function call(payload: Record<string, unknown>) {
    const res = await fetch("/api/compte/cles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { ok: res.ok, data };
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    setSecret(null);
    setCopied(false);
    try {
      const { ok, data } = await call({ action: "create", label, scopes: chosen });
      if (!ok) {
        setMessage({ tone: "error", text: String(data["error"] ?? "Création impossible.") });
        return;
      }
      setKeys([data["key"] as ApiKeyItem, ...keys]);
      setSecret(String(data["secret"] ?? ""));
      setLabel("");
      setMessage({ tone: "ok", text: "Clé créée." });
    } catch {
      setMessage({ tone: "error", text: "Le service n'a pas répondu." });
    } finally {
      setBusy(false);
    }
  }

  async function revoke(key: ApiKeyItem) {
    if (!window.confirm(`Révoquer la clé « ${key.label} » ? Les appels qui l'utilisent seront refusés immédiatement.`)) {
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const { ok, data } = await call({ action: "revoke", id: key.id });
      if (!ok) {
        setMessage({ tone: "error", text: String(data["error"] ?? "Révocation impossible.") });
        return;
      }
      setKeys(keys.map((k) => (k.id === key.id ? { ...k, revokedAt: new Date().toISOString() } : k)));
      setMessage({ tone: "ok", text: `Clé « ${key.label} » révoquée.` });
    } catch {
      setMessage({ tone: "error", text: "Le service n'a pas répondu." });
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!secret) return;
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  const labelId = `${uid}-nom`;
  const helpId = `${uid}-aide`;

  return (
    <div className="space-y-6">
      <form onSubmit={create} className="rounded-3xl border border-line bg-surface p-5">
        <h3 className="font-display text-base font-bold text-ink-2">Créer une clé</h3>
        <p id={helpId} className="mt-1 text-[13px] leading-relaxed text-muted">
          Quota de votre offre : {fmt(quota)} appels par période de 30 jours et par clé ·{" "}
          {active.length}/{maxActive} clés actives. La clé s&apos;envoie dans l&apos;en-tête{" "}
          <code>Authorization: Bearer kzc_…</code>, jamais dans l&apos;URL.
        </p>
        <div className="mt-4 flex flex-col gap-1">
          <label htmlFor={labelId} className="text-[13px] font-semibold text-ink-2">
            Nom de la clé
          </label>
          <input
            id={labelId}
            required
            maxLength={60}
            autoComplete="off"
            aria-describedby={helpId}
            placeholder="CI préproduction"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            className="min-h-11 rounded-lg border border-line bg-surface px-3 text-[14px] text-ink-2"
          />
        </div>
        <fieldset className="mt-4">
          <legend className="text-[13px] font-semibold text-ink-2">Portées (moindre privilège)</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {scopes.map((s) => (
              <label key={s.id} className="flex min-h-11 items-start gap-2 text-[13px] text-ink-2">
                <input
                  type="checkbox"
                  className="mt-1 h-4 w-4"
                  checked={chosen.includes(s.id)}
                  onChange={(e) =>
                    setChosen(e.target.checked ? [...chosen, s.id] : chosen.filter((c) => c !== s.id))
                  }
                />
                <span>
                  <code className="text-[12px]">{s.id}</code> — {s.label}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <button
          type="submit"
          disabled={busy || chosen.length === 0 || active.length >= maxActive}
          className="font-display btn-primary mt-4 min-h-11 rounded-full bg-flame px-5 text-sm font-bold text-white disabled:opacity-60"
        >
          Créer la clé
        </button>
      </form>

      <div role="status" aria-live="polite" className="empty:hidden">
        {message ? (
          <p className={`text-[13px] ${message.tone === "ok" ? "text-ink-2" : "text-crit-text"}`}>
            {message.tone === "ok" ? "Fait : " : "Erreur : "}
            {message.text}
          </p>
        ) : null}
      </div>

      {secret ? (
        <div className="rounded-lg border-l-2 border-flame bg-surface-high p-4">
          <p className="text-[14px] font-semibold text-ink-2">Votre clé — affichée une seule fois</p>
          <p className="mt-1 text-[13px] text-muted">
            Copiez-la maintenant et rangez-la dans le gestionnaire de secrets de votre outil (secret
            GitHub, variable d&apos;environnement). Nous n&apos;en gardons que l&apos;empreinte : perdue,
            elle se révoque et se remplace, elle ne se retrouve pas.
          </p>
          <code className="mt-3 block break-all rounded bg-surface p-3 font-mono text-[13px] text-ink-2">
            {secret}
          </code>
          <button
            type="button"
            onClick={copy}
            className="font-display mt-3 min-h-11 rounded-full border-2 border-flame px-5 text-sm font-bold text-flame"
          >
            {copied ? "Copiée" : "Copier la clé"}
          </button>
        </div>
      ) : null}

      {keys.length === 0 ? (
        <p className="text-[15px] text-muted">Aucune clé pour l&apos;instant.</p>
      ) : (
        <div className="overflow-x-auto rounded-3xl border border-line bg-surface">
          <table className="w-full min-w-[40rem] border-collapse text-left text-[14px] text-ink-2">
            <caption className="sr-only">Clés d&apos;API du compte</caption>
            <thead>
              <tr className="border-b border-line text-[12px] text-muted">
                <th scope="col" className="px-4 py-3 font-semibold">Nom</th>
                <th scope="col" className="px-4 py-3 font-semibold">Clé</th>
                <th scope="col" className="px-4 py-3 font-semibold">Consommation (30 j)</th>
                <th scope="col" className="px-4 py-3 font-semibold">Dernière utilisation</th>
                <th scope="col" className="px-4 py-3 font-semibold">État</th>
              </tr>
            </thead>
            <tbody>
              {keys.map((k) => (
                <tr key={k.id} className="border-b border-slate-100 last:border-0 align-top">
                  <td className="px-4 py-3">
                    <span className="font-semibold">{k.label}</span>
                    <span className="mt-1 block text-[12px] text-muted">{k.scopes.join(", ")}</span>
                  </td>
                  <td className="px-4 py-3 font-mono text-[12px]">{k.hint}…</td>
                  <td className="px-4 py-3">
                    {k.revokedAt ? "—" : `${fmt(k.used)} / ${fmt(k.monthlyQuota)}`}
                  </td>
                  <td className="px-4 py-3">{when(k.lastUsedAt)}</td>
                  <td className="px-4 py-3">
                    {k.revokedAt ? (
                      <span className="text-[13px] text-muted">révoquée le {when(k.revokedAt)}</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => revoke(k)}
                        disabled={busy}
                        className="font-display min-h-11 rounded-full border-2 border-line px-4 text-[13px] font-bold text-ink-2 hover:bg-surface-high disabled:opacity-60"
                      >
                        Révoquer<span className="sr-only"> la clé {k.label}</span>
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
