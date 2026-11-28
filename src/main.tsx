import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/noto-sans-arabic'
import '@fontsource-variable/outfit'
import './ui.css'
import Root from './Root'

// Dev-only model review sheet (?review=/assets-src/<id>/source.glb). The branch is a literal
// `false` in production builds, so the tool is dropped from the bundle entirely.
const devParams = new URLSearchParams(window.location.search)
const ModelReview = import.meta.env.DEV && devParams.has('review') ? lazy(() => import('./dev/ModelReview')) : null
// Dev-only studio poster of one aircraft (?poster=<id>), rendered by scripts/posters.ts.
const PosterStage = import.meta.env.DEV && devParams.has('poster') ? lazy(() => import('./dev/PosterStage')) : null

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {ModelReview || PosterStage ? (
      <Suspense fallback={null}>{ModelReview ? <ModelReview /> : PosterStage && <PosterStage />}</Suspense>
    ) : (
      <Root />
    )}
  </StrictMode>,
)
