/**
 * Renders the studio posters of the fleet (dev tool): each aircraft's full
 * model on a transparent background, saved as public/aircraft/<id>/poster.webp
 * (640 × 360, WebP). The fleet page and the explorer's switcher show them.
 *
 *   npm run dev                       # in another terminal
 *   npm run posters                   # every aircraft
 *   npm run posters -- b787 aw139     # some
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const dataDir = join(root, 'src/data/aircraft')
const wanted = process.argv.slice(2)
const ids = readdirSync(dataDir, { withFileTypes: true })
  .filter((d) => d.isDirectory() && (!wanted.length || wanted.includes(d.name)))
  .map((d) => JSON.parse(readFileSync(join(dataDir, d.name, 'aircraft.json'), 'utf8')).id as string)

const tmp = join(root, '.screenshots/posters')
mkdirSync(tmp, { recursive: true })
const shots = ids.flatMap((id) => [`poster-${id}`, `/?poster=${id}`])
execFileSync('node', [join(root, 'scripts/shoot.ts'), ...shots, '--size', '1280x720', '--transparent', '--out', tmp, '--wait', '900'], { stdio: 'inherit' })
for (const id of ids) {
  const out = join(root, 'public/aircraft', id, 'poster.webp')
  execFileSync('cwebp', ['-quiet', '-q', '84', '-alpha_q', '92', '-m', '6', '-resize', '640', '360', join(tmp, `poster-${id}.png`), '-o', out])
  console.log(`${out}  ${(statSync(out).size / 1024).toFixed(0)} KB`)
}
