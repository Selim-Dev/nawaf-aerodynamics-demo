/**
 * The fleet page ("The Private Hangar"): a welcome gate with the dedication,
 * then a showroom with one aircraft on the stand, its headline figures, and
 * the whole fleet on a rail of studio posters. "Compare to scale" lines the
 * fleet up at true size; "Explore in 3D" opens the aircraft's explorer.
 *
 * Keys: ← → browse (in reading order), Enter explore, C compare, Esc back,
 * M sound, F full screen. When nobody touches it, it presents the fleet by
 * itself (autoplay), so it can run on a screen at an event.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { playSound, useSound } from '../audio/sound'
import { categoryOrder, fleet, findAircraft, loadAircraftData, posterOf } from '../data/aircraft'
import { loadExplorer, loadTitleCard, withOutcome } from '../explorerCode'
import type { Aircraft, Category } from '../data/schema'
import type { StringKey } from '../i18n/strings'
import { useL, useT } from '../i18n/useT'
import { prefersReducedMotion, useReducedMotion } from '../motion'
import { presentation } from '../presentation'
import { navigate } from '../router'
import { deviceIsTouch, useStore } from '../store'
import { Icon, PlaneMark } from '../ui/icons'
import { SoundControl, Equaliser } from '../ui/SoundControl'
import { shortcutKey } from '../ui/keys'
import { HelpButton, LangButton, toggleFullscreen } from '../ui/Toolbar'
import { LoadingBar } from '../ui/LoadingBar'
import { useUi } from '../ui/uiStore'
import { useLanding, visibleFleet, type Filter } from './landingStore'
import { LandingStage, lineupTags } from './Stage'
import { preloadModel } from '../scene/gltf'
import { awaitModel, useModelLoad, useModelWait } from '../scene/modelLoad'
// The welcome screen's display serifs (bundled, so they work offline; only the scripts in use are fetched).
import '@fontsource-variable/cormorant-garamond/wght.css'
import '@fontsource-variable/cormorant-garamond/wght-italic.css'
import '@fontsource/amiri/arabic-400.css'
import './landing.css'

const AUTOPLAY_MS = 9000

const kindKey: Record<Category, StringKey> = {
  narrowbody: 'kindNarrowbody',
  widebody: 'kindWidebody',
  bizjet: 'kindBizjet',
  helicopter: 'kindHelicopter',
}
const filterKey: Record<Filter, StringKey> = {
  all: 'catAll',
  narrowbody: 'catNarrowbody',
  widebody: 'catWidebody',
  bizjet: 'catBizjet',
  helicopter: 'catHelicopter',
}

/** Opens an aircraft: the page plays its exit (fade, camera dolly), then the route changes. */
function explore(id: string) {
  if (useLanding.getState().leaving) return
  const aircraft = findAircraft(id)
  if (aircraft && aircraft.model !== 'placeholder') {
    // The wait shows from this tap until the explorer has drawn the model (ExploreLoading, then the explorer's own).
    awaitModel(import.meta.env.BASE_URL + aircraft.model)
    preloadModel(import.meta.env.BASE_URL + aircraft.model)
  }
  // Use the outgoing transition to fetch the chosen lessons and the explorer's code. AircraftPage
  // shares these and handles a failed load when the explorer opens.
  void withOutcome(loadAircraftData(id)).catch(() => {})
  void loadExplorer().catch(() => {})
  if (presentation.showIntro) void loadTitleCard().catch(() => {})
  playSound('select')
  useLanding.getState().leave(id)
  window.setTimeout(
    () => {
      navigate({ name: 'aircraft', id })
      useLanding.getState().leave(null)
    },
    prefersReducedMotion() ? 0 : 640,
  )
}

