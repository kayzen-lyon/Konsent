"use client"

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'

interface InViewGroupProps {
  className?: string
  rootMargin?: string
  children: ReactNode
}

/**
 * Déclencheur de révélation au défilement, comme celui de www : pose `data-inview="false"`
 * puis `"true"` sur son élément ; ses descendants `.rv-clip` et `.rv-pop` attendent puis
 * s'animent, une seule fois. Avant le montage, aucun attribut (le HTML serveur est entièrement
 * visible) ; avec « réduire les animations » ou sans IntersectionObserver, rien n'est masqué.
 */
export function InViewGroup({ className, rootMargin = '0px 0px -6% 0px', children }: InViewGroupProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [inView, setInView] = useState<boolean | null>(null)

  useLayoutEffect(() => {
    const node = ref.current
    if (!node || typeof IntersectionObserver === 'undefined') return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    if (node.getBoundingClientRect().top < window.innerHeight) return
    setInView(false)
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true)
          observer.disconnect()
        }
      },
      { rootMargin },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [rootMargin])

  return (
    <div ref={ref} className={className} data-inview={inView === null ? undefined : inView ? 'true' : 'false'}>
      {children}
    </div>
  )
}
