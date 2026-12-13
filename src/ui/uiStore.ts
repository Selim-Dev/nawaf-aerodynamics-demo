/**
 * Interface-only state: the opening screen, the chosen backdrop and which side
 * columns are open. Kept apart from src/store.ts, which holds what the learner
 * is looking at (aircraft, part, system).
 */
import { create } from 'zustand'
import type { RefuelExercise } from './refuel'
import { presentation } from '../presentation'

export type Backdrop = 'studio' | 'daylight'
/**
 * How an aircraft's title card behaves. 'gate': the first screen of a visit,
 * with the dedication, waiting for Start (which also starts the sound).
 * 'arrival': opened from the fleet page, so it passes by itself once the model is in.
 */
export type IntroMode = 'gate' | 'arrival'

export interface RainExercise {
  side: 'left' | 'right'
  condition: 'enabled' | 'inhibited' | 'deactivated'
  presses: number
  wipers: Record<RainExercise['side'], 'OFF' | 'SLOW' | 'FAST'>
}

interface LessonSettings {
  refuel: RefuelExercise
  a330Service: { request: number; trim: number; warning: number }
  demandPump: 'standby' | 'called' | 'both' | 'low'
  floorHeat: 'cold' | 'warm' | 'ok' | 'fault'
  externalBus: { primary: boolean; secondary: boolean }
  greenPump: 'normal' | 'low' | 'off'
  bogie: 'loaded' | 'unloaded' | 'stowing'
  steeringInput: 'pedals' | 'left' | 'right' | 'return'
  cargoPair: 'both' | 'single' | 'failed'
  cargoZone: 'smoke' | 'inop'
  cabinBrightness: number
  galleyHeat: { pack: boolean; power: boolean; loading: boolean; setting: 'OFF' | 'LOW' | 'HIGH' }
  cabinWalk: { key: string; value: string } | null
  scanWalk: LessonSettings['cabinWalk']
  landing: Record<'left' | 'right', 'ON' | 'OFF' | 'RETRACT'>
  trim: { hotAir: boolean; zoneId: 'flight-deck' | 'forward' | 'aft'; warmer: boolean }
  nav: { mode: string; compressed: boolean; flapsAtLeast15: boolean }
  strobe: LessonSettings['nav']
  beacon: boolean
  scan: boolean
  flap: boolean
  slat: boolean
  idg: 'cold' | 'regulating'
  pack: 'cool' | 'heat'
  icing: 'clear' | 'engine' | 'wing' | 'leak' | 'delay' | 'ended'
  service: {
    task: 'start' | 'cabin' | 'power'
    answer: 'start' | 'cabin' | 'power' | null
    source: 'a' | 'b'
  }
  supply: 'left' | 'centre' | 'right'
  secondary: boolean
  apu: boolean
  wingHeat: number
  a330: { question: number; answer: number | null }
  b777: LessonSettings['a330']
  nose: { landing: boolean; taxi: boolean; locked: boolean }
  wipers: Record<'left' | 'right', 'OFF' | 'INT' | 'LOW' | 'HIGH'>
  battery: 'connected' | 'isolated'
  steering: 'pedals' | 'threshold' | 'left' | 'right' | 'locked'
  truck: { question: number; answer: number | null }
  rectifier: 'normal' | 'one' | 'two'
  hydraulic: 'reading' | 'pump' | 'system'
  column: 'neutral' | 'push' | 'pull' | 'left' | 'right'
  pedals: 'neutral' | 'left' | 'right'
}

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
  drawer: boolean
  expanded: boolean
  dataSheetOpen: boolean
  stageOnly: boolean
  /** The page of shortcuts and gestures. */
  help: boolean
  mediaSource: string | null
  rainExercises: Partial<Record<string, RainExercise>>
  lessons: Partial<LessonSettings>
  figure: { src: string; zoom: number; left: number; top: number; center?: { x: number; y: number }; inspectedCallout?: number; returnToHeader?: boolean; legendTop?: number; returnCallout?: { index: number; origin: 'pin' | 'legend' }; hideLabels?: boolean } | null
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
  drawer: false,
  expanded: false,
  dataSheetOpen: false,
  stageOnly: false,
  help: false,
  mediaSource: null,
  rainExercises: {},
  lessons: {},
  figure: null,
  enter: () => set({ phase: 'explore', awaitingStart: false }),
  beginAircraft: (introMode) =>
    set(() => ({
      introMode,
      query: '', drawer: false, expanded: false, dataSheetOpen: false, stageOnly: false, mediaSource: null, figure: null,
      rainExercises: {},
      lessons: {},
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

/** A lesson is shared by its switch and its fixtures. Back restores the earlier snapshot. */
export function useLessonState<K extends keyof LessonSettings>(key: K, initial: LessonSettings[K]) {
  const setting = useUi((s) => s.lessons[key]) ?? initial
  const update = (value: LessonSettings[K]) => useUi.setState((s) => ({
    lessons: { ...s.lessons, [key]: value },
  }))
  return [setting, update] as const
}