export default function Landing() {
  const reducedMotion = useReducedMotion()
  const t = useT()
  const lang = useStore((s) => s.lang)
  const selected = useLanding((s) => s.selected)
  const mode = useLanding((s) => s.mode)
  const welcomed = useLanding((s) => s.welcomed)
  const autoplay = useLanding((s) => s.autoplay)
  const leaving = useLanding((s) => s.leaving)
  // Set by Explore until the explorer has drawn the model: the bar stays up until this page gives way.
  const awaited = useModelLoad((s) => s.awaited)

  useEffect(() => {
    document.title = `${t('fleetTitle')} · ${t('appTitle')}`
  }, [lang, t])
  useEffect(() => {
    document.documentElement.dataset.ready = '0'
  }, [])
  // While the gate is up, the sound waits for its button rather than any click.
  useEffect(() => {
    useUi.getState().setAwaitingStart(!welcomed)
  }, [welcomed])

  useEffect(() => {
    if (reducedMotion) useLanding.setState({ autoplay: false })
  }, [reducedMotion])

  // Autoplay: the next aircraft every few seconds while nobody is interacting.
  useEffect(() => {
    if (!autoplay || !welcomed || mode !== 'showroom' || leaving) return
    const id = window.setInterval(() => {
      const s = useLanding.getState()
      if (performance.now() - s.touchedAt >= AUTOPLAY_MS - 50) s.step(1)
    }, AUTOPLAY_MS)
    return () => window.clearInterval(id)
  }, [autoplay, welcomed, mode, leaving, selected])

  // Keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return
      if ((e.target as HTMLElement).closest('input, select, textarea, [contenteditable]')) return
      const s = useLanding.getState()
      if (!s.welcomed || s.leaving) return
      const key = shortcutKey(e)
      if (key === 'ArrowRight' || key === 'ArrowLeft') {
        // "Next" follows the reading direction: right in English, left in Arabic.
        s.touch()
        s.step((key === 'ArrowRight') === (useStore.getState().lang === 'en') ? 1 : -1)
        playSound('nav')
        e.preventDefault()
      } else if (key === 'Enter' && !(e.target as HTMLElement).closest('button, a')) {
        if (s.mode === 'showroom') explore(s.selected)
      } else if (key === 'c') {
        s.setMode(s.mode === 'compare' ? 'showroom' : 'compare')
        playSound('whoosh')
      } else if (key === 'Escape' && s.mode === 'compare') s.setMode('showroom')
      else if (key === 'm') useSound.getState().toggle()
      else if (key === 'f') toggleFullscreen()
      else if (key === '?') useUi.setState({ help: true })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="landing" data-mode={mode} data-welcomed={welcomed} data-leaving={!!leaving} onPointerDown={() => useLanding.getState().touch()}>
      <LandingStage />
      <div className="lp-shade" aria-hidden="true" />
      <div className="lp-grain" aria-hidden="true" />
      <div className="lp-ui" inert={!welcomed || !!leaving}>
        {mode === 'compare' && <LineupTags />}
        <TopBar />
        {mode === 'showroom' ? <AircraftInfo key={selected} aircraft={findAircraft(selected)!} /> : <CompareHeader />}
        <FleetRail />
        <Footer />
      </div>
      {(leaving || awaited) && <ExploreLoading url={awaited} />}
      <WelcomeGate />
    </div>
  )
}

/** From the tap on Explore: the chosen aircraft is loading. The explorer carries on with the same bar until the model is drawn. */
function ExploreLoading({ url }: { url: string | null }) {
  const { progress } = useModelWait(url)
  return <LoadingBar progress={progress} className="lp-loading" />
}

