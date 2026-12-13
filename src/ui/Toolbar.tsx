import { useEffect, useId, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { fleet, isolateOnFocus, posterOf, type AircraftData } from '../data/aircraft'
import { useL, useT } from '../i18n/useT'
import { useNight } from '../scene/night'
import { useStore, type Cutaway } from '../store'
import { Breadcrumb } from './Breadcrumb'
import { Icon, PlaneMark } from './icons'
import { SoundControl } from './SoundControl'
import { useUi } from './uiStore'

export function Toolbar({ data, onMenu }: { data: AircraftData; onMenu: () => void }) {
  const t = useT()
  const level = useStore((s) => s.level)
  const setLevel = useStore((s) => s.setLevel)
  const drawer = useUi((s) => s.drawer)
  const menu = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const close = (e: Event) => {
      if (!menu.current?.open) return
      if (e instanceof KeyboardEvent) {
        if (e.key !== 'Escape') return
        e.preventDefault()
        menu.current.querySelector('summary')?.focus()
      } else if (menu.current.contains(e.target as Node)) return
      menu.current.open = false
    }
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', close, true)
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('keydown', close, true) }
  }, [])

  return (
    <header className="toolbar">
      <button className="icon-btn menu-btn" onClick={onMenu} aria-expanded={drawer} aria-label={t('menu')}>
        <Icon name="menu" size={20} />
      </button>
      <div className="brand">
        <span className="brand-mark" aria-hidden="true">
          <PlaneMark />
        </span>
        <span className="brand-text">
          <strong>{t('appTitle')}</strong>
          <small>{t('appTagline')}</small>
        </span>
      </div>

      <FleetNav data={data} />

      <div className="segmented level" role="group" aria-label={t('viewLevel')}>
        {(['exterior', 'systems'] as const).map((lvl) => (
          <button key={lvl} aria-pressed={level === lvl} onClick={() => setLevel(lvl)}>
            <Icon name={lvl === 'exterior' ? 'shape' : 'pulse'} size={16} />
            <span>{t(lvl)}</span>
          </button>
        ))}
      </div>

      <div className="toolbar-mid"><Breadcrumb data={data} /></div>

      <div className="toolbar-end wide-tools">
        <BackdropButton />
        <NightButton />
        <SoundControl />
        <HelpButton />
        <FullscreenButton />
        <LangButton />
      </div>
      <details className="tools-menu" ref={menu}>
        <summary className="icon-btn" aria-label={t('presentationTools')} title={t('presentationTools')}><Icon name="settings" /></summary>
        <div className="popover compact-tools">
          <button className="chip" onClick={() => {
            useStore.getState().select(null)
            useUi.setState({ dataSheetOpen: true, expanded: true, stageOnly: false, drawer: false, panelOpen: true })
            if (menu.current) menu.current.open = false
          }}>{t('dataSheet')}</button>
          <LangButton /><HelpButton onOpen={() => { if (menu.current) menu.current.open = false }} /><SoundControl /><BackdropButton /><NightButton /><FullscreenButton />
        </div>
      </details>
    </header>
  )
}

/**
 * Back to the fleet page, and a switcher to jump straight to another aircraft.
 * Both are plain links to hash routes, so they also work with the keyboard,
 * middle-click and the browser's back button.
 */
