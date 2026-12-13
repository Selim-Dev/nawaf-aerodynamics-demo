/**
 * The app shell: the fleet page at "#/", an aircraft's explorer at "#/<id>".
 * Both are loaded on demand, so the first screen downloads only what it shows.
 *
 * The music and sound engine live for the whole visit, so moving between the
 * fleet and an aircraft never interrupts them.
 */
import { Component, lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react'
import { preload } from 'react-dom'
import { initSoundscape } from './audio/sound'
import { findAircraft, loadAircraftData, type AircraftData } from './data/aircraft'
import type { Aircraft } from './data/schema'
import { loadedExplorer, loadedTitleCard, loadExplorer, loadTitleCard, withOutcome } from './explorerCode'
import { useT } from './i18n/useT'
import { presentation } from './presentation'
import { beforeRoute, useRoute } from './router'
import { awaitModel, endWait, useModelLoad, useModelWait } from './scene/modelLoad'
import { modelRequestUrl, requestedModels } from './scene/modelRequests'
import { useStore } from './store'
import { HelpSheet } from './ui/HelpSheet'
import { LoadingBar } from './ui/LoadingBar'
import { useUi } from './ui/uiStore'

const Landing = lazy(() => import('./landing/Landing'))
const Explorer = lazy(loadExplorer)
const Intro = lazy(loadTitleCard)

// Runs before React renders the next page: the explorer starts clean for the aircraft being opened,
// with a title card that passes by itself (the visit's opening screen has already been shown).
beforeRoute((next) => {
  if (next.name !== 'aircraft') return
  useStore.getState().openAircraft(next.id)
  useUi.getState().beginAircraft('arrival')
})

/**
 * Something to look at while a page's code and data arrive. Quiet at first, so a fast load never flashes;
 * opened from the hangar, the aircraft's loading bar is already up there and carries straight on (`model`).
 */
function PageLoading({ app = false, model }: { app?: boolean; model?: string }) {
  const t = useT()
  const [step, setStep] = useState(model ? 1 : 0)
  const { progress } = useModelWait(model ?? null)
  useEffect(() => {
    const timers = [window.setTimeout(() => setStep(1), 350), window.setTimeout(() => setStep(2), 8000)]
    return () => timers.forEach(window.clearTimeout)
  }, [])
  return <div className={app ? 'app app-loading' : 'boot'}>
    {model ? <LoadingBar progress={progress} slow={step > 1} /> :
      step > 0 && <div className="page-loading" role="status"><span className="spinner" aria-hidden="true" /><p>{t(step > 1 ? 'loadingSlow' : 'loading')}</p></div>}
  </div>
}

/** A missing file or a lost connection stops one aircraft only: try it again, or go back to the fleet. */
class AircraftBoundary extends Component<{ children: ReactNode; retry: () => void }, { error: unknown }> {
  state = { error: null }
  static getDerivedStateFromError(error: unknown) { return { error: error ?? new Error() } }
  render() { return this.state.error ? <AircraftFailed error={this.state.error} retry={this.props.retry} /> : this.props.children }
}

/** Says what went wrong: no 3D graphics, a file that did not arrive, or anything else. */
function AircraftFailed({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useT()
  const message = error instanceof Error ? error.message : String(error)
  const [title, body] = /webgl/i.test(message) ? ['graphicsFailedTitle', 'graphicsFailedBody'] as const :
    /fetch|load|network|import/i.test(message) ? ['loadFailedTitle', 'loadFailedBody'] as const : ['crashTitle', 'crashBody'] as const
  return <main className="viewer-recovery">
    <section role="alert">
      <h1>{t(title)}</h1>
      <p>{t(body)}</p>
      <div className="recovery-actions">
        <button className="btn-primary" onClick={retry}>{t('tryAgain')}</button>
        <a className="chip" href="#/">{t('backToFleet')}</a>
      </div>
    </section>
  </main>
}

/**
 * One aircraft. The data request is made here, above the part that waits for it: made inside, a
 * failed request would start a new one on every try to draw, without end.
 */
function AircraftPage({ aircraft, attempt, again }: { aircraft: Aircraft; attempt: number; again: () => void }) {
  // Start the selected model alongside its lesson data. FileLoader uses a CORS
  // fetch with same-origin credentials, so it can consume this exact response.
  const url = import.meta.env.BASE_URL + aircraft.model
  const glb = aircraft.model !== 'placeholder'
  if (glb && !requestedModels.has(url)) {
    preload(modelRequestUrl(url), { as: 'fetch', crossOrigin: 'anonymous', fetchPriority: 'high' })
  }
  // The loading screens wait for the model until the explorer has drawn it (scene/modelLoad.ts).
  // Opened from the hangar, that wait began with the tap on Explore.
  const [fromHangar] = useState(() => glb && useModelLoad.getState().awaited === url)
  useLayoutEffect(() => {
    if (!glb) return
    awaitModel(url)
    return () => endWait(url)
  }, [glb, url])
  const dataFailed = useRef(false)
  const source = useMemo(() => {
    const request = withOutcome(loadAircraftData(aircraft.id))
    request.catch(() => { dataFailed.current = true }) // Shown by the boundary below.
    return request
  }, [aircraft.id])
  // Opened from the hangar, the explorer's code and lessons are usually in already: then it renders at once.
  const [Page] = useState<ComponentType<{ source: Promise<AircraftData> }>>(() => loadedExplorer() ?? Explorer)
  const [Card] = useState<ComponentType<{ aircraft: Aircraft }>>(() => loadedTitleCard() ?? Intro)
  // Data can be asked for again in place. The browser remembers a failed model or program file, so those need the page afresh.
  // Offline, stay on this page: a reload would leave the visitor with the browser's own error.
  const retry = () => (!navigator.onLine || (dataFailed.current && attempt === 0) ? again() : window.location.reload())
  return <AircraftBoundary retry={retry}>
    <Suspense fallback={<PageLoading app model={fromHangar ? url : undefined} />}>
      <Page source={source} />
    </Suspense>
    {presentation.showIntro && <Suspense fallback={null}><Card aircraft={aircraft} /></Suspense>}
  </AircraftBoundary>
}

export default function Root() {
  const route = useRoute()
  const [attempt, setAttempt] = useState(0)
  const lang = useStore((s) => s.lang)

  useEffect(() => initSoundscape(), [])
  useEffect(() => {
    document.documentElement.lang = lang
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
  }, [lang])

  if (route.name === 'fleet')
    return (
      <>
        <Suspense fallback={<PageLoading />}>
          <Landing />
        </Suspense>
        <HelpSheet />
      </>
    )

  const aircraft = findAircraft(route.id)!
  return (
    <>
      <AircraftPage key={route.id + '/' + attempt} aircraft={aircraft} attempt={attempt} again={() => setAttempt(attempt + 1)} />
      <HelpSheet />
    </>
  )
}
