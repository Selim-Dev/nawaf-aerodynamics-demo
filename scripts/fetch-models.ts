/**
 * Downloads the third-party source models listed in scripts/model-sources.json
 * into assets-src/<id>/ (git-ignored). Every URL is pinned to a commit; the
 * sha256 of each file is checked when the manifest records one, and printed
 * when it does not, so a new entry can be locked after its first download.
 *
 *   npm run fetch-models            # everything
 *   npm run fetch-models -- b777    # one or more ids
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

interface SourceFile {
  path: string
  url?: string
  sha256?: string
}
interface Source {
  title: string
  base?: string
  files: SourceFile[]
}

const root = resolve(import.meta.dirname, '..')
const manifest = JSON.parse(readFileSync(join(root, 'scripts/model-sources.json'), 'utf8')) as { models: Record<string, Source> }
const wanted = process.argv.slice(2)
const ids = wanted.length ? wanted : Object.keys(manifest.models)
let failed = 0

for (const id of ids) {
  const src = manifest.models[id]
  if (!src) {
    console.error(`unknown model id "${id}"`)
    failed++
    continue
  }
  console.log(`\n${id}: ${src.title}`)
  for (const f of src.files) {
    const url = f.url ?? (src.base ? src.base + f.path : undefined)
    if (!url) throw new Error(`${id}/${f.path}: no url and no base`)
    const out = join(root, 'assets-src', id, f.path)
    let buf: Buffer
    if (existsSync(out)) buf = readFileSync(out)
    else {
      const res = await fetch(url)
      if (!res.ok) {
        console.error(`  ✗ ${f.path}: HTTP ${res.status}`)
        failed++
        continue
      }
      buf = Buffer.from(await res.arrayBuffer())
      mkdirSync(dirname(out), { recursive: true })
      writeFileSync(out, buf)
    }
    const hash = createHash('sha256').update(buf).digest('hex')
    if (f.sha256 && f.sha256 !== hash) {
      console.error(`  ✗ ${f.path}: sha256 ${hash} does not match the manifest`)
      failed++
    } else console.log(`  ✓ ${f.path}  ${(buf.length / 1e6).toFixed(2)} MB${f.sha256 ? '' : `  sha256 ${hash}`}`)
  }
}
process.exit(failed ? 1 : 0)
