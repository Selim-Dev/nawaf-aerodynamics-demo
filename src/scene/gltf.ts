/**
 * One way to load the aircraft models everywhere (fleet page, explorer, dev pages):
 * meshopt geometry is decoded in Web Workers, so opening or switching an aircraft
 * does not freeze the page while megabytes of vertex data are unpacked.
 * useLoader caches by URL, so a model loaded on the fleet page opens instantly in the explorer.
 */
import { useGLTF } from '@react-three/drei'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'

MeshoptDecoder.useWorkers(Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 4) - 2)))

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const extend = (loader: any) => loader.setMeshoptDecoder(MeshoptDecoder)

export const useModel = (url: string) => useGLTF(url, false, false, extend)
export const preloadModel = (url: string) => useGLTF.preload(url, false, false, extend)
