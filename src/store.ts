import { create } from 'zustand'
import type { Lang } from './i18n/strings'
import type { Mapping, V3 } from './data/schema'
import { fleet, peekAircraftData } from './data/aircraft'
import { initialRoute } from './router'
import { resetRegistry, sceneRegistry, type CameraPose } from './scene/registry'
import { useUi } from './ui/uiStore'

export type Level = 'exterior' | 'systems'
export type Cutaway = 'none' | 'top' | 'side'
export type Station = 'exterior' | 'cockpit' | 'cabin'
type ReadingState = Pick<ReturnType<typeof useUi.getState>, 'query' | 'drawer' | 'expanded' | 'panelOpen' | 'sideOpen' | 'stageOnly' | 'dataSheetOpen' | 'mediaSource' | 'figure' | 'lessons' | 'rainExercises'>
interface InspectionView {
  level: Level
  activeSystem: string | null
  selected: string | null
  cutaway: Cutaway
  isolate: boolean | null
  pose: CameraPose | null
  station?: Station
  seatPoint?: V3
  reading: ReadingState
  panelScroll: { outer: number; inner: number }
  listScroll: number
}

export interface Hover {
  partId: string | null
  /** Shown instead of the part name when the hovered thing has no part record (e.g. an unnamed pipe). */
  label?: string
}

interface State {
  aircraftId: string
  lang: Lang
  level: Level
  activeSystem: string | null
  hovered: Hover | null
  selected: string | null
  cutaway: Cutaway
  showHotspots: boolean
  /** Faint frames and stringers in the Systems view. */
  showStructure: boolean
  /** null follows the authored installation view; otherwise the pilot chose the setting. */
  isolate: boolean | null
  flow: boolean
  /** Helicopter rotors turning (aircraft with spin animations only). */
  rotors: boolean
  debugColors: boolean
  /** Paint each object of the source model its own colour (?debug=meshes), to work out the mapping. */
  debugMeshes: boolean
  /** Bumped to ask the camera to frame a part, or to reset when partId is null. */
  focus: { partId: string | null; nonce: number; pose?: CameraPose; station?: Station; seatPoint?: V3; detail?: true }
  history: InspectionView[]
  restored: { panel: InspectionView['panelScroll']; list: number; nonce: number } | null
  back: () => void
  locate: (partId: string, system: string | null, fromReference?: boolean, seatPoint?: V3, destinationSource?: string) => void
  station: (station: Station) => void
  /** Authoring-only override of mapping.json, so volume edits re-classify live. */
  mappingOverride: Mapping | null
  authorMode: 'off' | 'inspect' | 'volumes' | 'route'
  /** The camera is inside the fuselage in the Cabin system: the skin becomes a solid wall with bright windows. */
  inside: boolean
  /** Bumped whenever the scene registry (meshes, bounds, anchors) changes. */
  sceneVersion: number

  /**
   * Shows another aircraft: resets everything that belongs to the previous one
   * (view, selection, camera focus, scene registry). Options from the URL
   * (?level, ?system) apply to the first aircraft opened only.
   */
  openAircraft: (id: string) => void
  setLang: (lang: Lang) => void
  setLevel: (level: Level) => void
  setActiveSystem: (id: string | null, remember?: boolean) => void
  setHovered: (hover: Hover | null) => void
  select: (partId: string | null, opts?: { focus?: boolean; seatPoint?: V3 }) => void
  zoomToSelected: () => void
  setCutaway: (c: Cutaway) => void
  toggleHotspots: () => void
  toggleStructure: () => void
  toggleFlow: () => void
  toggleRotors: () => void
  resetView: () => void
  setMappingOverride: (m: Mapping | null) => void
  setAuthorMode: (m: State['authorMode']) => void
  bumpScene: () => void
}

const params = new URLSearchParams(window.location.search)

function initialLang(): Lang {
  const q = params.get('lang')
  if (q === 'ar' || q === 'en') return q
  try {
    const saved = window.localStorage.getItem('aircraft-explorer.lang')
    if (saved === 'ar' || saved === 'en') return saved
  } catch {
    // localStorage can throw inside third-party iframes; the default is fine.
  }
  return navigator.language?.toLowerCase().startsWith('ar') ? 'ar' : 'en'
}

const isTouch = window.matchMedia?.('(hover: none)').matches ?? false