function TopBar() {
  const t = useT()
  const filter = useLanding((s) => s.filter)
  const setFilter = useLanding((s) => s.setFilter)
  const autoplay = useLanding((s) => s.autoplay)
  const toggleAutoplay = useLanding((s) => s.toggleAutoplay)
  const present = categoryOrder.filter((c) => fleet.some((a) => a.category === c))
  const filters: Filter[] = ['all', ...present]
  return (
    <header className="lp-top">
      <a className="brand lp-brand" href="#/" aria-label={t('appTitle')}>
        <span className="brand-mark" aria-hidden="true">
          <PlaneMark />
        </span>
        <span className="brand-text">
          <strong>{t('appTitle')}</strong>
          <small>{t('appTagline')}</small>
        </span>
      </a>
      <div className="lp-filters" role="group" aria-label={t('filterFleet')}>
        {filters.map((f) => (
          <button
            key={f}
            aria-pressed={filter === f}
            onClick={() => {
              setFilter(f)
              playSound('toggle')
            }}
          >
            {t(filterKey[f])}
            <span className="lp-count">{f === 'all' ? fleet.length : fleet.filter((a) => a.category === f).length}</span>
          </button>
        ))}
      </div>
      <div className="lp-actions">
        <button className="icon-btn" aria-pressed={autoplay} title={t('autoplay')} aria-label={t('autoplay')} onClick={toggleAutoplay}>
          <Icon name={autoplay ? 'pause' : 'play'} size={16} />
        </button>
        <SoundControl />
        <HelpButton />
        {document.fullscreenEnabled && (
          <button className="icon-btn desktop-only" title={t('fullscreen')} aria-label={t('fullscreen')} onClick={toggleFullscreen}>
            <Icon name="fullscreen" />
          </button>
        )}
        <LangButton />
      </div>
    </header>
  )
}

