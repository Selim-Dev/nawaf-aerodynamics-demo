import { useSyncExternalStore } from 'react'

const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
let reduced = preference.matches
const listeners = new Set<() => void>()

preference.addEventListener('change', (event) => {
  reduced = event.matches
  for (const notify of listeners) notify()
})

export const prefersReducedMotion = () => reduced

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function useReducedMotion() {
  return useSyncExternalStore(subscribe, prefersReducedMotion)
}
