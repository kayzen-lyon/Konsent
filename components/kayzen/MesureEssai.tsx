'use client'

// Mesure Sillage d'une analyse affichée (événement « essai ») et du retour de paiement (« achat »).
import { useEffect } from 'react'
import { evenement, mesurerRetourAchat } from '@/lib/kayzen'

export function MesureEssai({ site, action = 'audit' }: { site: string; action?: string }) {
  useEffect(() => {
    evenement('essai', { site, action })
    mesurerRetourAchat()
  }, [site, action])
  return null
}