/** "37.57 m" → counts up to 37.57, keeping the decimals and thousands separators; anything else is shown as it is. */
function CountUp({ text }: { text: string }) {
  const reducedMotion = useReducedMotion()
  const i = text.lastIndexOf(' ')
  const [num, unit] = i < 0 ? [text, ''] : [text.slice(0, i), text.slice(i + 1)]
  const match = /^[\d,]+(\.\d+)?$/.test(num)
  const target = match ? Number(num.replace(/,/g, '')) : NaN
  const decimals = match ? (num.split('.')[1]?.length ?? 0) : 0
  const [shown, setShown] = useState(reducedMotion || !match ? num : (0).toFixed(decimals))
  useEffect(() => {
    if (reducedMotion || !match) return
    let raf = 0
    const t0 = performance.now()
    const tick = (now: number) => {
      const k = Math.min(1, (now - t0) / 1100)
      const e = 1 - (1 - k) ** 3
      const v = target * e
      setShown(num.includes(',') ? v.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) : v.toFixed(decimals))
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [num, target, decimals, match, reducedMotion])
  return (
    <bdi>
      {reducedMotion || !match ? num : shown}
      {unit && <small>{unit}</small>}
    </bdi>
  )
}

function AircraftInfo({ aircraft }: { aircraft: Aircraft }) {
  const t = useT()
  const L = useL()
  const setMode = useLanding((s) => s.setMode)
  const counts = aircraft.lessonCounts
  const figures = useMemo(() => {
    const h = (aircraft.highlights ?? []).slice(0, 4)
    if (h.length) return h
    const { length, span, height } = aircraft.dimensions
    const m = (v: number) => ({ en: `${v.toFixed(2)} m`, ar: `${v.toFixed(2)} م` })
    return [
      { label: { en: 'Length', ar: 'الطول' }, value: m(length) },
      { label: { en: aircraft.category === 'helicopter' ? 'Rotor diameter' : 'Wingspan', ar: aircraft.category === 'helicopter' ? 'قطر الدوّار' : 'امتداد الجناحين' }, value: m(span) },
      { label: { en: 'Height', ar: 'الارتفاع' }, value: m(height) },
    ]
  }, [aircraft])
  return (
    <section className="lp-info">
      <p className="lp-eyebrow">
        <span>{t(kindKey[aircraft.category])}</span>
        {aircraft.manufacturer && (
          <>
            <i aria-hidden="true" />
            <span>{L(aircraft.manufacturer)}</span>
          </>
        )}
      </p>
      <h1 className="lp-code" dir="ltr">
        {aircraft.designation ?? L(aircraft.name)}
      </h1>
      <h2 className="lp-name">{L(aircraft.name)}</h2>
      {aircraft.family && <p className="lp-family">{L(aircraft.family)}</p>}
      {aircraft.tagline && <p className="lp-tagline">{L(aircraft.tagline)}</p>}
      <dl className="lp-stats">
        {figures.map((f, i) => (
          <div key={i}>
            <dd>
              <CountUp text={L(f.value)} />
            </dd>
            <dt>{L(f.label)}</dt>
          </div>
        ))}
      </dl>
      <p className="lp-meta" data-ready={!!counts}>
        {counts && (
          <>
            <Icon name="layers" size={15} />
            <span>
              <b>{counts.parts}</b> {t('interactiveParts')}
            </span>
            <i aria-hidden="true" />
            <span>
              <b>{counts.systems}</b> {t('systemsLabel')}
            </span>
          </>
        )}
      </p>
      <div className="lp-cta">
        <button className="btn-start lp-explore" onClick={() => explore(aircraft.id)}>
          <span>{t('exploreIn3d')}</span>
          <Icon name="arrowRight" size={18} className="flip-rtl" />
        </button>
        <button
          className="lp-ghost"
          onClick={() => {
            setMode('compare')
            playSound('whoosh')
          }}
        >
          <Icon name="compare" size={17} />
          <span>{t('compareScale')}</span>
        </button>
      </div>
      <span className="visually-hidden" role="status">{L(aircraft.name)}</span>
    </section>
  )
}

function CompareHeader() {
  const t = useT()
  const setMode = useLanding((s) => s.setMode)
  return (
    <section className="lp-compare">
      <p className="eyebrow">{t('fleetTitle')}</p>
      <h1>{t('lineupTitle')}</h1>
      <p>{t('lineupHint')}</p>
      <button
        className="lp-ghost"
        onClick={() => {
          setMode('showroom')
          playSound('whoosh')
        }}
      >
        <Icon name="arrowLeft" size={17} className="flip-rtl" />
        <span>{t('backToShowroom')}</span>
      </button>
    </section>
  )
}

/** Name and length over each aircraft of the line-up; the 3D stage moves them every frame. */
function LineupTags() {
  const hovered = useLanding((s) => s.hovered)
  const lang = useStore((s) => s.lang)
  return (
    <div className="lp-tags" aria-hidden="true">
      {fleet.map((a) => (
        <div
          key={a.id}
          className={`lp-tag${hovered === a.id ? ' is-hot' : ''}`}
          dir="ltr"
          ref={(el) => {
            if (el) lineupTags.set(a.id, el)
            else lineupTags.delete(a.id)
          }}
        >
          <strong>{a.designation ?? a.name.en}</strong>
          <span>
            {a.dimensions.length.toFixed(2)} {lang === 'ar' ? 'م' : 'm'}
          </span>
        </div>
      ))}
    </div>
  )
}

function FleetRail() {
  const t = useT()
  const L = useL()
  const selected = useLanding((s) => s.selected)
  const filter = useLanding((s) => s.filter)
  const autoplay = useLanding((s) => s.autoplay)
  const mode = useLanding((s) => s.mode)
  const touchedAt = useLanding((s) => s.touchedAt)
  const leaving = useLanding((s) => s.leaving)
  const select = useLanding((s) => s.select)
  const list = visibleFleet(filter)
  const rail = useRef<HTMLElement>(null)
  const previewTimer = useRef<number | undefined>(undefined)
  const cancelPreview = () => window.clearTimeout(previewTimer.current)
  const warmPreview = (aircraft: Aircraft) => {
    cancelPreview()
    const network = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection
    if (leaving || aircraft.id === selected || mode !== 'showroom' || network?.saveData || ['slow-2g', '2g', '3g'].includes(network?.effectiveType ?? '')) return
    previewTimer.current = window.setTimeout(() => {
      if (!useLanding.getState().leaving && document.visibilityState === 'visible') {
        preloadModel(import.meta.env.BASE_URL + (aircraft.preview ?? aircraft.model))
      }
    }, 180)
  }
  useEffect(() => () => window.clearTimeout(previewTimer.current), [selected, mode, leaving])
  // Keep the chosen tile in view as autoplay or the arrow keys move along.
  useEffect(() => {
    // Only when the tile is off-screen (phones): scrolling forces a layout, which would cost a frame on every change.
    const r = rail.current
    const tile = r?.querySelector<HTMLElement>('[aria-current="true"]')
    if (!r || !tile) return
    const left = tile.offsetLeft - r.scrollLeft
    if (left < 0 || left + tile.offsetWidth > r.clientWidth) tile.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'nearest', inline: 'center' })
  }, [selected])
  // Arrows appear only while there is more of the fleet to one side.
  const [edge, setEdge] = useState({ back: false, more: false })
  useEffect(() => {
    const r = rail.current
    if (!r) return
    const look = () => {
      const at = Math.abs(r.scrollLeft), end = r.scrollWidth - r.clientWidth
      const next = { back: at > 8, more: end - at > 8 }
      setEdge((was) => (was.back === next.back && was.more === next.more ? was : next))
    }
    look()
    const size = new ResizeObserver(look)
    size.observe(r)
    r.addEventListener('scroll', look, { passive: true })
    return () => { size.disconnect(); r.removeEventListener('scroll', look) }
  }, [list.length])
  const slide = (by: 1 | -1) => {
    const r = rail.current
    if (!r) return
    const sign = document.documentElement.dir === 'rtl' ? -by : by
    r.scrollBy({ left: sign * r.clientWidth * 0.7, behavior: prefersReducedMotion() ? 'instant' : 'smooth' })
    useLanding.getState().touch()
  }
  return (
    <>
    <button className="lp-rail-arrow back" data-on={edge.back} aria-label={t('scrollBack')} title={t('scrollBack')} onClick={() => slide(-1)}><Icon name="chevronLeft" className="flip-rtl" /></button>
    <button className="lp-rail-arrow more" data-on={edge.more} aria-label={t('scrollMore')} title={t('scrollMore')} onClick={() => slide(1)}><Icon name="chevronRight" className="flip-rtl" /></button>
    <nav className="lp-rail" ref={rail} aria-label={t('fleet')}>
      {list.map((a, i) => {
        const current = a.id === selected
        return (
          <button
            key={a.id}
            className="lp-tile"
            title={L(a.name)}
            aria-current={current}
            style={{ animationDelay: `${0.25 + i * 0.06}s` }}
            onMouseEnter={() => playSound('hover')}
            onPointerEnter={(e) => { if (e.pointerType === 'mouse') warmPreview(a) }}
            onPointerLeave={cancelPreview}
            onFocus={() => warmPreview(a)}
            onBlur={cancelPreview}
            onClick={() => {
              cancelPreview()
              if (current && mode === 'showroom') explore(a.id)
              else {
                select(a.id)
                playSound('nav')
              }
            }}
          >
            <span className="lp-tile-img" aria-hidden="true">
              <PlaneMark size={28} />
              <img
                src={posterOf(a)}
                alt=""
                loading="lazy"
                decoding="async"
                onLoad={(e) => e.currentTarget.parentElement?.classList.add('has-img')}
                onError={(e) => (e.currentTarget.style.display = 'none')}
              />
            </span>
            <span className="lp-tile-text">
              <strong dir="ltr">{a.designation ?? L(a.name)}</strong>
              <small>{L(a.name)}</small>
            </span>
            {current && autoplay && mode === 'showroom' && <span key={`${selected}-${touchedAt}`} className="lp-tile-progress" aria-hidden="true" />}
          </button>
        )
      })}
    </nav>
    </>
  )
}

