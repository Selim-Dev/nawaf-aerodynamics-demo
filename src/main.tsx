import { Component, lazy, StrictMode, Suspense, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/noto-sans-arabic'
import '@fontsource-variable/outfit'
import './ui.css'
import Root from './Root'
import { useStore } from './store'

class ViewerLoadBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (!this.state.failed) return this.props.children
    const ar = useStore.getState().lang === 'ar'
    return <main className="viewer-recovery" dir={ar ? 'rtl' : 'ltr'}>
      <section role="alert">
        <h1>{ar ? 'تعذّر فتح العارض' : 'The viewer could not open'}</h1>
        <p>{ar ? 'أعد تحميل الصفحة لفتح الطائرة نفسها باستخدام ملفات العرض الحالية.' : 'Reload to open this aircraft with the current viewer files.'}</p>
        <button className="chip" onClick={() => window.location.reload()}>{ar ? 'إعادة التحميل' : 'Reload viewer'}</button>
      </section>
    </main>
  }
}

// An open tab may request a chunk from the preceding deployment. Retry the
// same route with the current entry point once; a persistent failure has a UI.
function reloadOnStaleAsset() {
  try {
    const key = 'aircraft-explorer.last-asset-reload'
    if (Date.now() - Number(sessionStorage.getItem(key)) < 30000) return
    sessionStorage.setItem(key, String(Date.now()))
    window.location.reload()
  } catch { /* Embeds may prohibit storage. The recovery button remains available. */ }
}

window.addEventListener('vite:preloadError', reloadOnStaleAsset)

// Dev-only model review sheet (?review=/assets-src/<id>/source.glb). The branch is a literal
// `false` in production builds, so the tool is dropped from the bundle entirely.
const devParams = new URLSearchParams(window.location.search)
const ModelReview = import.meta.env.DEV && devParams.has('review') ? lazy(() => import('./dev/ModelReview')) : null
// Dev-only studio poster of one aircraft (?poster=<id>), rendered by scripts/posters.ts.
const PosterStage = import.meta.env.DEV && devParams.has('poster') ? lazy(() => import('./dev/PosterStage')) : null

const root: ReturnType<typeof createRoot> = import.meta.hot?.data.viewerRoot ?? createRoot(document.getElementById('root')!)
if (import.meta.hot) {
  import.meta.hot.data.viewerRoot = root
  import.meta.hot.dispose(() => window.removeEventListener('vite:preloadError', reloadOnStaleAsset))
}

root.render(
  <StrictMode>
    {ModelReview || PosterStage ? (
      <Suspense fallback={null}>{ModelReview ? <ModelReview /> : PosterStage && <PosterStage />}</Suspense>
    ) : (
      <ViewerLoadBoundary><Root /></ViewerLoadBoundary>
    )}
  </StrictMode>,
)