// URL view options belong to an aircraft opened straight from a link.
const linkedAircraft = initialRoute.name === 'aircraft'

function historyWithCurrent(s: State) {
  const { query, drawer, expanded, panelOpen, sideOpen, stageOnly, dataSheetOpen, mediaSource, figure, lessons, rainExercises } = useUi.getState()
  const { level, selected, cutaway, activeSystem, isolate } = s
  const scroll = (selector: string) => document.querySelector(selector)?.scrollTop ?? 0
  const view: InspectionView = {
    level, selected, cutaway, activeSystem, isolate, pose: sceneRegistry.readPose?.() ?? null,
    station: s.focus.partId === selected ? s.focus.station : undefined,
    seatPoint: s.focus.partId === selected ? s.focus.seatPoint : undefined,
    reading: { query, drawer, expanded, panelOpen, sideOpen, stageOnly, dataSheetOpen, mediaSource, figure, lessons, rainExercises },
    panelScroll: { outer: scroll('.panel'), inner: scroll('.panel-inner') }, listScroll: scroll('.side-scroll'),
  }
  return [...s.history.slice(-31), view]
}

// A direct pick can change the channel under study. Keep prior snapshots
// immutable so Back can recover the previous comparison.
function lessonsFor(s: State, id: string): ReadingState['lessons'] {
  const previous = useUi.getState().lessons
  if (id === s.selected) return previous
  const part = peekAircraftData(s.aircraftId)?.partsById.get(id)
  if (part?.wingHeatLesson) return { ...previous, wingHeat: part.wingHeatLesson }
  const supply = part?.supplyLesson
  if (supply && supply !== 'batteries') return { ...previous, supply }
  if (supply === 'batteries' && id !== 'elec-dc-cables')
    return { ...previous, apu: id.startsWith('elec-apu-') }
  const task = part?.serviceLesson
  if (task) {
    const source = id.startsWith('elec-ext-b-') || id === 'deck-ext-power-b' ? 'b' :
      id.startsWith('elec-ext-a-') || id === 'deck-ext-power-a' ? 'a' : previous.service?.source ?? 'a'
    return { ...previous, service: { task, source, answer: previous.service?.task === task ? previous.service.answer : null } }
  }
  return previous
}