function FleetNav({ data }: { data: AircraftData }) {
  const t = useT()
  const L = useL()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const openingEdge = useRef<'first' | 'last' | null>(null)
  useEffect(() => {
    if (!open) return
    const items = Array.from(box.current!.querySelectorAll<HTMLAnchorElement>('[role="menuitem"]'))
      .filter((item) => item.getClientRects().length > 0)
    const initial = openingEdge.current === 'last' ? items.at(-1) : openingEdge.current === 'first'
      ? items[0] : items.find((item) => item.hasAttribute('aria-current')) ?? items[0]
    openingEdge.current = null
    initial?.focus()
    const outside = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    const navigate = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        trigger.current?.focus()
        setOpen(false)
        return
      }
      if (e.altKey || e.ctrlKey || e.metaKey || !items.length) return
      const index = items.indexOf(document.activeElement as HTMLAnchorElement)
      if (index < 0) return
      let next: number
      switch (e.key) {
        case 'Home': next = 0; break
        case 'End': next = items.length - 1; break
        case 'ArrowUp': next = (index - 1 + items.length) % items.length; break
        case 'ArrowDown': next = (index + 1) % items.length; break
        default: return
      }
      e.preventDefault()
      items[next].focus()
    }
    window.addEventListener('pointerdown', outside, true)
    window.addEventListener('focusin', outside, true)
    window.addEventListener('keydown', navigate, true)
    return () => {
      window.removeEventListener('pointerdown', outside, true)
      window.removeEventListener('focusin', outside, true)
      window.removeEventListener('keydown', navigate, true)
    }
  }, [open])
  const current = data.aircraft
  return (
    <nav className="fleet-nav" aria-label={t('fleet')}>
      <a className="chip fleet-back" href="#/" title={t('backToFleet')} aria-label={t('backToFleet')}>
        <Icon name="grid" size={16} />
        <span>{t('fleet')}</span>
      </a>
      <div className="switcher" ref={box}>
        <button ref={trigger} className="switcher-btn" aria-haspopup="menu" aria-expanded={open} title={t('switchAircraft')}
          onKeyDown={(event) => {
            if (!open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
              event.preventDefault()
              openingEdge.current = event.key === 'ArrowDown' ? 'first' : 'last'
              setOpen(true)
            }
          }} onClick={() => setOpen((v) => !v)}>
          <span className="sw-code" dir="ltr">
            {current.designation ?? L(current.name)}
          </span>
          <span className="sw-name">{L(current.name)}</span>
          <Icon name="chevronDown" size={14} />
        </button>
        {open && (
          <div className="popover switcher-pop" role="menu" aria-label={t('switchAircraft')}>
            {/* Phones hide the Fleet chip beside the switcher: the way back is the menu's first row. */}
            <a role="menuitem" tabIndex={-1} href="#/" className="sw-item sw-fleet" onClick={() => setOpen(false)}>
              <span className="sw-thumb" aria-hidden="true">
                <Icon name="grid" size={18} />
              </span>
              <span className="sw-item-text">
                <strong>{t('fleet')}</strong>
                <small>{t('backToFleet')}</small>
              </span>
            </a>
            {fleet.map((a) => (
              <a key={a.id} role="menuitem" tabIndex={-1} href={`#/${a.id}`} className="sw-item" aria-current={a.id === current.id || undefined}
                onClick={() => { trigger.current?.focus(); setOpen(false) }}>
                <span className="sw-thumb" aria-hidden="true">
                  <img src={posterOf(a)} alt="" loading="lazy" decoding="async" onError={(e) => (e.currentTarget.style.display = 'none')} />
                </span>
                <span className="sw-item-text">
                  <strong dir="ltr">{a.designation ?? L(a.name)}</strong>
                  <small>{L(a.name)}</small>
                </span>
              </a>
            ))}
          </div>
        )}
      </div>
    </nav>
  )
}

export function LangButton() {
  const t = useT()
  const lang = useStore((s) => s.lang)
  const setLang = useStore((s) => s.setLang)
  return (
    <button className="chip lang" lang={lang === 'en' ? 'ar' : 'en'} aria-label={t('languageLabel')} onClick={() => setLang(lang === 'en' ? 'ar' : 'en')}>
      <span className="lang-long">{t('language')}</span>
      <span className="lang-short" aria-hidden="true">
        {lang === 'en' ? 'ع' : 'EN'}
      </span>
    </button>
  )
}

/** Opens the page of gestures and keys. */
export function HelpButton({ onOpen }: { onOpen?: () => void }) {
  const t = useT()
  return <button className="icon-btn help-btn" aria-label={t('help')} title={t('help') + ' (?)'} aria-haspopup="dialog" aria-keyshortcuts="?"
    onClick={() => { onOpen?.(); useUi.setState({ help: true }) }}><Icon name="help" /></button>
}

