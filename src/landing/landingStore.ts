/**
 * State of the fleet page: which aircraft stands in the showroom, whether the
 * whole fleet is lined up to scale, the welcome gate, the category filter and
 * the autoplay that turns the page into a kiosk when nobody is touching it.
 *
 * It lives for the whole visit, so coming back from an aircraft's explorer
 * returns to the same aircraft without the welcome screen.
 */
import { create } from 'zustand'
import { fleet } from '../data/aircraft'
import type { Category } from '../data/schema'
import { presentation } from '../presentation'
import { initialRoute } from '../router'
import { prefersReducedMotion } from '../motion'

export type Filter = 'all' | Category
export type StageMode = 'showroom' | 'compare'

interface LandingState {
  selected: string
  mode: StageMode
  /** False until the welcome gate's button is pressed (or when the gate is skipped). */
  welcomed: boolean
  filter: Filter
  autoplay: boolean
  /** The aircraft being opened: the page plays its exit, then navigates. */
  leaving: string | null
  /** Time of the last click, key or drag, so autoplay waits while someone is looking around. */
  touchedAt: number
  /** Hovered aircraft in the line-up. */
  hovered: string | null
  /** Bumped when a model's outline has been sampled, so the camera can re-frame on it. */
  outlineTick: number
  outlined: () => void
  select: (id: string) => void
  step: (dir: 1 | -1) => void
  setMode: (m: StageMode) => void
  welcome: () => void
  setFilter: (f: Filter) => void
  toggleAutoplay: () => void
  touch: () => void
  leave: (id: string | null) => void
  setHovered: (id: string | null) => void
}

/** Aircraft shown with the current filter, in fleet order. */
export function visibleFleet(filter: Filter) {
  return filter === 'all' ? fleet : fleet.filter((a) => a.category === filter)
}

export const useLanding = create<LandingState>((set, get) => ({
  // Opened straight on an aircraft (deep link): the fleet page, when visited, starts on that one.
  selected: initialRoute.name === 'aircraft' ? initialRoute.id : (fleet[0]?.id ?? 'a320'),
  // ?stage=compare opens on the fleet lined up to scale.
  mode: new URLSearchParams(window.location.search).get('stage') === 'compare' ? 'compare' : 'showroom',
  // The visit's opening screen is either the welcome gate or an aircraft's title card, never both.
  welcomed: !presentation.showIntro || initialRoute.name === 'aircraft',
  filter: 'all',
  autoplay: !prefersReducedMotion(),
  leaving: null,
  touchedAt: 0,
  hovered: null,
  outlineTick: 0,
  outlined: () => set((s) => ({ outlineTick: s.outlineTick + 1 })),
  select: (selected) => set({ selected, mode: 'showroom', touchedAt: performance.now() }),
  step: (dir) => {
    const list = visibleFleet(get().filter)
    if (!list.length) return
    const i = list.findIndex((a) => a.id === get().selected)
    const next = list[(i + dir + list.length) % list.length]
    set({ selected: next.id, mode: 'showroom' })
  },
  setMode: (mode) => set({ mode, touchedAt: performance.now(), hovered: null }),
  welcome: () => set({ welcomed: true, touchedAt: performance.now() }),
  setFilter: (filter) => {
    const list = visibleFleet(filter)
    const keep = list.some((a) => a.id === get().selected)
    set({ filter, selected: keep ? get().selected : (list[0]?.id ?? get().selected), touchedAt: performance.now() })
  },
  toggleAutoplay: () => set((s) => ({ autoplay: !s.autoplay, touchedAt: performance.now() })),
  touch: () => set({ touchedAt: performance.now() }),
  leave: (leaving) => set({ leaving }),
  setHovered: (hovered) => set({ hovered }),
}))

// Dev-only handle for the screenshot tool's eval steps.
if (import.meta.env.DEV) Object.assign(window, { __landing: useLanding })
