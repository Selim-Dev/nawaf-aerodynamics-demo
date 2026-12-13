/// <reference lib="dom" />
/**
 * Screenshots of the running dev server, for visual checks (dev tool).
 * Reuses one muted, headless page. CHROME_PATH can point to chrome-headless-shell.
 *
 *   npm run dev                       # in another terminal (http://localhost:5173)
 *   npm run shoot -- b737-review '/?review=/assets-src/b737/source.glb'
 *   npm run shoot -- name1 'path1' name2 'path2' --size 1600x1000 --wait 1500 --phone --ar
 *
 * Options:
 *   --size WxH     viewport (default 1600x1000); --phone is 390x844 at 3x, touch
 *   --wait ms      extra settle time after the page reports ready (default 1200)
 *   --base url     dev server address (default http://localhost:5173)
 *   --out dir      output folder (default .screenshots)
 *   --transparent  keep the page background transparent (for posters)
 *
 * Interactions: after the path, steps separated by " :: " run before the shot:
 *   click=<css>  hover=<css>  key=<key>  text=<text> (insert into focused field)
 *   wait=<ms>  eval=<js>  ready (wait for data-ready again)
 *   drag=x0,y0,x1,y1[,right]   drag the mouse (left button orbits the 3D view, right pans)
 *   wheel=dy[,x,y]             scroll at a point (negative dy zooms in)
 * A path that is only steps (":: key=ArrowRight") stays on the current page,
 * so a sequence of shots can walk through an interaction:
 *   npm run shoot -- fleet '/?intro=0#/' next ':: key=ArrowRight :: wait=2500'
 *
 * "Ready" means: the review sheet printed its stats, or the app set
 * document.documentElement.dataset.ready = "1" (see Root.tsx), or 20 s passed.
 * Output: <out>/<name>.png; the paths are printed for the Read tool.
 */
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'

const argv = process.argv.slice(2)
const flags = new Map<string, string | true>()
const shots: [string, string][] = []
for (let i = 0; i < argv.length; i++) {
  const a = argv[i]
  if (a.startsWith('--')) {
    const next = argv[i + 1]
    if (next !== undefined && !next.startsWith('--') && ['--size', '--wait', '--base', '--out'].includes(a)) {
      flags.set(a, next)
      i++
    } else flags.set(a, true)
  } else {
    shots.push([a, argv[i + 1]])
    i++
  }
}
if (!shots.length || shots.some(([, p]) => !p)) {
  console.error("usage: npm run shoot -- <name> '<path>' [<name> '<path>' ...] [--size WxH] [--phone] [--ar] [--wait ms]")
  process.exit(1)
}

const root = resolve(import.meta.dirname, '..')
const base = String(flags.get('--base') ?? 'http://localhost:5173')
const out = resolve(root, String(flags.get('--out') ?? '.screenshots'))
const phone = flags.has('--phone')
const [w, h] = String(flags.get('--size') ?? (phone ? '390x844' : '1600x1000')).split('x').map(Number)
const settle = Number(flags.get('--wait') ?? 1200)
mkdirSync(out, { recursive: true })

async function launchCaptureBrowser() {
  const options = {
    headless: true,
    args: ['--mute-audio', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'],
  }
  if (process.env.CHROME_PATH) return chromium.launch({ ...options, executablePath: process.env.CHROME_PATH })
  try {
    return await chromium.launch(options)
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes("Executable doesn't exist")) throw error
    return chromium.launch({ ...options, channel: 'chrome' })
  }
}
await using browser = await launchCaptureBrowser()
const context = await browser.newContext({
  viewport: { width: w, height: h },
  deviceScaleFactor: phone ? 3 : 1,
  hasTouch: phone,
  isMobile: phone,
  locale: flags.has('--ar') ? 'ar' : 'en-US',
  reducedMotion: flags.has('--reduced-motion') ? 'reduce' : 'no-preference',
})
const page = await context.newPage()
page.on('pageerror', (e) => console.error('  page error:', e.message))
page.on('console', (m) => {
  if ((m.type() === 'error' || m.type() === 'warning') && !m.text().includes('THREE.Clock')) console.error(`  console.${m.type()}:`, m.text().slice(0, 300))
})

async function waitReady(name: string) {
  await page
    .waitForFunction(
      () => {
        const stats = document.getElementById('review-stats')?.textContent ?? ''
        return (stats && !stats.startsWith('loading')) || document.documentElement.dataset.ready === '1'
      },
      undefined,
      { timeout: 20000 },
    )
    .catch(() => console.error(`  (${name}: not ready after 20 s, shooting anyway)`))
}

for (const [name, spec] of shots) {
  const [path, ...steps] = spec.split('::').map((x) => x.trim())
  const t0 = Date.now()
  if (path) {
    const url = new URL(path, base)
    url.searchParams.set('sound', '0')
    // Navigating to the same hash URL can leave the previous scene or dialog open.
    if (url.href === page.url()) await page.reload({ waitUntil: 'load' })
    else await page.goto(url.href, { waitUntil: 'load' })
    await waitReady(name)
  }
  for (const step of steps) {
    const eq = step.indexOf('=')
    const [op, arg] = eq < 0 ? [step, ''] : [step.slice(0, eq), step.slice(eq + 1)]
    try {
      if (op === 'click') await page.click(arg, { timeout: 5000 })
      else if (op === 'hover') await page.hover(arg, { timeout: 5000 })
      else if (op === 'key') await page.keyboard.press(arg)
      else if (op === 'text') await page.keyboard.insertText(arg)
      else if (op === 'wait') await page.waitForTimeout(Number(arg))
      else if (op === 'eval') console.log(`  ${name} eval:`, JSON.stringify(await page.evaluate(arg)))
      else if (op === 'drag') {
        const [x0, y0, x1, y1, btn] = arg.split(',')
        const button = btn === 'right' ? 'right' : 'left'
        await page.mouse.move(Number(x0), Number(y0))
        await page.mouse.down({ button })
        await page.mouse.move(Number(x1), Number(y1), { steps: 24 })
        await page.mouse.up({ button })
      } else if (op === 'wheel') {
        const [dy, x, y] = arg.split(',').map(Number)
        await page.mouse.move(Number.isFinite(x) ? x : w / 2, Number.isFinite(y) ? y : h / 2)
        for (let k = 0; k < 6; k++) await page.mouse.wheel(0, dy / 6)
      }
      else if (op === 'ready') {
        await page.evaluate(() => delete document.documentElement.dataset.ready)
        await waitReady(name)
      } else console.error(`  unknown step "${step}"`)
    } catch (e) {
      console.error(`  ${name}: step "${step}" failed: ${(e as Error).message.split('\n')[0]}`)
    }
  }
  await page.waitForTimeout(settle)
  const file = join(out, `${name}.png`)
  await page.screenshot({ path: file, omitBackground: flags.has('--transparent') })
  console.log(`${file}  (${((Date.now() - t0) / 1000).toFixed(1)} s)`)
}
