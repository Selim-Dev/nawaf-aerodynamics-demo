import { useEffect, useRef, useState } from 'react'
import { useProgress } from '@react-three/drei'
import type { AircraftData } from '../data/aircraft'
import { useL, useT } from '../i18n/useT'
import { presentation } from '../presentation'
import { useModelWait } from '../scene/modelLoad'
import { deviceIsTouch, useStore } from '../store'
import { Icon } from './icons'
import { LoadingBar } from './LoadingBar'
import { useUi } from './uiStore'

/**
 * Loading indicator (the opening screen has its own): for the model until its first frame is drawn,
 * then for any other file, such as a layer's pictures.
 */
export function LoadingOverlay({ model }: { model: string | null }) {
  const files = useProgress()
  const wait = useModelWait(model)
  const active = wait.waiting || files.active
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    setSlow(false)
    if (!active) return
    const id = window.setTimeout(() => setSlow(true), 8000)
    return () => window.clearTimeout(id)
  }, [active])
  if (!active) return null
  return <LoadingBar progress={wait.waiting ? wait.progress : Math.round(files.progress)} slow={slow} />
}

const embedded = (() => {
  try {
    return window.self !== window.top
  } catch {
    return true
  }
})()

/**
 * Inside an iframe on a phone, a full-size 3D canvas would swallow every
 * swipe and trap page scrolling. Until the learner taps, the canvas ignores
 * touch. The opening screen does the same job when it is shown, so this gate
 * is only needed when it is skipped (?intro=0).
 */
export function EmbedGate() {
  const t = useT()
  const [open, setOpen] = useState(!(embedded && deviceIsTouch) || presentation.showIntro)
  if (open) return null
  return (
    <button className="embed-gate" onClick={() => setOpen(true)}>
      <span>{t('tapToInteract')}</span>
    </button>
  )
}

/** Credits (always visible: the model's licence requires it) and the "schematic" note for the Systems view. */
export function StageNotes({ data }: { data: AircraftData }) {
  const t = useT()
  const L = useL()
  const level = useStore((s) => s.level)
  const [open, setOpen] = useState(false)
  const credits = data.aircraft.credits
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent) {
        if (e.key !== 'Escape') return
        e.preventDefault()
        box.current?.querySelector('button')?.focus()
      } else if (box.current?.contains(e.target as Node)) return
      setOpen(false)
    }
    window.addEventListener('pointerdown', close, true)
    window.addEventListener('keydown', close, true)
    return () => {
      window.removeEventListener('pointerdown', close, true)
      window.removeEventListener('keydown', close, true)
    }
  }, [open])
  return (
    <div className="stage-notes">
      <div className="credits" ref={box}>
        <button className="note-btn" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          {t('credits')}
        </button>
        {open && (
          <div className="popover credits-pop">
            {data.aircraft.disclaimer && <p dir="auto">{L(data.aircraft.disclaimer)}</p>}
            <ul>
              {credits.map((c, i) => (
                <li key={i} dir="auto">
                  {c.url ? (
                    <a href={c.url} target="_blank" rel="noreferrer">
                      {c.title}
                    </a>
                  ) : (
                    c.title
                  )}{' '}
                  {t('by')} {c.author} ({c.license})
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      {level === 'systems' && <span className="note">{t('schematicNote')}</span>}
    </div>
  )
}

/** A short reminder of how to move the camera. It fades once the learner starts, or after a few seconds. */
export function ControlsHint() {
  const t = useT()
  const exploring = useUi((s) => s.phase === 'explore')
  const inspecting = useStore((s) => !!s.selected)
  const [state, setState] = useState<'waiting' | 'shown' | 'done'>('waiting')

  useEffect(() => {
    if (!exploring || state !== 'waiting') return
    // Let the opening camera move finish before asking for attention.
    const id = window.setTimeout(() => setState('shown'), presentation.showIntro ? 1500 : 600)
    return () => window.clearTimeout(id)
  }, [exploring, state])

  useEffect(() => {
    if (state !== 'shown') return
    const done = () => setState('done')
    const used = (e: Event) => (e.target as Element | null)?.tagName === 'CANVAS' && done()
    const id = window.setTimeout(done, 6000)
    window.addEventListener('pointerdown', used)
    window.addEventListener('wheel', used, { passive: true })
    return () => {
      window.clearTimeout(id)
      window.removeEventListener('pointerdown', used)
      window.removeEventListener('wheel', used)
    }
  }, [state])

  if (state === 'done' || inspecting) return null
  return (
    <div className="controls-hint" data-shown={state === 'shown'} aria-hidden={state !== 'shown'}>
      <span>
        <Icon name="rotate" size={16} />
        {t('hintRotate')}
      </span>
      <span>
        <Icon name="zoom" size={16} />
        {deviceIsTouch ? t('hintZoomTouch') : t('hintZoom')}
      </span>
      <span>
        <Icon name="move" size={16} />
        {deviceIsTouch ? t('hintPanTouch') : t('hintPan')}
      </span>
    </div>
  )
}

/** Desktop: small tabs on the edges of the 3D view that fold the side columns away, for a bigger view when presenting. */
export function PanelHandles() {
  const t = useT()
  const sideOpen = useUi((s) => s.sideOpen)
  const panelOpen = useUi((s) => s.panelOpen)
  const toggleSide = useUi((s) => s.toggleSide)
  const togglePanel = useUi((s) => s.togglePanel)
  return (
    <>
      <button className="handle start desktop-only" onClick={toggleSide} aria-expanded={sideOpen} aria-label={sideOpen ? t('hideList') : t('showList')} title={sideOpen ? t('hideList') : t('showList')}>
        <Icon name={sideOpen ? 'chevronLeft' : 'chevronRight'} size={14} className="flip-rtl" />
      </button>
      <button className="handle end desktop-only" onClick={togglePanel} aria-expanded={panelOpen} aria-label={panelOpen ? t('hideDetails') : t('showDetails')} title={panelOpen ? t('hideDetails') : t('showDetails')}>
        <Icon name={panelOpen ? 'chevronRight' : 'chevronLeft'} size={14} className="flip-rtl" />
      </button>
    </>
  )
}
