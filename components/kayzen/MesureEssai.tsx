'use client'

// Mesure Sillage d'une analyse affichée (événement « essai »). L'achat est mesuré par kayzen-compte.js.
import { useEffect } from 'react'
import { evenement } from '@/lib/kayzen'

export function MesureEssai({ site, action = 'audit' }: { site: string; action?: string }) {
  useEffect(() => {
    evenement('essai', { site, action })
  }, [site, action])
  return null
}
