"use client";

import { useEffect } from "react";

/**
 * Le rapport remplace l'écran d'attente sans rechargement : sans ce relais,
 * un lecteur d'écran n'apprend pas qu'il est arrivé. Le focus est posé sur
 * le titre du rapport à son affichage.
 */
export function FocusReportHeading({ id }: { id: string }) {
  useEffect(() => {
    document.getElementById(id)?.focus();
  }, [id]);
  return null;
}
