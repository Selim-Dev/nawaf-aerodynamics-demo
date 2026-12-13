// Shared by the lightweight route shell and the GLB loader.
export const requestedModels = new Set<string>()

/** The route preload and GLTF loader must request the same representation. */
export function modelRequestUrl(url: string) {
  if (!import.meta.env.PROD || typeof DecompressionStream === 'undefined') return url
  return url.replace(/(\/aircraft\/[\w-]+\/model\.glb)(?=\?|$)/, '$1.packed')
}
