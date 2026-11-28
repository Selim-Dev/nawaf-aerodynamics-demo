/**
 * Interface-only state: the opening screen, the chosen backdrop and which side
 * columns are open. Kept apart from src/store.ts, which holds what the learner
 * is looking at (aircraft, part, system).
 */
import { create } from 'zustand'
import { presentation } from '../presentation'

export type Backdrop = 'studio' | 'daylight'
/**
 * How an aircraft's title card behaves. 'gate': the first screen of a visit,
 * with the dedication, waiting for Start (which also starts the sound).
 * 'arrival': opened from the fleet page, so it passes by itself once the model is in.
 */
export type IntroMode = 'gate' | 'arrival'

interface UiState {
  /** 'intro' while the aircraft's title card is up, then 'explore'. */
  phase: 'intro' | 'explore'
  introMode: IntroMode
  /**
   * True while a screen with a Start / Enter button is showing. The sound then
   * waits for that button instead of starting on any click.
   */
  awaitingStart: boolean
  backdrop: Backdrop
  /** Desktop only: the parts column and the details column can be folded away to enlarge the 3D view. */
  sideOpen: boolean
  panelOpen: boolean
  /** Text typed in the sidebar's search box. */
  query: string
  enter: () => void
  /** Puts up the title card for the aircraft being opened. */
  beginAircraft: (mode: IntroMode) => void
  setAwaitingStart: (v: boolean) => void
  setBackdrop: (b: Backdrop) => void
  toggleSide: () => void
  togglePanel: () => void
  setQuery: (q: string) => void
}

const KEY = 'aircraft-explorer.backdrop'

function initialBackdrop(): Backdrop {
  const q = new URLSearchParams(window.location.search).get('backdrop')
  if (q === 'studio' || q === 'daylight') return q
  try {
    const saved = window.localStorage.getItem(KEY)
    if (saved === 'studio' || saved === 'daylight') return saved
  } catch {
    // localStorage can throw inside third-party iframes; the default is fine.
  }
  return 'studio'
}

export const useUi = create<UiState>((set) => ({
  phase: presentation.showIntro ? 'intro' : 'explore',
  introMode: 'gate',
  awaitingStart: presentation.showIntro,
  backdrop: initialBackdrop(),
  sideOpen: true,
  panelOpen: true,
  query: '',
  enter: () => set({ phase: 'explore', awaitingStart: false }),
  beginAircraft: (introMode) =>
    set(() => ({
      introMode,
      phase: presentation.showIntro ? 'intro' : 'explore',
      awaitingStart: introMode === 'gate' && presentation.showIntro,
    })),
  setAwaitingStart: (awaitingStart) => set({ awaitingStart }),
  setBackdrop: (backdrop) => {
    try {
      window.localStorage.setItem(KEY, backdrop)
    } catch {
      /* see initialBackdrop */
    }
    set({ backdrop })
  },
  toggleSide: () => set((s) => ({ sideOpen: !s.sideOpen })),
  togglePanel: () => set((s) => ({ panelOpen: !s.panelOpen })),
  setQuery: (query) => set({ query }),
}))
