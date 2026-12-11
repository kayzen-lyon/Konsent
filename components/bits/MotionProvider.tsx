"use client";

import { useEffect, useState } from "react";
import { LazyMotion, MotionConfig, domAnimation } from "motion/react";

/**
 * Socle des animations React Bits.
 *
 * `LazyMotion` ne charge que le sous-ensemble `domAnimation` de la
 * bibliothèque `motion` (une quinzaine de kilo-octets compressés) ; les
 * composants utilisent `m.*` plutôt que `motion.*`, ce qui interdit de
 * charger le paquet complet par inadvertance.
 *
 * `reducedMotion="user"` : dès que le système demande un mouvement réduit,
 * chaque animation est remplacée par un changement d'état instantané. Le
 * critère RGAA 13.8 est ainsi respecté au même endroit que la règle CSS
 * `prefers-reduced-motion` de globals.css. Le réglage du pied de page
 * (`html[data-motion="reduce"]`) est suivi aussi : il force « always ».
 *
 * Tout est exécuté et servi depuis ce domaine : aucune requête tierce.
 */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  const [siteReduce, setSiteReduce] = useState(false);

  useEffect(() => {
    const html = document.documentElement;
    const sync = () => setSiteReduce(html.dataset.motion === "reduce");
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(html, { attributes: true, attributeFilter: ["data-motion"] });
    return () => observer.disconnect();
  }, []);

  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion={siteReduce ? "always" : "user"}>{children}</MotionConfig>
    </LazyMotion>
  );
}