function Footer() {
  const t = useT()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  // Closes on Escape or a click anywhere else, like the explorer's menus.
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
  return (
    <footer className="lp-foot">
      <p className="lp-hint">{deviceIsTouch ? t('browseHintTouch') : t('browseHint')}</p>
      <div className="lp-credits" ref={box}>
        <button className="note-btn" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {t('modelCredits')}
        </button>
        {open && (
          <div className="popover lp-credits-pop">
            <ul>
              {fleet.flatMap((a) =>
                a.credits.map((c, i) => (
                  <li key={`${a.id}-${i}`} dir="auto">
                    <b dir="ltr">{a.designation}</b>{' '}
                    {c.url ? (
                      <a href={c.url} target="_blank" rel="noreferrer">
                        {c.title}
                      </a>
                    ) : (
                      c.title
                    )}{' '}
                    {t('by')} {c.author} ({c.license})
                  </li>
                )),
              )}
            </ul>
          </div>
        )}
      </div>
    </footer>
  )
}

function WelcomeGate() {
  const reducedMotion = useReducedMotion()
  const t = useT()
  const L = useL()
  const welcomed = useLanding((s) => s.welcomed)
  const sound = useSound((s) => s.enabled)
  const toggleSound = useSound((s) => s.toggle)
  const lang = useStore((s) => s.lang)
  const [gone, setGone] = useState(welcomed)
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!welcomed) {
      // Enter opens the hangar wherever the focus is (unless it is on another control); the button is
      // not focused on arrival, so no focus ring sits around it before anyone has touched a key.
      const onKey = (e: KeyboardEvent) => {
        if (e.key !== 'Enter' || e.defaultPrevented || (e.target as HTMLElement).closest('button, a')) return
        // Handled here: the fleet page's own Enter (explore) must not see the same key press.
        e.preventDefault()
        button.current?.click()
      }
      window.addEventListener('keydown', onKey)
      return () => window.removeEventListener('keydown', onKey)
    }
    const id = window.setTimeout(() => setGone(true), reducedMotion ? 0 : 1300)
    return () => window.clearTimeout(id)
  }, [welcomed, reducedMotion])
  if (gone) return null
  const enter = () => {
    useSound.getState().unlock()
    useUi.getState().setAwaitingStart(false)
    playSound('start')
    useLanding.getState().welcome()
  }
  const title = t('appTitle')
  // The last word of a Latin title is set in italics (Arabic has no italics).
  const cut = lang === 'en' ? title.lastIndexOf(' ') : -1
  return (
    <div className="lp-gate" data-leaving={welcomed} aria-hidden={welcomed}>
      <div className="lp-gate-frame" aria-hidden="true" />
      <div className="lp-gate-top">
        <button className="chip" aria-pressed={sound} onClick={toggleSound}>
          {sound ? <Equaliser playing /> : <Icon name="mute" size={16} />}
          <span>{sound ? t('soundOn') : t('soundOff')}</span>
        </button>
        <LangButton />
      </div>
      <div className="lp-gate-body">
        <p className="lp-gate-eyebrow">
          {presentation.client ? (
            <>
              {t('gateWelcome')} <bdi>{L(presentation.client)}</bdi>
            </>
          ) : (
            t('gatePreview')
          )}
        </p>
        <h1 className="lp-gate-title">
          {cut > 0 ? (
            <>
              {title.slice(0, cut)} <em>{title.slice(cut + 1)}</em>
            </>
          ) : (
            title
          )}
        </h1>
        <GateEngine running={welcomed} />
        <p className="lp-gate-line">{t('welcomeLine')}</p>
        <button ref={button} className="lp-gate-btn" onClick={enter}>
          <span>{t('enterHangar')}</span>
          <Icon name="arrowRight" size={16} className="flip-rtl" />
        </button>
      </div>
    </div>
  )
}

