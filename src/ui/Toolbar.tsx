import { useEffect, useRef, useState } from 'react'
import { fleet, posterOf, type AircraftData } from '../data/aircraft'
import { useL, useT } from '../i18n/useT'
import { useStore, type Cutaway } from '../store'
import { Icon, PlaneMark } from './icons'
import { SoundControl } from './SoundControl'
import { useUi } from './uiStore'

export function Toolbar({ data, onMenu }: { data: AircraftData; onMenu: () => void }) {
  const t = useT()
  const level = useStore((s) => s.level)
  const setLevel = useStore((s) => s.setLevel)

  return (
    <header className="toolbar">
      <button className="icon-btn menu-btn" onClick={onMenu} aria-label={t('menu')}>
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

      <div className="segmented level" role="tablist" aria-label={t('systems')}>
        {(['exterior', 'systems'] as const).map((lvl) => (
          <button key={lvl} role="tab" aria-selected={level === lvl} onClick={() => setLevel(lvl)}>
            <Icon name={lvl === 'exterior' ? 'shape' : 'pulse'} size={16} />
            <span>{t(lvl)}</span>
          </button>
        ))}
      </div>

      <div className="toolbar-mid" />

      <div className="toolbar-end">
        <BackdropButton />
        <SoundControl />
        <FullscreenButton />
        <LangButton />
      </div>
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
  useEffect(() => {
    if (!open) return
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('pointerdown', close, true)
    window.addEventListener('keydown', close, true)
    return () => {
      window.removeEventListener('pointerdown', close, true)
      window.removeEventListener('keydown', close, true)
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
        <button className="switcher-btn" aria-haspopup="menu" aria-expanded={open} title={t('switchAircraft')} onClick={() => setOpen((v) => !v)}>
          <span className="sw-code" dir="ltr">
            {current.designation ?? L(current.name)}
          </span>
          <span className="sw-name">{L(current.name)}</span>
          <Icon name="chevronDown" size={14} />
        </button>
        {open && (
          <div className="popover switcher-pop" role="menu" aria-label={t('switchAircraft')}>
            {/* Phones hide the Fleet chip beside the switcher: the way back is the menu's first row. */}
            <a role="menuitem" href="#/" className="sw-item sw-fleet" onClick={() => setOpen(false)}>
              <span className="sw-thumb" aria-hidden="true">
                <Icon name="grid" size={18} />
              </span>
              <span className="sw-item-text">
                <strong>{t('fleet')}</strong>
                <small>{t('backToFleet')}</small>
              </span>
            </a>
            {fleet.map((a) => (
              <a key={a.id} role="menuitem" href={`#/${a.id}`} className="sw-item" aria-current={a.id === current.id || undefined} onClick={() => setOpen(false)}>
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

/** Studio or daylight around the aircraft. The Systems view always uses its own dark backdrop. */
function BackdropButton() {
  const t = useT()
  const backdrop = useUi((s) => s.backdrop)
  const setBackdrop = useUi((s) => s.setBackdrop)
  const systems = useStore((s) => s.level === 'systems')
  const label = backdrop === 'studio' ? t('backdropToDay') : t('backdropToStudio')
  return (
    <button className="icon-btn backdrop-btn" aria-label={label} title={label} disabled={systems} onClick={() => setBackdrop(backdrop === 'studio' ? 'daylight' : 'studio')}>
      <Icon name={backdrop === 'studio' ? 'sun' : 'moon'} />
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
  const showHotspots = useStore((s) => s.showHotspots)
  const toggleHotspots = useStore((s) => s.toggleHotspots)
  const resetView = useStore((s) => s.resetView)
  const rotors = useStore((s) => s.rotors)
  const toggleRotors = useStore((s) => s.toggleRotors)
  const level = useStore((s) => s.level)
  const hasRotors = !!data.aircraft.animations?.length
  return (
    <div className="dock" role="toolbar" aria-label={t('viewTools')}>
      {/* On phones the labels are hidden to save room, so the names are also given as labels. */}
      <button className="chip" onClick={resetView} aria-label={t('resetView')} title={t('resetView')}>
        <Icon name="reset" size={16} />
        <span>{t('resetView')}</span>
      </button>
      <button className="chip" aria-pressed={showHotspots} onClick={toggleHotspots} aria-label={t('hotspots')} title={t('hotspots')}>
        <Icon name="target" size={16} />
        <span>{t('hotspots')}</span>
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
  const s = useStore()
  const system = data.systemsById.get(s.activeSystem ?? '')
  const hasFlow = !!system?.routes.some((r) => r.flow)
  if (s.level !== 'systems') return null
  const tools = (
    <>
      <div className="segmented small" role="radiogroup" aria-label={t('cutaway')}>
        <span className="seg-label">
          <Icon name="cutaway" size={15} />
          {t('cutaway')}
        </span>
        {(['none', 'top', 'side'] as Cutaway[]).map((c) => (
          <button key={c} role="radio" aria-checked={s.cutaway === c} onClick={() => s.setCutaway(c)}>
            {t(c === 'none' ? 'cutNone' : c === 'top' ? 'cutTop' : 'cutSide')}
          </button>
        ))}
      </div>
      <button className="chip" aria-pressed={s.showStructure} onClick={s.toggleStructure}>
        <Icon name="frames" size={16} />
        <span>{t('structure')}</span>
      </button>
      {hasFlow && (
        <button className="chip" aria-pressed={s.flow} onClick={s.toggleFlow}>
          <Icon name="flow" size={16} />
          <span>{t('flow')}</span>
        </button>
      )}
    </>
  )
  if (bare) return tools
  return (
    <div className="system-tools" role="toolbar" aria-label={t('systemsTools')}>
      {tools}
    </div>
  )
}
