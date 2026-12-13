import { lazy, Suspense, use, useEffect, useLayoutEffect, useRef, type CSSProperties } from 'react'
import { useProgress } from '@react-three/drei'
import { useSound } from './audio/sound'
import { internalSystems, type AircraftData } from './data/aircraft'
import { useT } from './i18n/useT'
import { useStore } from './store'
import { useModelWait } from './scene/modelLoad'
import { Viewer } from './scene/Viewer'
import { SystemTools, toggleFullscreen, Toolbar, ViewDock } from './ui/Toolbar'
import { Sidebar } from './ui/Sidebar'
import { Panel } from './ui/Panel'
import { Tooltip } from './ui/Tooltip'
import { HotspotLayer } from './ui/HotspotLayer'
import { Nameplate } from './ui/Nameplate'
import { ControlsHint, EmbedGate, LoadingOverlay, PanelHandles, StageNotes } from './ui/Overlays'
import { shortcutKey } from './ui/keys'
import { stepPart } from './ui/partOrder'
import { useUi } from './ui/uiStore'

const AuthoringPanel = import.meta.env.DEV ? lazy(() => import('./authoring/AuthoringPanel')) : null

/** Expose readiness once the full model is drawn and its loading work has finished. */
function ExplorerReady({ model }: { model: string | null }) {
  const modelIn = useStore((s) => s.sceneVersion > 0)
  const active = useProgress((state) => state.active)
  const drawing = useModelWait(model).waiting
  useEffect(() => {
    document.documentElement.dataset.ready = modelIn && !active && !drawing ? '1' : '0'
    return () => { document.documentElement.dataset.ready = '0' }
  }, [modelIn, active, drawing])
  return null
}

/**
 * One aircraft's explorer: toolbar, parts list, 3D view and details panel.
 * Mounted per aircraft (Root keys it by id); its data arrives as a separate
 * chunk, so this component suspends until it is in. The title card is drawn
 * by Root, above it, so it can show while the data is still loading.
 */