/** Studio or daylight around the aircraft. The Systems view always uses its own dark backdrop. */
function BackdropButton() {
  const t = useT()
  const backdrop = useUi((s) => s.backdrop)
  const setBackdrop = useUi((s) => s.setBackdrop)
  const systems = useStore((s) => s.level === 'systems')
  const night = useNight((s) => s.on)
  const label = backdrop === 'studio' ? t('backdropToDay') : t('backdropToStudio')
  return (
    <button className="icon-btn backdrop-btn" aria-label={label} title={label} disabled={systems || night} onClick={() => setBackdrop(backdrop === 'studio' ? 'daylight' : 'studio')}>
      <Icon name={backdrop === 'studio' ? 'sun' : 'moon'} />
    </button>
  )
}

function NightButton() {
  const t = useT()
  const night = useNight((s) => s.on)
  const toggleNight = useNight((s) => s.toggle)
  const systems = useStore((s) => s.level === 'systems')
  return (
    <button className="icon-btn night-btn" aria-label={t('nightView')}
      title={t('nightView')} aria-pressed={night && !systems} disabled={systems} onClick={toggleNight}>
      <Icon name="moon" />
    </button>
  )
}

function FullscreenButton() {
  const t = useT()
  const [on, setOn] = useState(false)
  useEffect(() => {
    const change = () => setOn(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', change)
    return () => document.removeEventListener('fullscreenchange', change)
  }, [])
  // Not offered where the browser or the host page (an iframe without allow="fullscreen") forbids it.
  if (!document.fullscreenEnabled) return null
  const label = on ? t('exitFullscreen') : t('fullscreen')
  return (
    <button className="icon-btn desktop-only" aria-label={label} title={label} onClick={toggleFullscreen}>
      <Icon name={on ? 'exitFullscreen' : 'fullscreen'} />
    </button>
  )
}

export function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen()
  else void document.documentElement.requestFullscreen().catch(() => {})
}

/** Camera and marker controls, floating at the bottom of the 3D view. */
export function ViewDock({ data, withSystemTools = false }: { data: AircraftData; withSystemTools?: boolean }) {
  const t = useT()
  const hasSelection = useStore((s) => !!s.selected)
  const showHotspots = useStore((s) => s.showHotspots)
  const toggleHotspots = useStore((s) => s.toggleHotspots)
  const resetView = useStore((s) => s.resetView)
  const rotors = useStore((s) => s.rotors)
  const toggleRotors = useStore((s) => s.toggleRotors)
  const level = useStore((s) => s.level)
  const hasRotors = !!data.aircraft.animations?.length
  const hasHistory = useStore((s) => s.history.length > 0)
  const stageOnly = useUi((s) => s.stageOnly)
  const stations = (data.partsById.has('int-cockpit-seats') || data.partsById.has('int-crew-seats')) && data.partsById.has('int-cabin-floor')
  return (
    <div className="dock" role="toolbar" aria-label={t('viewTools')}>
      <button className="chip" onClick={() => useStore.getState().back()} disabled={!hasHistory} aria-label={t('backInspection')} title={t('backInspection')}>
        <Icon name="arrowLeft" size={16} className="flip-rtl" />
      </button>
      {hasSelection && <button className="chip dock-detail" onClick={() => useStore.getState().zoomToSelected()} aria-label={t('zoomTo')} title={t('zoomTo')}>
        <Icon name="zoom" size={17} /><span>{t('zoomTo')}</span>
      </button>}
      {stations && <label className="chip stations" title={t('inspectionViews')}>
        <Icon name="pin" size={16} /><span>{t('stations')}</span>
        <select value="" aria-label={t('inspectionViews')} onChange={(e) => useStore.getState().station(e.target.value as 'exterior' | 'cockpit' | 'cabin')}>
          <option value="" disabled>{t('inspectionViews')}</option>
          <option value="exterior">{t('exterior')}</option><option value="cockpit">{t('cockpitStation')}</option><option value="cabin">{t('cabinStation')}</option>
        </select>
      </label>}
      {/* On phones the labels are hidden to save room, so the names are also given as labels. */}
      <button className="chip" onClick={resetView} aria-label={t('resetView')} title={t('resetView')}>
        <Icon name="reset" size={16} />
        <span>{t('resetView')}</span>
      </button>
      <button className="chip" aria-pressed={showHotspots} onClick={toggleHotspots} aria-label={t('hotspots')} title={t('hotspots')}>
        <Icon name="target" size={16} />
        <span>{t('hotspots')}</span>
      </button>
      <button className="chip" onClick={() => useUi.setState({ stageOnly: !stageOnly })} aria-pressed={stageOnly}
        aria-label={t(stageOnly ? 'restoreLayout' : 'enlargeStage')} title={t(stageOnly ? 'restoreLayout' : 'enlargeStage')}>
        <Icon name={stageOnly ? 'exitFullscreen' : 'fullscreen'} size={16} />
      </button>
      {hasRotors && level === 'exterior' && (
        <button className="chip" aria-pressed={rotors} onClick={toggleRotors} aria-label={t('rotors')} title={t('rotors')}>
          <Icon name="rotor" size={16} />
          <span>{t('rotors')}</span>
        </button>
      )}
      {withSystemTools && <SystemTools data={data} bare />}
    </div>
  )
}

