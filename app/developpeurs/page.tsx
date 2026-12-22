import Link from "next/link";
import type { Metadata } from "next";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { Disclaimer, SectionTitle } from "@/components/primitives";
import { CopyCodeBlock } from "@/components/tools/ProcessingRegisterGenerator";
import { REFUSAL_MESSAGES, type RefusalReason } from "@/lib/api/keys";
import { API_ACCESS_NOTE, API_ROUTES, SCOPES, SCOPE_LABELS } from "@/lib/api/registry";
import {
  API_MONTHLY_QUOTA,
  KONSENT_PRO,
  CRAWL_PAGES,
  MAX_ACTIVE_API_KEYS,
  PLANS,
  ALL_FEATURES_FREE,
  apiQuotaFor,
} from "@/lib/billing/plans";
import { EDITOR } from "@/lib/disclaimer";

export const metadata: Metadata = {
  title: "Développeurs : clés d'API, quotas et OpenAPI",
  description:
    "Créez une clé d'API Konsent depuis votre espace, choisissez ses portées, suivez sa consommation et révoquez-la. Authentification Bearer, quotas mensuels, codes d'erreur, routes et description OpenAPI.",
  alternates: { canonical: "/developpeurs", languages: { fr: "/developpeurs", "x-default": "/developpeurs" } },
};

const SITE = EDITOR.productSite;

const CURL = `export KONSENT_API_KEY="kzc_…"   # créée dans /espace#cles-api

curl -s "${SITE}/api/scan?url=exemple.fr" \\
  -H "Authorization: Bearer $KONSENT_API_KEY" \\
  -D - | grep -i '^x-konsent-quota'`;

const NODE = `const res = await fetch("${SITE}/api/scan?url=exemple.fr", {
  headers: { Authorization: \`Bearer \${process.env.KONSENT_API_KEY}\` },
});
if (res.status === 429) throw new Error("Quota ou limite de débit atteint");
const { scan, findings, coverage, crawl, disclaimer } = await res.json();
console.log(scan.score, scan.grade, findings.length, coverage.notEvaluated.length);`;

const STATUS: Record<RefusalReason, number> = {
  NO_KEY: 401,
  UNKNOWN_KEY: 401,
  REVOKED: 401,
  MISSING_SCOPE: 403,
  QUOTA_EXCEEDED: 429,
};

const fmt = (n: number) => n.toLocaleString("fr-FR");

