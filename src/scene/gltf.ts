/**
 * One way to load the aircraft models everywhere (fleet page, explorer, dev pages):
 * meshopt geometry is decoded in Web Workers, so opening or switching an aircraft
 * does not freeze the page while megabytes of vertex data are unpacked.
 * useLoader caches by URL, so a model loaded on the fleet page opens instantly in the explorer.
 */
import { useGLTF } from '@react-three/drei'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { modelFile } from './modelLoad'
import { modelRequestUrl, requestedModels } from './modelRequests'

async function unpackModel(url: string, original: string) {
  const response = await fetch(url)
  if (!response.ok || !response.body) throw new Error(`Could not load ${url}`)
  const total = Number(response.headers.get('Content-Length'))
  let loaded = 0
  const progress = new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
    transform(chunk, controller) {
      loaded += chunk.byteLength
      modelFile.progress(original, loaded, total)
      controller.enqueue(chunk)
    },
  })
  const bytes = response.body.pipeThrough(progress).pipeThrough(new DecompressionStream('gzip'))
  return new Response(bytes).arrayBuffer()
}

MeshoptDecoder.useWorkers(Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 4) - 2)))

type Load = (url: string, onLoad: (data: unknown) => void, onProgress?: (event: ProgressEvent) => void, onError?: (error: unknown) => void) => void
const reporting = new WeakSet<object>()

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const extend = (loader: any) => {
  loader.setMeshoptDecoder(MeshoptDecoder)
  if (reporting.has(loader)) return
  reporting.add(loader)
  // Each file's download is reported to the loading screens (modelLoad.ts). Those of the fleet page and the
  // route shell are shown before this code has arrived, so they cannot listen to three.js's loading manager.
  const load: Load = loader.load
  loader.load = function (this: unknown, ...[url, onLoad, onProgress, onError]: Parameters<Load>) {
    modelFile.started(url)
    const complete = (data: unknown) => { modelFile.done(url); onLoad(data) }
    const failed = (error: unknown) => { modelFile.failed(url); onError?.(error) }
    const original = () => load.call(this, url, complete, (event) => {
      modelFile.progress(url, event.loaded, event.lengthComputable ? event.total : 0)
      onProgress?.(event)
    }, failed)
    const request = modelRequestUrl(url)
    if (request === url) return original()
    // A partial publish or a proxy without the packed asset can still serve the GLB.
    // A valid gzip stream may still contain a truncated GLB. Retry the
    // original once on either failure, without retrying a consumer callback.
    void unpackModel(request, url)
      .then(bytes => loader.parseAsync(bytes, url.slice(0, url.lastIndexOf('/') + 1)))
      .then(complete, original)
  }
}

export function useModel(url: string) {
  requestedModels.add(url)
  return useGLTF(url, false, false, extend)
}

export function preloadModel(url: string) {
  requestedModels.add(url)
  useGLTF.preload(url, false, false, extend)
}