/** Cutaway, frames and flow: only meaningful in the Systems view. */
export function SystemTools({ data, bare = false }: { data: AircraftData; bare?: boolean }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const group = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const controlsId = useId()
  const s = useStore(useShallow(({ level, selected, activeSystem, cutaway, isolate, showStructure, flow,
    setCutaway, toggleStructure, toggleFlow }) => ({ level, selected, activeSystem, cutaway, isolate,
    showStructure, flow, setCutaway, toggleStructure, toggleFlow })))
  const system = data.systemsById.get(s.activeSystem ?? '')
  const hasFlow = !!system?.routes.some((r) => r.flow)
  const isolate = s.isolate ?? isolateOnFocus(data, system, s.selected)
  useEffect(() => {
    if (!open) return
    const resize = new ResizeObserver(() => { if (!toggle.current?.offsetWidth) setOpen(false) })
    if (toggle.current) resize.observe(toggle.current)
    const outside = (e: PointerEvent) => { if (!group.current?.contains(e.target as Node)) setOpen(false) }
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !toggle.current?.offsetWidth) return
      e.preventDefault()
      setOpen(false)
      toggle.current.focus()
    }
    window.addEventListener('pointerdown', outside, true)
    window.addEventListener('keydown', escape, true)
    return () => {
      resize.disconnect()
      window.removeEventListener('pointerdown', outside, true)
      window.removeEventListener('keydown', escape, true)
    }
  }, [open])
  const isolateButton = s.selected && <button className="chip isolate-selection" aria-pressed={isolate}
    onClick={() => useStore.setState({ isolate: !isolate })}>
    <Icon name="focus" size={16}/><span>{t('isolate')}</span>
  </button>
  if (s.level === 'exterior') {
    if (!data.mapping.entries.find(e => e.partId === s.selected)?.members?.length) return null
    return bare ? isolateButton : <div className="system-tools">{isolateButton}</div>
  }
  const tools = (
    <>
      {isolateButton}
      <div className="segmented small" role="group" aria-label={t('cutaway')}>
        <span className="seg-label">
          <Icon name="cutaway" size={15} />
          {t('cutaway')}
        </span>
        {(['none', 'top', 'side'] as Cutaway[]).map((c) => (
          <button key={c} aria-pressed={s.cutaway === c} onClick={() => s.setCutaway(c)}>
            {t(c === 'none' ? 'cutNone' : c === 'top' ? 'cutTop' : 'cutSide')}
          </button>
        ))}
      </div>
      <button className="chip" aria-pressed={s.showStructure} onClick={s.toggleStructure}>
        <Icon name="frames" size={16} />
        <span>{t('structure')}</span>
      </button>
      {hasFlow && (
        <button className="chip" title={t('flowDirectionHint')} aria-pressed={s.flow} onClick={s.toggleFlow}>
          <Icon name="flow" size={16} />
          <span>{t('flow')}</span>
        </button>
      )}
    </>
  )
  if (bare) return tools
  return (
    <div ref={group} className="system-tools" role="toolbar" aria-label={t('systemsTools')}>
      <button ref={toggle} className="chip layer-toggle" aria-expanded={open} aria-controls={controlsId}
        onClick={() => setOpen(!open)}><Icon name="layers" size={17}/>{t('viewLayers')}</button>
      <div id={controlsId} className="layer-options" data-open={open} onClick={(e) => {
        if (!open || !(e.target as Element).closest('button')) return
        setOpen(false)
        if (!e.detail) toggle.current?.focus()
      }}>{tools}</div>
    </div>
  )
}
