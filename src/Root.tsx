/**
 * The app shell: the fleet page at "#/", an aircraft's explorer at "#/<id>".
 * Both are loaded on demand, so the first screen downloads only what it shows.
 *
 * The music and sound engine live for the whole visit, so moving between the
 * fleet and an aircraft never interrupts them.
 */
import { lazy, Suspense, useEffect } from 'react'
import { useProgress } from '@react-three/drei'
import { initSoundscape } from './audio/sound'
import { findAircraft } from './data/aircraft'
import { presentation } from './presentation'
import { beforeRoute, useRoute } from './router'
import { useStore } from './store'
import { Intro } from './ui/Intro'
import { useUi } from './ui/uiStore'

const Landing = lazy(() => import('./landing/Landing'))
const Explorer = lazy(() => import('./App'))

// Runs before React renders the next page: the explorer starts clean for the aircraft being opened,
// with a title card that passes by itself (the visit's opening screen has already been shown).
beforeRoute((next) => {
  if (next.name !== 'aircraft') return
  useStore.getState().openAircraft(next.id)
  useUi.getState().beginAircraft('arrival')
})

/** Sets data-ready on <html> when the page is fully drawn (used by scripts/shoot.ts). */
function ExplorerReady() {
  const modelIn = useStore((s) => s.sceneVersion > 0)
  const { active } = useProgress()
  useEffect(() => {
    document.documentElement.dataset.ready = modelIn && !active ? '1' : '0'
  }, [modelIn, active])
  return null
}

export default function Root() {
  const route = useRoute()
  const lang = useStore((s) => s.lang)

  useEffect(() => initSoundscape(), [])
  useEffect(() => {
    document.documentElement.lang = lang
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
  }, [lang])

  if (route.name === 'fleet')
    return (
      <Suspense fallback={<div className="boot" />}>
        <Landing />
      </Suspense>
    )

  const aircraft = findAircraft(route.id)!
  return (
    <>
      <Suspense fallback={<div className="app app-loading" />}>
        <Explorer key={route.id} id={route.id} />
      </Suspense>
      {presentation.showIntro && <Intro key={route.id} aircraft={aircraft} />}
      <ExplorerReady />
    </>
  )
}