export default function DevelopersPage() {
  return (
    <div className="mx-auto max-w-5xl px-6 py-16">
      <Breadcrumbs items={[{ href: "/developpeurs", label: "Développeurs" }]} />
      <p className="tech text-[10px] text-accent">Développeurs</p>
      <h1 className="display mt-2 text-4xl text-ink-2">L&apos;API Konsent, clé en main</h1>
      <p className="mt-5 max-w-3xl text-lg leading-relaxed text-muted">
        Une clé se crée en trente secondes depuis votre espace, sans demande ni carte bancaire. Elle
        porte un nom, les portées que vous choisissez, un quota mensuel et la date de sa dernière
        utilisation ; elle se révoque d&apos;un clic. Chaque réponse embarque l&apos;avertissement :
        un constat automatisé n&apos;est pas une consultation juridique.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link
          href="/espace#cles-api"
          className="font-display btn-primary inline-flex min-h-11 items-center rounded-full bg-flame px-5 text-sm font-bold text-white"
        >
          Créer une clé
        </Link>
        <a
          href="/api/openapi.json"
          className="inline-flex min-h-11 items-center rounded-full border-2 border-flame px-5 text-sm font-semibold text-flame"
        >
          Description OpenAPI
        </a>
      </div>

      <section className="mt-14" id="demarrer">
        <SectionTitle eyebrow="1" title="Démarrer" />
        <ol className="max-w-3xl list-decimal space-y-2 pl-5 text-[15px] leading-relaxed text-ink-2">
          <li>
            Connectez-vous (lien par e-mail, sans mot de passe), puis ouvrez{" "}
            <Link href="/espace#cles-api" className="text-flame underline underline-offset-4">
              Votre espace › Clés d&apos;API
            </Link>
            .
          </li>
          <li>Nommez la clé (« CI préproduction ») et ne cochez que les portées utiles.</li>
          <li>
            Copiez la clé affichée : elle ne le sera qu&apos;une fois. Nous n&apos;en gardons que
            l&apos;empreinte SHA-256 ; une clé perdue se révoque et se remplace.
          </li>
          <li>
            Envoyez-la dans l&apos;en-tête <code>Authorization: Bearer kzc_…</code>. Jamais en
            paramètre d&apos;URL : elle finirait dans les journaux et l&apos;en-tête Referer.
          </li>
        </ol>
        <CopyCodeBlock caption="Terminal — analyser une adresse et lire le quota restant" code={CURL} />
        <CopyCodeBlock caption="Node.js 18+ — fetch natif" code={NODE} />
      </section>

      <section className="mt-14" id="quotas">
        <SectionTitle
          eyebrow="2"
          title="Quotas et exploration selon l'offre"
          description="Le quota est attribué à la création de la clé, selon l'offre du compte. Il se compte sur une période glissante de 30 jours, clé par clé."
        />
        <div className="overflow-x-auto rounded-3xl border border-line bg-surface">
          <table className="w-full min-w-[32rem] border-collapse text-left text-[14px] text-ink-2">
            <caption className="sr-only">Quotas d&apos;API et pages explorées par offre</caption>
            <thead>
              <tr className="border-b border-line text-[12px] text-muted">
                <th scope="col" className="px-4 py-3 font-semibold">Offre</th>
                <th scope="col" className="px-4 py-3 font-semibold">Appels par clé / 30 jours</th>
                <th scope="col" className="px-4 py-3 font-semibold">Pages internes explorées par analyse</th>
              </tr>
            </thead>
            <tbody>
              {PLANS.map((p) => (
                <tr key={p.id} className="border-b border-slate-100 last:border-0">
                  <th scope="row" className="px-4 py-3 font-semibold">{p.name}</th>
                  <td className="px-4 py-3">{fmt(API_MONTHLY_QUOTA[p.id])}</td>
                  <td className="px-4 py-3">{CRAWL_PAGES[p.id]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="mt-4 max-w-3xl list-disc space-y-1.5 pl-5 text-[15px] leading-relaxed text-muted">
          {ALL_FEATURES_FREE ? (
            <li>
              Chaque compte gratuit reçoit les droits de
              l&apos;offre la plus complète, soit {fmt(apiQuotaFor("agence"))} appels par clé. <Link href="/tarifs#konsent-pro">Konsent Pro</Link> porte ce quota à {fmt(KONSENT_PRO.apiQuota)}, clés existantes comprises.
            </li>
          ) : null}
          <li>{MAX_ACTIVE_API_KEYS} clés actives au plus par compte.</li>
          <li>
            Chaque réponse authentifiée porte <code>X-Konsent-Quota-Limit</code> et{" "}
            <code>X-Konsent-Quota-Remaining</code> : anticipez le mur plutôt que de le découvrir en 429.
          </li>
          <li>
            Indépendamment du quota, les routes d&apos;analyse sont limitées à 20 appels par tranche de
            10 minutes et par adresse IP ; l&apos;en-tête <code>Retry-After</code> donne le délai.
          </li>
          <li>
            Pages explorées : l&apos;accueil (protocole en trois phases quand le navigateur
            d&apos;analyse est disponible), les pages légales, puis les pages internes trouvées par
            les liens de l&apos;accueil et le sitemap, dans le respect de votre robots.txt. Elles sont
            listées dans le champ <code>crawl</code> de la réponse.
          </li>
        </ul>
      </section>

      <section className="mt-14" id="portees">
        <SectionTitle eyebrow="3" title="Portées" description="Une clé ne porte que ce que vous lui donnez." />
        <dl className="grid max-w-3xl gap-3 sm:grid-cols-2">
          {SCOPES.map((s) => (
            <div key={s} className="rounded-2xl border border-line bg-surface p-4">
              <dt className="font-mono text-[13px] text-ink-2">{s}</dt>
              <dd className="mt-1 text-[14px] text-muted">{SCOPE_LABELS[s]}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="mt-14" id="routes">
        <SectionTitle eyebrow="4" title="Routes" description={API_ACCESS_NOTE} />
        <div className="overflow-x-auto rounded-3xl border border-line bg-surface">
          <table className="w-full min-w-[40rem] border-collapse text-left text-[14px] text-ink-2">
            <caption className="sr-only">Routes de l&apos;API publique</caption>
            <thead>
              <tr className="border-b border-line text-[12px] text-muted">
                <th scope="col" className="px-4 py-3 font-semibold">Route</th>
                <th scope="col" className="px-4 py-3 font-semibold">Rôle</th>
                <th scope="col" className="px-4 py-3 font-semibold">Clé</th>
                <th scope="col" className="px-4 py-3 font-semibold">Portée</th>
              </tr>
            </thead>
            <tbody>
              {API_ROUTES.map((r) => (
                <tr key={`${r.method} ${r.path}`} className="border-b border-slate-100 last:border-0 align-top">
                  <td className="px-4 py-3 font-mono text-[12px]">
                    {r.method} {r.path}
                  </td>
                  <td className="px-4 py-3">{r.summary}</td>
                  <td className="px-4 py-3">{r.open ? "facultative" : "exigée"}</td>
                  <td className="px-4 py-3 font-mono text-[12px]">{r.scope ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-14" id="erreurs">
        <SectionTitle eyebrow="5" title="Refus" description="Le champ code dit pourquoi, pas seulement quoi. Chaque refus est journalisé." />
        <div className="overflow-x-auto rounded-3xl border border-line bg-surface">
          <table className="w-full min-w-[36rem] border-collapse text-left text-[14px] text-ink-2">
            <caption className="sr-only">Codes de refus de l&apos;API</caption>
            <thead>
              <tr className="border-b border-line text-[12px] text-muted">
                <th scope="col" className="px-4 py-3 font-semibold">Statut</th>
                <th scope="col" className="px-4 py-3 font-semibold">code</th>
                <th scope="col" className="px-4 py-3 font-semibold">Message</th>
              </tr>
            </thead>
            <tbody>
              {(Object.keys(STATUS) as RefusalReason[]).map((code) => (
                <tr key={code} className="border-b border-slate-100 last:border-0 align-top">
                  <td className="px-4 py-3">{STATUS[code]}</td>
                  <td className="px-4 py-3 font-mono text-[12px]">{code}</td>
                  <td className="px-4 py-3 text-muted">{REFUSAL_MESSAGES[code]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-14" id="aller-plus-loin">
        <SectionTitle eyebrow="6" title="Aller plus loin" />
        <ul className="max-w-3xl list-disc space-y-1.5 pl-5 text-[15px] leading-relaxed text-ink-2">
          <li>
            <Link href="/integrations/github" className="text-flame underline underline-offset-4">
              Action GitHub
            </Link>{" "}
            : bloquer un déploiement sur un écart critique.
          </li>
          <li>
            <Link href="/integrations#mcp" className="text-flame underline underline-offset-4">
              Serveur MCP
            </Link>{" "}
            : l&apos;audit appelable par un agent (variable <code>KONSENT_API_KEY</code>).
          </li>
          <li>
            <Link href="/integrations" className="text-flame underline underline-offset-4">
              Toutes les intégrations
            </Link>{" "}
            : badge, flux RSS, extensions.
          </li>
        </ul>
      </section>

      <div className="mt-14">
        <Disclaimer variant="short" />
      </div>
    </div>
  );
}
