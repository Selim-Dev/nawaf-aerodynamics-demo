/**
 * A tiny hash router: "#/" is the fleet (landing page), "#/<aircraft id>" an
 * aircraft's explorer. Hash routes need no server rewrites, so the build keeps
 * working from any folder of any static host and inside an iframe, as the
 * README promises (vite base './').
 *
 * URL options stay in the query string: index.html?lang=ar#/b787.
 * The old ?aircraft=b787 form still works: it is turned into #/b787 on load.
 *
 * Hooks registered with beforeRoute() run before React hears about a change,
 * so the stores can be reset for the next aircraft first.
 */
import { useSyncExternalStore } from 'react'
import { findAircraft } from './data/aircraft'

export type Route = { name: 'fleet' } | { name: 'aircraft'; id: string }

function parse(hash: string): Route {
  const id = hash.replace(/^#\/?/, '').split(/[/?&]/)[0].toLowerCase()
  return findAircraft(id) ? { name: 'aircraft', id } : { name: 'fleet' }
}

// Legacy links: ?aircraft=<id> without a hash opens that aircraft.
{
  const url = new URL(window.location.href)
  const legacy = url.searchParams.get('aircraft')
  if (legacy && !url.hash) {
    url.searchParams.delete('aircraft')
    url.hash = `#/${legacy}`
    window.history.replaceState(null, '', url)
  }
}

let current = parse(window.location.hash)
const listeners = new Set<() => void>()
const hooks: ((next: Route, prev: Route) => void)[] = []

window.addEventListener('hashchange', () => {
  const next = parse(window.location.hash)
  if (next.name === current.name && (next.name === 'fleet' || (current.name === 'aircraft' && next.id === current.id))) return
  const prev = current
  current = next
  for (const h of hooks) h(next, prev)
  for (const l of listeners) l()
})

export const initialRoute: Route = current

export function currentRoute() {
  return current
}

/** Runs before React re-renders for a new route. */
export function beforeRoute(hook: (next: Route, prev: Route) => void) {
  hooks.push(hook)
}

export function useRoute(): Route {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => current,
  )
}

export function hrefFor(route: Route) {
  return route.name === 'fleet' ? '#/' : `#/${route.id}`
}

export function navigate(route: Route) {
  const href = hrefFor(route)
  if (window.location.hash !== href) window.location.hash = href
}