/** Polar point, in degrees, on the engine face (SVG y points down). */
function polar(r: number, deg: number) {
  const a = (deg * Math.PI) / 180
  return `${(r * Math.cos(a)).toFixed(1)} ${(r * Math.sin(a)).toFixed(1)}`
}

const BLADES = 22
const HUB = 92
const TIP = 424
/** One swept, wide-chord fan blade: leading edge out to the tip, trailing edge back to the hub. */
const bladePath = (a: number) =>
  `M${polar(HUB, a)} Q${polar(280, a + 6)} ${polar(TIP, a + 30)} L${polar(TIP, a + 37.5)} Q${polar(280, a + 18)} ${polar(HUB, a + 13)}Z`
const leadingEdge = (a: number) => `M${polar(HUB, a)} Q${polar(280, a + 6)} ${polar(TIP, a + 30)}`
/** The spinner's painted spiral (it shows the ramp crew that the fan is turning): centre out to the rim. */
const SPIRAL = `M${Array.from({ length: 29 }, (_, i) => polar(4 + (i / 28) * 80, -90 + i * 15)).join(' L')}`

/**
 * The face of a turbofan, drawn like a watch dial: titanium intake lip, a gold-ticked bezel, 22 swept
 * fan blades and the gold spinner with its spiral. The fan spools up as the page opens and runs up
 * when the hangar opens.
 */
