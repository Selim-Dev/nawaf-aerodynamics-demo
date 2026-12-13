/**
 * A330-900 wing joints and flap-track fairings. Every line comes from the plan view on p.66 of
 * "A330 Aircraft Characteristics" (Dec 01/25, 2-2-0, vector drawing): the x and z pairs below are read
 * from it in metres. The model's trailing edge differs a little from the drawing, so a point keeps
 * its share of the local chord.
 */
import * as THREE from 'three'
import { readFileSync } from 'node:fs'
import { fitWingStation, wingSpanFits } from './registerWingSpan.ts'
import { Collector, V, curve, edgeLens, lerp, loft, material, paint, seam, smooth, type Cast } from './detailAirbusKit.ts'

type XZ = [number, number]

/** AC330 p.186, items 1/2 and 9. The two selectable regions share one
 * window. The left side uses the unlit optics in Cheban's F-WTTN photo.
 * The right side carries a schematic pair until its installation is sourced. */
export function a330TipWindow(
  surface: Parameters<typeof edgeLens>[0], xFrom: number, xTo: number, span: number, side: number,
  add: (id: string, geometry: THREE.BufferGeometry, material: THREE.Material) => void,
) {
  const stations = [27, 40, 90, 150, 211, 246, 289, 319, 339, 344]
  const upper = [77, 65, 54, 44, 36, 39, 50, 61, 76, 88]
  const lower = [91, 129, 135, 137, 136, 133, 124, 114, 103, 91]
  const top = curve(stations.map((x, i) => [x, upper[i]]))
  const bottom = curve(stations.map((x, i) => [x, lower[i]]))
  const px = (f: number) => 27 + 317 * f
  const window = new THREE.MeshPhysicalMaterial({ name: 'port-tip-window-photo', color: '#ffffff',
    roughness: 0.82, metalness: 0, clearcoat: 0 })
  if (side > 0) window.userData.image = { mimeType: 'image/webp', data: readFileSync(new URL(
    '../../public/aircraft/a330/figures/neo1-wingtip-window.webp', import.meta.url)) }
  for (const [index, id] of ['nav', 'strobe'].entries()) {
    const geom = edgeLens(surface, xFrom, xTo, span, 0.23, 0.135, 0.003, {
      range: index ? [0.32, 1] : [0, 0.32],
      pixelX: f => px(f) / 366,
      edges: f => [top(px(f)) / 161, bottom(px(f)) / 161],
    })
    if (geom) add('light-' + id + (side > 0 ? '-left' : '-right'), geom, side > 0 ? window :
      material('starboard-' + id + '-optic', index ? '#9ba3a5' : '#528571', 0.24, 0.26))
  }
}
// Drawing: leading edge and trailing edge of the left wing.
const acLE = curve([[3.67, 23.02], [29.0, 39.05]].map(([z, x]) => [z, x] as XZ))
const acTE = curve([[3.08, 33.38], [8.47, 33.97], [9.27, 34.22], [13.97, 35.79], [23.76, 39.44], [28.61, 41.44]])
const FIT = wingSpanFits.a330
/** Delivered span station to the source's station (the span is registered after the details are merged). */
const src = (z: number) => fitWingStation(z, FIT, true)

/** Wing edges of the model at a delivered station. */
export function wingEdges(cast: Cast) {
  const yMid = (z: number) => lerp(4.35, 6.9, (Math.abs(z) - 3) / 27)
  const hit = (x: number, z: number) => {
    const h = cast(V(x, yMid(z) + 2.4, src(z)), V(0, -1, 0), 4.2)
    return h && Math.abs(h.point.y - yMid(z)) < 1.2 ? h : null
  }
  const cache = new Map<string, number>()
  const edge = (z: number, lead: boolean) => {
    const key = z.toFixed(3) + lead
    const known = cache.get(key)
    if (known !== undefined) return known
    const mid = (acLE(Math.abs(z)) + acTE(Math.abs(z))) / 2
    const step = lead ? -1 : 1
    let x = mid
    while (hit(x + step * 0.1, z) && Math.abs(x - mid) < 8) x += step * 0.1
    let a = x, b = x + step * 0.1
    for (let i = 0; i < 8; i++) { const m = (a + b) / 2; if (hit(m, z)) a = m; else b = m }
    cache.set(key, a)
    return a
  }
  return { le: (z: number) => edge(z, true), te: (z: number) => edge(z, false), hit, yMid }
}
export type Edges = ReturnType<typeof wingEdges>
/** Drawing point to the model, at the same share of the chord. */
export const toModel = (e: Edges) => ([x, z]: XZ): XZ => {
  const f = (x - acLE(z)) / (acTE(z) - acLE(z))
  return [lerp(e.le(z), e.te(z), f), z]
}

