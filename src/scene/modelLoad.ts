/**
 * Where an aircraft's model is on its way to the screen, for the loading screens: how much of each
 * model file has arrived, and which model the visitor is waiting for. The wait starts with the tap on
 * Explore in the hangar (or with the aircraft page itself on a direct link) and ends when the model's
 * first frame has been drawn, so the loading screen also covers the moment the model is prepared for
 * picking and the first frame is drawn, after the download.
 *
 * The model loader reports to it (scene/gltf.ts). It holds plain values and loads no 3D code, so the
 * fleet page and the route shell can show it before the explorer's code has arrived.
 */
import { create } from 'zustand'

interface ModelFile {
  /** Share of the file received, 0–1 (0 while the size is unknown). */
  received: number
  /** Downloaded and decoded: what remains is building the scene and drawing it. */
  done: boolean
}

interface ModelLoad {
  files: Record<string, ModelFile>
  /** The model whose first frame the visitor is waiting for. */
  awaited: string | null
}

export const useModelLoad = create<ModelLoad>(() => ({ files: {}, awaited: null }))

function setFile(url: string, file: ModelFile) {
  const was = useModelLoad.getState().files[url]
  // Progress comes in small steps: a whole percent is enough for a progress bar.
  if (was && was.done === file.done && Math.floor(was.received * 100) === Math.floor(file.received * 100)) return
  useModelLoad.setState((s) => ({ files: { ...s.files, [url]: file } }))
}

/** Reports from the model loader. */
export const modelFile = {
  started: (url: string) => setFile(url, { received: 0, done: false }),
  progress: (url: string, loaded: number, total: number) => setFile(url, { received: total > 0 ? Math.min(1, loaded / total) : 0, done: false }),
  done: (url: string) => setFile(url, { received: 1, done: true }),
  /** A failed file is reported by the page that needs it; here it is forgotten, so a new try starts from zero. */
  failed: (url: string) => useModelLoad.setState((s) => {
    const files = { ...s.files }
    delete files[url]
    return { files }
  }),
}

/** From now until its first frame is drawn, the visitor waits for this model. */
export function awaitModel(url: string) {
  if (useModelLoad.getState().awaited !== url) useModelLoad.setState({ awaited: url })
}

/** The model's first frame is drawn, or the page that waited for it has closed. */
export function endWait(url: string) {
  if (useModelLoad.getState().awaited === url) useModelLoad.setState({ awaited: null })
}

/**
 * The wait for a model: whether it is still on, and its progress from 0 to 100. The download
 * fills 90% of the bar; the last tenth is the scene being prepared and drawn. A model already
 * loaded in this visit starts there.
 */
export function useModelWait(url: string | null) {
  const waiting = useModelLoad((s) => !!url && s.awaited === url)
  const progress = useModelLoad((s) => {
    const file = url ? s.files[url] : undefined
    return !file ? 0 : file.done ? 90 : Math.round(file.received * 90)
  })
  return { waiting, progress }
}
