import { useEffect, useRef, useState } from 'react'
import { useProgress } from '@react-three/drei'
import { useSound } from '../audio/sound'
import type { Aircraft } from '../data/schema'
import { useL, useT } from '../i18n/useT'
import { useReducedMotion } from '../motion'
import { presentation } from '../presentation'
import { useModelWait } from '../scene/modelLoad'
import { useStore } from '../store'
import { Icon, PlaneMark } from './icons'
import { Equaliser } from './SoundControl'
import { LangButton } from './Toolbar'
import { useUi } from './uiStore'


/**
 * An aircraft's title card: its name over the live 3D view, and one button to
 * begin. Two modes (see uiStore):
 *  - 'gate', the first screen of a visit: shows who the demo is for and waits
 *    for Start, which also starts the sound (browsers only allow audio after a click);
 *  - 'arrival', when opened from the fleet: no dedication, and once the model is
 *    in it continues by itself (the Start button fills like a countdown).
 *
 * It lets vertical swipes through (touch-action: pan-y), so on a phone a page
 * that embeds the viewer can still be scrolled past it.
 */
export function Intro({ aircraft }: { aircraft: Aircraft }) {
  const reducedMotion = useReducedMotion()
  const t = useT()
  const L = useL()
  const phase = useUi((s) => s.phase)
  const mode = useUi((s) => s.introMode)
  const enter = useUi((s) => s.enter)
  const modelIn = useStore((s) => s.sceneVersion > 0)
  const { active, progress } = useProgress()
  // The model's own download is followed from the tap in the hangar, and its wait lasts until it is drawn.
  const model = useModelWait(aircraft.model === 'placeholder' ? null : import.meta.env.BASE_URL + aircraft.model)
  const sound = useSound((s) => s.enabled)
  const toggleSound = useSound((s) => s.toggle)
  const ready = modelIn && !active && !model.waiting
  const leaving = phase === 'explore'
  const [gone, setGone] = useState(false)
  const startBtn = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (ready) startBtn.current?.focus({ preventScroll: true })
  }, [ready])

  useEffect(() => {
    if (!leaving) return
    const id = window.setTimeout(() => setGone(true), reducedMotion ? 0 : 1000)
    return () => window.clearTimeout(id)
  }, [leaving, reducedMotion])

  // Arriving from the fleet: carry on by itself shortly after the model is in.
  const arrival = mode === 'arrival'
  useEffect(() => {
    if (!ready || !arrival || leaving) return
    const id = window.setTimeout(enter, reducedMotion ? 500 : 1700)
    return () => window.clearTimeout(id)
  }, [ready, arrival, leaving, enter, reducedMotion])

  if (gone) return null

  const start = () => {
    useSound.getState().unlock()
    enter()
  }
  const figures = (aircraft.highlights ?? []).slice(0, 4)

  return (
    <div
      className="intro"
      data-ready={ready}
      data-leaving={leaving}
      data-mode={mode}
      aria-hidden={leaving}
      onClick={arrival && ready && !leaving ? (e) => !(e.target as HTMLElement).closest('button') && start() : undefined}
    >
      <div className="intro-curtain" />
      <div className="intro-shade" />

      <header className="intro-top">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <PlaneMark />
          </span>
          <span className="brand-text">
            <strong>{t('appTitle')}</strong>
            <small>{t('appTagline')}</small>
          </span>
        </div>
        <div className="intro-actions">
          <button className="chip" aria-pressed={sound} onClick={toggleSound}>
            {sound ? <Equaliser playing /> : <Icon name="mute" size={16} />}
            <span>{sound ? t('soundOn') : t('soundOff')}</span>
          </button>
          <LangButton />
        </div>
      </header>

      <div className="intro-body">
        {presentation.client && !arrival && (
          <div className="intro-for">
            <span className="if-label">{t('gatePreview')}</span>
            <strong className="if-name">
              <bdi>{L(presentation.client)}</bdi>
            </strong>
          </div>
        )}

        <div className="intro-main">
          {aircraft.manufacturer && <span className="intro-maker">{L(aircraft.manufacturer)}</span>}
          {aircraft.family && arrival && <span className="intro-family">{L(aircraft.family)}</span>}
          <h1 className="intro-name" dir="ltr">
            {aircraft.designation ?? L(aircraft.name)}
          </h1>
          {aircraft.tagline && <p className="intro-tag">{L(aircraft.tagline)}</p>}

          {figures.length > 0 && (
            <dl className="intro-figures">
              {figures.map((f, i) => (
                <div key={i}>
                  <dd>
                    <bdi>{L(f.value)}</bdi>
                  </dd>
                  <dt>{L(f.label)}</dt>
                </div>
              ))}
            </dl>
          )}

          <div className="intro-cta">
            {ready ? (
              <button ref={startBtn} className="btn-start" onClick={start}>
                <span>{t('start')}</span>
                <Icon name="arrowRight" size={18} className="flip-rtl" />
              </button>
            ) : (
              <div className="intro-loading" role="status">
                <div className="loading-bar">
                  <span style={{ width: `${Math.max(6, modelIn ? 100 : aircraft.model === 'placeholder' ? Math.round(progress * 0.9) : model.progress)}%` }} />
                </div>
                <p>{t('loading')}</p>
              </div>
            )}
          </div>
          <p className="intro-hint">{arrival ? t('arrivalSkip') : t('introHint')}</p>
        </div>
      </div>
    </div>
  )
}