export const useStore = create<State>((set, get) => ({
  aircraftId: initialRoute.name === 'aircraft' ? initialRoute.id : (fleet[0]?.id ?? 'a320'),
  lang: initialLang(),
  level: linkedAircraft && params.get('level') === 'systems' ? 'systems' : 'exterior',
  activeSystem: linkedAircraft ? params.get('system') : null,
  hovered: null,
  selected: null,
  cutaway: 'none',
  showHotspots: isTouch,
  showStructure: true,
  isolate: null,
  flow: true,
  rotors: false,
  debugColors: params.get('debug') === 'parts',
  debugMeshes: params.get('debug') === 'meshes',
  focus: { partId: null, nonce: 0 },
  history: [],
  restored: null,
  mappingOverride: null,
  authorMode: import.meta.env.DEV && params.has('author') ? 'inspect' : 'off',
  inside: false,
  sceneVersion: 0,

  openAircraft: (aircraftId) => {
    resetRegistry()
    set({
      aircraftId,
      level: 'exterior',
      activeSystem: null,
      hovered: null,
      selected: null,
      cutaway: 'none',
      rotors: false,
      focus: { partId: null, nonce: 0 },
      history: [], restored: null, isolate: null,
      mappingOverride: null,
      sceneVersion: 0,
    })
  },
  setLang: (lang) => {
    try {
      window.localStorage.setItem('aircraft-explorer.lang', lang)
    } catch {
      /* see initialLang */
    }
    set({ lang })
  },
  setLevel: (level) =>
    set((s) => (s.level === level ? s : { history: historyWithCurrent(s), level, selected: null, hovered: null, cutaway: 'none' })),
  setActiveSystem: (activeSystem, remember = true) => set((s) => ({
    activeSystem, selected: null, hovered: null, history: remember ? historyWithCurrent(s) : s.history,
  })),
  setHovered: (hovered) => {
    const cur = get().hovered
    if (cur?.partId === hovered?.partId && cur?.label === hovered?.label) return
    set({ hovered })
  },
  select: (selected, opts) =>
    set((s) => {
      const history = selected !== s.selected || opts?.focus ? historyWithCurrent(s) : s.history
      if (selected) useUi.setState({ lessons: lessonsFor(s, selected), panelOpen: true, stageOnly: false, dataSheetOpen: false, mediaSource: null, figure: null, ...(selected !== s.selected && { query: '' }) })
      const seatPoint = opts?.seatPoint ?? (s.selected === selected && s.focus.partId === selected ? s.focus.seatPoint : undefined)
      return { selected, history, isolate: selected === s.selected ? s.isolate : null, focus: opts?.focus && selected ? { partId: selected, nonce: s.focus.nonce + 1, seatPoint } : s.focus }
    }),
  zoomToSelected: () => set((s) => {
    if (!s.selected) return s
    return { history: historyWithCurrent(s), focus: {
      partId: s.selected, nonce: s.focus.nonce + 1, detail: true,
      seatPoint: s.selected === s.focus.partId ? s.focus.seatPoint : undefined,
    } }
  }),
  locate: (partId, system, fromReference, seatPoint, destinationSource) => set((s) => {
    const history = historyWithCurrent(s)
    const reading = useUi.getState()
    const mediaSource = destinationSource ?? (fromReference && s.selected === partId ? reading.figure?.src ?? reading.mediaSource : null)
    useUi.setState({ lessons: lessonsFor(s, partId), drawer: false, panelOpen: true, stageOnly: false, dataSheetOpen: false, mediaSource, figure: null, ...(fromReference && { expanded: false, query: '' }) })
    const cutaway = system && system === s.activeSystem ? s.cutaway : 'none'
    return { history, selected: partId, isolate: null, level: system ? 'systems' : 'exterior', activeSystem: system,
      hovered: null, cutaway: seatPoint && cutaway === 'none' ? 'top' : cutaway,
      focus: { partId, nonce: s.focus.nonce + 1, seatPoint } }
  }),
  station: (station) => set((s) => {
    const history = historyWithCurrent(s)
    const parts = peekAircraftData(s.aircraftId)?.partsById
    const partId = station === 'cockpit' ? (parts?.has('int-instrument-panel') ? 'int-instrument-panel' : 'int-flight-deck-panels') :
      station === 'cabin' ? 'int-cabin-floor' : null
    useUi.setState({ drawer: false, query: '', mediaSource: null, figure: null, expanded: false, dataSheetOpen: false })
    return { history, isolate: null, level: partId ? 'systems' : 'exterior', activeSystem: partId ? 'cabin' : null,
      cutaway: 'none', selected: partId, hovered: null, focus: { partId, station, nonce: s.focus.nonce + 1 } }
  }),
  back: () => set((s) => {
    const view = s.history.at(-1)
    if (!view) return s
    useUi.setState(view.reading)
    return { selected: view.selected, level: view.level, activeSystem: view.activeSystem, cutaway: view.cutaway, isolate: view.isolate,
      hovered: null, history: s.history.slice(0, -1),
      restored: { panel: view.panelScroll, list: view.listScroll, nonce: s.focus.nonce + 1 },
      focus: { partId: view.selected, pose: view.pose ?? undefined, station: view.station, seatPoint: view.seatPoint, nonce: s.focus.nonce + 1 } }
  }),
  setCutaway: (cutaway) => set({ cutaway }),
  toggleHotspots: () => set((s) => ({ showHotspots: !s.showHotspots })),
  toggleStructure: () => set((s) => ({ showStructure: !s.showStructure })),
  toggleFlow: () => set((s) => ({ flow: !s.flow })),
  toggleRotors: () => set((s) => ({ rotors: !s.rotors })),
  resetView: () => {
    if (get().authorMode === 'off') get().station('exterior')
    else set((s) => ({ focus: { partId: null, nonce: s.focus.nonce + 1 } }))
  },
  setMappingOverride: (mappingOverride) => set({ mappingOverride }),
  setAuthorMode: (authorMode) => set({ authorMode }),
  bumpScene: () => set((s) => ({ sceneVersion: s.sceneVersion + 1 })),
}))

export const deviceIsTouch = isTouch

// Dev-only handle for the screenshot tool's eval steps.
if (import.meta.env.DEV) Object.assign(window, { __store: useStore })
