import { SectionTitle } from "@/components/primitives";
import type { CrawlReport } from "@/lib/engine/crawl";

/**
 * Pages internes explorées.
 *
 * Inventaire seulement : la section le dit dès son titre. Les services qui
 * n'apparaissent que sur une page interne sont signalés, parce que c'est
 * exactement ce qu'une analyse de la seule page d'accueil laisse passer.
 */
export function CrawlSection({ crawl }: { crawl: CrawlReport }) {
  const reachable = crawl.pages.filter((p) => p.reachable).length;
  const notConsentExempt = crawl.trackersOnlyOnInnerPages.filter((t) => !t.exemptEligible);

  return (
    <section id="pages-explorees" className="mt-20 scroll-mt-28">
      <SectionTitle
        eyebrow="Exploration"
        title="Pages internes explorées"
        description={crawl.note}
      />
      <p className="text-[15px] leading-relaxed text-ink-2">
        {reachable} page{reachable > 1 ? "s" : ""} interne{reachable > 1 ? "s" : ""} lue
        {reachable > 1 ? "s" : ""} sur {crawl.limit} autorisée{crawl.limit > 1 ? "s" : ""} par
        l&apos;offre · {crawl.discovered} candidate{crawl.discovered > 1 ? "s" : ""} trouvée
        {crawl.discovered > 1 ? "s" : ""} (liens de l&apos;accueil
        {crawl.sitemapFound ? " et sitemap" : ", pas de sitemap lisible"}) ·{" "}
        {crawl.robotsFound
          ? `robots.txt respecté${crawl.skippedByRobots > 0 ? `, ${crawl.skippedByRobots} page(s) écartée(s)` : ""}`
          : "pas de robots.txt"}
        {crawl.stoppedEarly ? " · exploration arrêtée par le budget de temps" : ""}.
      </p>

      {notConsentExempt.length > 0 ? (
        <p className="mt-4 rounded-lg border-l-2 border-warn bg-warn-bg px-4 py-3 text-[14px] leading-relaxed text-ink-2">
          Services vus seulement sur des pages internes, non exemptables de consentement :{" "}
          <strong>{notConsentExempt.map((t) => t.name).join(", ")}</strong>. À vérifier : sont-ils
          bloqués jusqu&apos;au choix du visiteur, et cités dans votre politique cookies ?
        </p>
      ) : null}

      {crawl.pages.length === 0 ? (
        <p className="mt-4 text-[15px] text-muted">
          Aucune page interne n&apos;a pu être explorée (lien interne absent, robots.txt restrictif ou
          site injoignable).
        </p>
      ) : (
        <div className="mt-5 overflow-x-auto rounded-3xl border border-line bg-surface">
          <table className="w-full min-w-[36rem] border-collapse text-left text-[14px] text-ink-2">
            <caption className="sr-only">Pages internes explorées et services référencés</caption>
            <thead>
              <tr className="border-b border-line text-[12px] text-muted">
                <th scope="col" className="px-4 py-3 font-semibold">Page</th>
                <th scope="col" className="px-4 py-3 font-semibold">Services référencés</th>
                <th scope="col" className="px-4 py-3 font-semibold">Absents de l&apos;accueil</th>
              </tr>
            </thead>
            <tbody>
              {crawl.pages.map((p) => (
                <tr key={p.url} className="border-b border-slate-100 last:border-0 align-top">
                  <td className="px-4 py-3">
                    <span className="break-all font-mono text-[12px]">{new URL(p.url).pathname}</span>
                    {!p.reachable ? (
                      <span className="block text-[12px] text-muted">
                        non lue{p.status ? ` (code ${p.status})` : ""}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3">
                    {p.reachable ? (p.trackers.length > 0 ? p.trackers.map((t) => t.name).join(", ") : "aucun") : "—"}
                  </td>
                  <td className="px-4 py-3">
                    {p.newTrackers.length > 0
                      ? p.trackers.filter((t) => p.newTrackers.includes(t.slug)).map((t) => t.name).join(", ")
                      : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