// Drawing: control surface outlines (convex, x aft, z outboard).
export const SURFACES: Record<'flaps' | 'spoilers' | 'ailerons', XZ[][]> = {
  flaps: [
    [[32.5, 3.2], [33.38, 3.2], [33.97, 8.47], [34.22, 9.25], [33.19, 9.25]],
    [[33.19, 9.27], [34.22, 9.27], [37.91, 19.67], [37.02, 19.65]],
  ],
  spoilers: [
    [[32.17, 5.34], [32.76, 5.36], [33.04, 7.92], [32.48, 7.92]],
    [[32.36, 9.25], [33.19, 9.25], [33.89, 11.15], [33.2, 11.42]],
    [[33.2, 11.42], [33.89, 11.15], [34.66, 13.22], [33.99, 13.46]],
    [[33.99, 13.46], [34.66, 13.22], [35.41, 15.26], [34.77, 15.49]],
    [[34.77, 15.49], [35.41, 15.26], [36.16, 17.32], [35.57, 17.54]],
    [[35.57, 17.54], [36.16, 17.32], [37.02, 19.65], [36.39, 19.65]],
  ],
  ailerons: [
    [[36.9, 20.24], [37.97, 19.8], [39.44, 23.76], [38.73, 24.07]],
    [[38.73, 24.07], [39.44, 23.76], [41.15, 27.99], [40.6, 27.99]],
  ],
}
const slatRear: XZ[][] = [[[24.48, 3.77], [27.21, 8.32]], [[28.24, 9.99], [39.45, 28.63]]]
const slatEnds: XZ[][] = [
  [[26.33, 8.89], [27.21, 8.32]], [[27.02, 9.98], [27.88, 9.72], [28.24, 9.99]], [[29.08, 13.25], [29.9, 12.74]], [[31.15, 16.5], [31.87, 16.03]],
  [[32.98, 19.41], [33.64, 18.97]], [[35.39, 23.21], [35.97, 22.84]], [[37.28, 26.19], [37.78, 25.86]], [[39.02, 28.88], [39.45, 28.63]],
]

/** Delivered outlines with the height of the upper skin, for mapping.json. */
export function surfaceOutlines(cast: Cast) {
  const e = wingEdges(cast), map = toModel(e)
  return Object.fromEntries(Object.entries(SURFACES).map(([k, list]) => [k, list.map((poly) => poly.map(map).map(([x, z]) => {
    const q = Math.min(x, e.te(z) - 0.03)
    const h = cast(V(q, e.yMid(z) + 2.4, src(z)), V(0, -1, 0), 4.2)
    return [x, h?.point.y ?? e.yMid(z), z]
  }))]))
}