function GateEngine({ running }: { running: boolean }) {
  const reducedMotion = useReducedMotion()
  const rotor = useRef<SVGGElement>(null)
  useEffect(() => {
    const anim = rotor.current?.getAnimations()[0]
    if (!anim || reducedMotion) return
    // Ease the playback rate (the fan's speed) towards its target; the angle stays continuous.
    const from = running ? anim.playbackRate : 0.02
    const to = running ? 7 : 1
    const ms = running ? 1100 : 4200
    anim.playbackRate = from
    const t0 = performance.now()
    let raf = 0
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / ms)
      anim.playbackRate = from + (to - from) * (running ? k * k : 1 - Math.pow(1 - k, 3))
      if (k < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [running, reducedMotion])
  const blades = Array.from({ length: BLADES }, (_, i) => (i * 360) / BLADES)
  const ticks = Array.from({ length: 120 }, (_, i) => i * 3)
  return (
    <svg className="lp-engine" viewBox="-520 -520 1040 1040" aria-hidden="true">
      <defs>
        <radialGradient id="lp-e-glow">
          <stop offset="0.55" stopColor="#e7c98a" stopOpacity="0.13" />
          <stop offset="1" stopColor="#e7c98a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="lp-e-inlet">
          <stop offset="0" stopColor="#0d1830" />
          <stop offset="1" stopColor="#03060c" />
        </radialGradient>
        <linearGradient id="lp-e-lip" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#eef1f6" />
          <stop offset="0.3" stopColor="#8a96ab" />
          <stop offset="0.62" stopColor="#1b2438" />
          <stop offset="1" stopColor="#5b6780" />
        </linearGradient>
        <radialGradient id="lp-e-blade" cx="0" cy="0" r="430" gradientUnits="userSpaceOnUse">
          <stop offset="0.2" stopColor="#2e3d5e" />
          <stop offset="0.7" stopColor="#18233b" />
          <stop offset="1" stopColor="#0e172b" />
        </radialGradient>
        <radialGradient id="lp-e-spinner" cx="0.36" cy="0.32" r="0.75">
          <stop offset="0" stopColor="#fff4dc" />
          <stop offset="0.38" stopColor="#dcbc7c" />
          <stop offset="0.78" stopColor="#6e5428" />
          <stop offset="1" stopColor="#21190a" />
        </radialGradient>
        <radialGradient id="lp-e-sheen" cx="-150" cy="-170" r="380" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.16" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle r="520" fill="url(#lp-e-glow)" />
      <g className="lp-engine-bezel">
        {ticks.map((d) => (
          <path key={d} d={`M${polar(d % 30 === 0 ? 478 : 486, d)} L${polar(d % 30 === 0 ? 500 : 494, d)}`} />
        ))}
      </g>
      <circle r="455" fill="none" stroke="url(#lp-e-lip)" strokeWidth="26" />
      <circle r="441" fill="url(#lp-e-inlet)" stroke="rgba(231, 201, 138, 0.55)" strokeWidth="1.2" />
      <circle r="469" fill="none" stroke="rgba(231, 201, 138, 0.35)" strokeWidth="1" />
      <circle r="429" fill="none" stroke="rgba(255, 255, 255, 0.06)" strokeWidth="1" strokeDasharray="2 7" />
      <g ref={rotor} className="lp-engine-rotor">
        {blades.map((a) => (
          <path key={a} d={bladePath(a)} fill="url(#lp-e-blade)" stroke="rgba(231, 201, 138, 0.5)" strokeWidth="1" />
        ))}
        {blades.map((a) => (
          <path key={`le${a}`} d={leadingEdge(a)} fill="none" stroke="rgba(246, 236, 214, 0.32)" strokeWidth="1.6" />
        ))}
        <circle r={HUB + 4} fill="#07090f" />
        <circle r={HUB} fill="url(#lp-e-spinner)" />
        <path d={SPIRAL} fill="none" stroke="rgba(14, 16, 22, 0.88)" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <circle r="441" fill="url(#lp-e-sheen)" style={{ mixBlendMode: 'screen' }} />
    </svg>
  )
}
