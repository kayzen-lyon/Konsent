import type { CSSProperties } from 'react'

/** Délai de chorégraphie d'un enfant `.rv-clip` / `.rv-pop`, en secondes (lu par app/globals.css). */
export const delayVar = (seconds: number): CSSProperties => ({ '--d': `${seconds}s` }) as CSSProperties
