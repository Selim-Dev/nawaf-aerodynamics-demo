import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// The fleet labels need two numbers. Reading the catalogues here keeps the
// lesson text, figure metadata and system geometry out of a hangar visit.
const fleetCounts: Plugin = {
  name: 'fleet-lesson-counts',
  enforce: 'pre',
  transform(source, id) {
    if (!/\/src\/data\/aircraft\/[^/]+\/aircraft\.json$/.test(id)) return
    const catalogue = (name: string) => {
      const file = join(dirname(id), name + '.json')
      this.addWatchFile(file)
      return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
    }
    const manifest = JSON.parse(source)
    const systems: { components?: unknown[]; routes?: unknown[] }[] = catalogue('systems').systems ?? []
    manifest.lessonCounts = {
      parts: catalogue('parts').parts?.length ?? 0,
      systems: systems.filter(s => s.components?.length || s.routes?.length).length,
    }
    return { code: JSON.stringify(manifest), map: null }
  },
  hotUpdate({ file, modules }) {
    if (!/\/src\/data\/aircraft\/[^/]+\/(?:parts|systems)\.json$/.test(file)) return
    const manifests = this.environment.moduleGraph.getModulesByFile(join(dirname(file), 'aircraft.json'))
    if (manifests) return [...new Set([...modules, ...manifests])]
  },
}

// The aircraft catalogues are fetched as JSON files (src/data/aircraft/index.ts): ship them without
// the indentation that keeps them readable in the repository.
const compactJson: Plugin = {
  name: 'compact-json-assets',
  apply: 'build',
  generateBundle(_, bundle) {
    for (const file of Object.values(bundle)) {
      if (file.type !== 'asset' || !file.fileName.endsWith('.json')) continue
      const text = typeof file.source === 'string' ? file.source : new TextDecoder().decode(file.source)
      file.source = JSON.stringify(JSON.parse(text))
    }
  },
}

// Static hosts do not consistently compress GLB responses. Keep the normal
// models available for clients without streaming decompression.
const packedModels: Plugin = {
  name: 'packed-aircraft-models',
  apply: 'build',
  enforce: 'pre',
  transform(source, id) {
    if (!/\/src\/data\/aircraft\/[^/]+\/aircraft\.json$/.test(id)) return
    const { model, draft } = JSON.parse(source)
    if (draft || !/^aircraft\/[\w-]+\/model\.glb$/.test(model)) return
    const file = join('public', model)
    this.addWatchFile(file)
    this.emitFile({ type: 'asset', fileName: model + '.packed', source: gzipSync(readFileSync(file)) })
  },
}

// base './' keeps every asset URL relative, so the build works from any
// sub-path and inside an iframe on the client's existing site.
export default defineConfig({
  base: './',
  plugins: [fleetCounts, compactJson, packedModels, react()],
  server: { host: true },
  preview: { host: true },
  // three.js alone is ~650 kB minified; one ~390 kB gzipped bundle is expected for a 3D page.
  build: { chunkSizeWarningLimit: 1600 },
})