export default function App({ source }: { source: Promise<AircraftData> }) {
  const data = use(source)
  const lang = useStore((s) => s.lang)
  const level = useStore((s) => s.level)
  const activeSystem = useStore((s) => s.activeSystem)
  const setActiveSystem = useStore((s) => s.setActiveSystem)
  const authorMode = useStore((s) => s.authorMode)
  const phase = useUi((s) => s.phase)
  const backdrop = useUi((s) => s.backdrop)
  const sideOpen = useUi((s) => s.sideOpen)
  const panelOpen = useUi((s) => s.panelOpen)
  const t = useT()
  const drawer = useUi((s) => s.drawer)
  const stageOnly = useUi((s) => s.stageOnly)
  const restored = useStore((s) => s.restored)
  const app = useRef<HTMLDivElement>(null)
  const gesture = useRef({ pointers: new Set<number>(), x: 0, y: 0, dragged: false })

  useLayoutEffect(() => {
    if (!restored || !app.current) return
    app.current.querySelector('.panel')?.scrollTo({ top: restored.panel.outer, behavior: 'instant' })
    app.current.querySelector('.panel-inner')?.scrollTo({ top: restored.panel.inner, behavior: 'instant' })
    app.current.querySelector('.side-scroll')?.scrollTo({ top: restored.list, behavior: 'instant' })
  }, [restored])

  useEffect(() => {
    document.title = `${data.aircraft.name[lang]} · ${t('appTitle')}`
  }, [lang, data, t])

  // Cabin is the entry view even for aircraft with a dedicated landing-gear layer.
  useEffect(() => {
    if (level === 'systems' && !data.systemsById.get(activeSystem ?? '')?.components.length) {
      const systems = internalSystems(data)
      setActiveSystem((systems.find((s) => s.id === 'cabin') ?? systems[0])?.id ?? null, false)
    }
  }, [level, activeSystem, data, setActiveSystem])

  // Keyboard: / searches, Esc closes, arrows step through the parts, R resets the view, H dots, M sound, F full screen, ? help.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open], details[open].tools-menu, .switcher-pop, .sound-pop, .layer-toggle[aria-expanded=true]')) return
      if ((e.target as HTMLElement).closest('input, select, textarea, [contenteditable]')) return
      const s = useStore.getState()
      // The authoring tools have their own keys (G, R, S, Enter, Esc).
      if (s.authorMode !== 'off' || useUi.getState().phase !== 'explore') return
      const key = shortcutKey(e)
      if (key === 'Escape') {
        // Going back can reopen a picture. Without this, the browser's own Escape would close it at once.
        e.preventDefault()
        if (drawer) useUi.setState({ drawer: false })
        else if (useUi.getState().stageOnly) useUi.setState({ stageOnly: false })
        else if (s.history.length) s.back()
        else if (s.selected) s.select(null)
      } else if ((key === 'ArrowRight' || key === 'ArrowLeft') && s.selected) {
        // "Next" follows the reading direction: right in English, left in Arabic.
        stepPart(data, (key === 'ArrowRight') === (s.lang === 'en') ? 1 : -1)
        e.preventDefault()
      } else if (key === 'r') s.resetView()
      else if (key === 'h') s.toggleHotspots()
      else if (key === 'm') useSound.getState().toggle()
      else if (key === 'f') toggleFullscreen()
      else if (key === '?') useUi.setState({ help: true })
      else if (key === '/') {
        // Bring the list into view first: it may be folded away (desktop) or a closed drawer (phone, tablet).
        useUi.setState({ sideOpen: true, stageOnly: false, drawer: window.matchMedia('(max-width: 1024px)').matches })
        const box = app.current?.querySelector<HTMLInputElement>('.search input')
        const enter = () => { box?.focus(); box?.select() }
        enter()
        if (document.activeElement !== box) requestAnimationFrame(enter)
        e.preventDefault()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [data, drawer])

  const intro = phase === 'intro'
  const authoring = authorMode !== 'off'
  const system = level === 'systems' ? data.systemsById.get(activeSystem ?? '') : undefined
  const model = data.aircraft.model === 'placeholder' ? null : import.meta.env.BASE_URL + data.aircraft.model
  return (
    // While the title card is up, nothing behind it can be clicked or reached with Tab.
    <div
      ref={app}
      className="app"
      inert={intro}
      data-level={level}
      data-drawer={drawer}
      data-phase={phase}
      data-side={sideOpen}
      data-panel={panelOpen}
      data-stage-only={stageOnly}
      data-backdrop={level === 'systems' ? 'xray' : backdrop}
      style={{ '--sys': system?.color ?? '#4c9bff' } as CSSProperties}
    >
      <ExplorerReady model={model} />
      <a className="skip-link" href="#stage" onClick={(e) => { e.preventDefault(); app.current?.querySelector<HTMLElement>('.dock button:not(:disabled), .dock select')?.focus() }}>{t('skipList')}</a>
      <a className="skip-link" href="#details" onClick={(e) => { e.preventDefault(); app.current?.querySelector<HTMLElement>('.panel button, .panel a')?.focus() }}>{t('skipDetails')}</a>
      <Toolbar data={data} onMenu={() => useUi.setState({ drawer: !drawer })} />
      <aside className="sidebar" aria-label={t('parts')}>
        <Sidebar data={data} onPick={() => useUi.setState({ drawer: false })} />
      </aside>
      <button className="scrim" aria-hidden="true" tabIndex={-1} onClick={() => useUi.setState({ drawer: false })} />
      <main className="stage"
        onPointerDownCapture={(e) => {
          const g = gesture.current
          if (!g.pointers.size || e.isPrimary) {
            g.pointers.clear()
            g.x = e.clientX; g.y = e.clientY; g.dragged = false
          }
          g.pointers.add(e.pointerId)
          if (g.pointers.size > 1) g.dragged = true
        }}
        onPointerMoveCapture={(e) => {
          const g = gesture.current
          if (g.pointers.has(e.pointerId) && Math.hypot(e.clientX - g.x, e.clientY - g.y) > 6) g.dragged = true
        }}
        onPointerUpCapture={(e) => gesture.current.pointers.delete(e.pointerId)}
        onPointerCancelCapture={(e) => { gesture.current.pointers.delete(e.pointerId); gesture.current.dragged = true }}
        onClickCapture={(e) => {
          if (e.detail && gesture.current.dragged) { e.preventDefault(); e.stopPropagation() }
        }}
      >
        <div className="scene-input">
          <Viewer data={data} />
          <HotspotLayer data={data} />
        </div>
        <Nameplate data={data} />
        {/* The authoring panel sits in the top corner, so its tools move down to the dock. */}
        {!authoring && <SystemTools data={data} />}
        <ViewDock data={data} withSystemTools={authoring} />
        <ControlsHint />
        <StageNotes data={data} />
        <PanelHandles />
        {!intro && <LoadingOverlay model={model} />}
        <EmbedGate />
        {AuthoringPanel && authoring && (
          <Suspense fallback={null}>
            <AuthoringPanel data={data} />
          </Suspense>
        )}
      </main>
      <Panel data={data} />
      <Tooltip data={data} />
    </div>
  )
}