export function buildA330Wing(out: Collector, cast: Cast) {
  const e = wingEdges(cast)
  const map = toModel(e)
  const joint = material('panel-joint', '#4b5157', 0.7, 0.05)
  const draw = (name: string, pts: XZ[], o: { closed?: boolean; under?: boolean; over?: boolean; width?: number; step?: number } = {}) => {
    for (const side of [1, -1] as const) {
      // Sample along the drawn line first: the chord share is not linear between far points.
      const list: XZ[] = []
      const line = o.closed ? [...pts, pts[0]] : pts
      for (let i = 0; i + 1 < line.length; i++) {
        const n = Math.max(1, Math.ceil(Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]) / 0.5))
        for (let k = 0; k < n; k++) list.push([lerp(line[i][0], line[i + 1][0], k / n), lerp(line[i][1], line[i + 1][1], k / n)])
      }
      list.push(line[line.length - 1])
      const path = list.map(map).map(([x, z]) => {
        // A hair inside the edges, so rays still meet the skin.
        const q = Math.min(Math.max(x, e.le(z) + 0.02), e.te(z) - 0.012)
        return V(q, e.yMid(z), side * src(z))
      })
      const opts = { width: o.width ?? 0.016, step: o.step ?? 0.12, lift: 0.004, far: 4.2, keep: (p: THREE.Vector3) => Math.abs(p.y - e.yMid(p.z)) < 1.25 }
      if (o.over ?? true) { const g = seam(cast, path.map((p) => p.clone().add(V(0, 2.4, 0))), () => V(0, -1, 0), opts); if (g) out.add(name, g, joint) }
      if (o.under) { const g = seam(cast, path.map((p) => p.clone().add(V(0, -2.2, 0))), () => V(0, 1, 0), opts); if (g) out.add(name, g, joint) }
    }
  }
  for (const l of slatRear) draw('fit-wing-joints', l)
  // Short steps: these lines run round the curved leading edge.
  for (const l of slatEnds) draw('fit-wing-joints', l, { step: 0.02 })
  for (const s of SURFACES.spoilers) draw('fit-wing-joints', s, { closed: true, width: 0.013 })
  // Flap ends and the line where the flap leaves the spoilers.
  draw('fit-wing-joints', [[32.5, 3.2], [33.19, 9.25]])
  draw('fit-wing-joints', [[33.19, 9.25], [34.2, 9.26]], { under: true })
  draw('fit-wing-joints', [[37.02, 19.65], [37.89, 19.67]], { under: true })
  for (const a of SURFACES.ailerons) draw('fit-wing-joints', [a[1], a[0], a[3], a[2]], { under: true })

  // ---- Flap-track fairings: span stations and lengths from the plan (tips 35.19, 36.05, 37.17 and 38.44 m aft,
  // about 1.3 m behind the trailing edge) and the side view on p.65 (pointed nose, deep belly, blunt tail).
  const fairings: { z: number; length: number; aft: number; depth: number }[] = [
    { z: 7.46, length: 5.1, aft: 1.3, depth: 0.62 },
    { z: 10.88, length: 5.5, aft: 1.25, depth: 0.62 },
    { z: 14.21, length: 5.5, aft: 1.24, depth: 0.6 },
    { z: 17.65, length: 5.4, aft: 1.2, depth: 0.56 },
  ]
  fairings.forEach((f) => {
    for (const side of [1, -1] as const) {
      const z = side * f.z
      const te = e.te(f.z), x0 = te + f.aft - f.length, x1 = te + f.aft
      const under = (x: number) => cast(V(x, e.yMid(f.z) - 2.3, src(z)), V(0, 1, 0), 4)?.point.y ?? null
      const yTE = under(te - 0.03) ?? e.yMid(f.z)
      const top = (x: number) => (x < te - 0.02 ? (under(x) ?? yTE) + 0.05 : lerp(yTE + 0.02, yTE - f.depth * 0.42, Math.pow(Math.max(0, x - te) / f.aft, 1.2)))
      const belly = smooth([[0, 0], [0.06, 0.11], [0.16, 0.36], [0.32, 0.72], [0.5, 0.95], [0.64, 1], [0.78, 0.96], [0.9, 0.86], [0.97, 0.78], [1, 0.7]])
      const base = (x: number) => { const t = (x - x0) / f.length; const u = x < te - 0.02 ? under(x) ?? yTE : yTE; return u - f.depth * belly(t) }
      const half = smooth([[0, 0.015], [0.1, 0.1], [0.25, 0.2], [0.45, 0.262], [0.65, 0.268], [0.82, 0.215], [0.93, 0.125], [1, 0.03]])
      const rows: THREE.Vector3[][] = []
      const N = 34
      for (let i = 0; i <= N; i++) {
        const t = i / N, x = lerp(x0, x1, t)
        const yt = top(x), yb = Math.min(base(x), yt - 0.03), w = half(t)
        const ring: THREE.Vector3[] = []
        const M = 18
        for (let k = 0; k <= M; k++) {
          const a = Math.PI * (k / M)
          const cs = Math.cos(a), sn = Math.sin(a)
          // Vertical sides that round into the belly.
          const pz = Math.sign(cs) * Math.pow(Math.abs(cs), 0.62) * w
          const py = yt - (yt - yb) * Math.pow(sn, 0.62)
          ring.push(V(x, py, src(z + pz)))
        }
        rows.push(ring)
      }
      out.add('fit-flap-fairings', loft(rows, { capStart: true, capEnd: true }), paint('wing'))
    }
  })
}
