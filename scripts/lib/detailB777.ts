/**
 * 777-300ER with GE90-115B: engine cowls, fan and exhaust for close views.
 *
 * Sources: photographs of GE90-115B engines on 777-300ERs (Wikimedia Commons, looked at only:
 * Ariadacapo "GE90 on an AA B773 (2)/(3)", Maxime "GE90-115B (27958314752)", Wilfredor "GE90-115B (14825115484)",
 * "B-KQZ right engine 20251029"): 22 curved dark blades, black spinner with a white spiral, black ring at the
 * blades, plain metal lip, joint lines, oval panel on the left engine's inlet. The cowl outline, the blade count,
 * the joint stations and the exhaust are measured on the source model; the nacelle's length, width and height above
 * the ground follow Boeing's airport planning document (INLET, NACELLE).
 */
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { Node } from '@gltf-transform/core'
import { MeshoptSimplifier } from 'meshoptimizer'
import * as THREE from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { borderLoops, fittings, plate, revolveAt, sealBand, type SkinCast } from './detailBoeingParts.ts'
import { band, curve, fanBlades, finishes as F, measuredRadius, nodeSkin, paint, revolve, sheet, smoothProfile, spinner, vanes, type Add, type P3 } from './detailNacelle.ts'
import { frameMatrix, readDoc, worldMatrix } from './gltf.ts'
import { doors } from './walkB777.ts'

/**
 * Main gear moves of the delivery recipe (scripts/build-models.ts, b777 --move lines use the same numbers), in metres:
 * the whole gear 0.79 aft (wheelbase 31.22 m from the nose axle at 5.89 m, AC777 Rev G p.18 and p.137); each truck
 * sideways to the 10.97 m track (p.18; the source trucks stand at +5.464 and -5.404); the forward and aft axles to
 * 1.45 m and 1.48 m from the middle axle (p.137; the source spaces them 1.585 m and 1.603 m).
 */
export const GEAR = { aft: 0.79, track: { left: 0.0209, right: -0.0806 }, forwardAxle: 0.135, aftAxle: -0.123 }

const cowl = paint('cowl-paint', '#e8e9e9', 0, 0.36, 0.6)
const fairing = paint('flap-fairing', '#858d95', 0.04, 0.46, 0.15)
const redLine = paint('cowl-red-line', '#a3201f', 0, 0.5)
/** Engine axis of the source model's nacelles (Cylinder.024/.027), about which their cowl outline is measured. */
const Y0 = 3.203, Z = 9.678
const deg = Math.PI / 180

/**
 * Inlet front at Boeing's 25.76 m from the nose (AC777 Rev G p.18). The source nacelle's lip stands 0.425 m forward of
 * that, while its fan-cowl trailing edge (30.74 m) and exhaust plug (33.46 m) lie on the drawing of the same page
 * (30.70 m and 33.43 m by its own scale, which reads the printed 25.76 m as 25.67 m): the source nacelle is too long at
 * the front (and 4.21 m across against the printed 3.96 m: NACELLE). So the fan module (lip, inlet, spinner, fan, vanes:
 * everything forward of 28.0 m) moves 0.425 m aft, the fan cowl and thrust reverser shorten to the unchanged nozzle
 * edge at 30.735 m, and the core cowl, nozzle, plug and the strut stay. Engine-mounted data follow inletShift().
 */
export const INLET = { shift: 0.425, from: 28, to: 30.735 }
export const inletShift = (x: number) => (x <= INLET.from ? INLET.shift : x >= INLET.to ? 0 : (INLET.shift * (INLET.to - x)) / (INLET.to - INLET.from))
function moveInlet(g: THREE.BufferGeometry) {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), squeeze = 1 - INLET.shift / (INLET.to - INLET.from)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i)
    if (n && x > INLET.from && x < INLET.to) {
      const v = new THREE.Vector3(n.getX(i) / squeeze, n.getY(i), n.getZ(i)).normalize()
      n.setXYZ(i, v.x, v.y, v.z)
    }
    p.setX(i, x + inletShift(x))
  }
  return g
}

/**
 * Nacelle size and height (AC777 Rev G). The source cowl is 4.21 m across at its widest and the nacelle's lowest point
 * stood 1.10 m above the ground. Boeing prints the nacelle 13 ft 0 in (3.96 m) across (p.18, front view) and the engine
 * nacelle clearance E as 0.73-0.99 m depending on loading (p.21). The model stands at the light, high end of that table
 * (its door sills and crown are at or above the maximum column), so the lowest point goes to 0.98 m (the p.18 side view,
 * at its own scale, draws the axis 0.06 m lower still and the old one 0.30 m too high). Only the cowl's outer line slims: the
 * inlet highlight (3.47 m) and the fan (3.26 m; the GE90-115B fan is 128 in, GE Aerospace press release of 17 June 2001)
 * keep their size, and the slimming halves towards the fan nozzle, which gives the nozzle-to-cowl height ratio of the
 * p.18 side view (0.77). Fan, core and exhaust move down with the axis; the strut (pylon) is stretched to follow them,
 * its top staying on the wing, and the nacelle chines stay on the slimmed cowl (buildB777Struts).
 */
export const NACELLE = { width: 3.96, bottom: 0.98, lip: 25.335, highlight: 1.735, widest: 27.25, nozzleShare: 0.5 }
const smooth = (t: number) => {
  const u = Math.min(1, Math.max(0, t))
  return u * u * (3 - 2 * u)
}
/** Station of the source model (before the inlet move) of a delivered station: the inverse of inletShift. */
export const sourceX = (x: number) => {
  const k = INLET.shift / (INLET.to - INLET.from)
  return x <= INLET.from + INLET.shift ? x - INLET.shift : x >= INLET.to ? x : (x - k * INLET.to) / (1 - k)
}

export interface Ge90Fit {
  /** Delivered engine axis height (m). */
  Y: number
  /** Share of the cowl's height above the highlight that stays, at the widest station. */
  keep: number
  /** Measured cowl radius about the source axis at a source station (before the inlet move), and its slimming there. */
  R0: (x: number, a: number) => number
  shrink: (x: number, a: number) => number
  /** How far a point of the strut (delivered frame) moves down; side 1 is the left strut, -1 the right. */
  strutDrop: (side: 1 | -1, x: number, y: number) => number
}

let fitting: Promise<Ge90Fit> | null = null
/** The nacelle fit of the delivery build, measured once on the source model (also used to move engine-mounted data). */
export function ge90Fit(sourceModel: string) {
  fitting ??= (async () => {
    const cast = await nodeSkin('b777', sourceModel, /^Cylinder\.024_Material\.0(08|11)_0$/)
    const rM = measuredRadius(cast, Y0, Z, 1, [25.7, 26, 26.5, 27.12, 27.5, 28, 28.5, 29, 29.5, 30, 30.35, 30.6])
    const { lip: xle, highlight: rh, widest: xw } = NACELLE
    const round = (u: number) => Math.sqrt(Math.max(0, 1 - (1 - Math.min(1, u)) ** 2))
    const R0 = (x: number, a: number) => {
      const at = Math.max(25.75, x)
      return rh + (rM(at, a) - rh) * round((x - xle) / 1.7) / round((at - xle) / 1.7)
    }
    const slim = (keep: number) => (x: number, a: number) => {
      const k = (R0(Math.min(x, xw), a) - rh) * (1 - keep)
      return x <= xw ? k : k * (1 - NACELLE.nozzleShare * smooth((x - xw) / (INLET.to - xw)))
    }
    const stations = Array.from({ length: 551 }, (_, i) => xle + i * 0.01)
    const width = (f: (x: number, a: number) => number) =>
      Math.max(...stations.map((x) => 2 * rh + (R0(x, Math.PI / 2) - rh) + (R0(x, -Math.PI / 2) - rh) - f(x, Math.PI / 2) - f(x, -Math.PI / 2)))
    // The share of the cowl above the highlight that stays, so the widest section is the printed width.
    let lo = 0, hi = 1
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2
      if (width(slim(mid)) > NACELLE.width) hi = mid
      else lo = mid
    }
    const keep = (lo + hi) / 2, shrink = slim(keep)
    // The axis height that puts the cowl's lowest point at the clearance.
    let low = 0
    for (const x of stations) for (let d = -40; d <= 40; d += 0.5) {
      const a = Math.PI + d * deg
      low = Math.max(low, -(R0(x, a) - shrink(x, a)) * Math.cos(a))
    }
    const Y = NACELLE.bottom + low
    const outline = await strutOutlines(sourceModel)
    // The strut's lower edge follows what it sits on: the fan cowl's top (axis drop and slimming), the core and
    // exhaust (axis drop), then its aft fairing rises to the wing. Its top stays where it meets the wing: behind the
    // wing's leading edge at the strut (31.05 m, measured on the source wing at z 9.5 m); ahead of it the upper fairing
    // turns down with the nacelle.
    const xLE = 31.05
    const bottomDrop = (x: number, x1: number) => {
      const axis = Y0 - Y, cowlTop = shrink(sourceX(x), 0) * (1 - smooth((x - 29.8) / 1))
      return x <= 33.8 ? axis + (x < 30.8 ? cowlTop : 0) : axis * (1 - smooth((x - 33.8) / (x1 - 33.8)))
    }
    const strutDrop = (side: 1 | -1, x: number, y: number) => {
      const o = outline[side > 0 ? 'left' : 'right']
      const bot = bottomDrop(x, o.x1), top = bot * (1 - smooth((x - o.x0) / (xLE - o.x0)))
      const yt = o.top(x), yb = o.bottom(x), t = Math.min(1, Math.max(0, (yt - y) / Math.max(0.01, yt - yb)))
      return top + (bot - top) * t
    }
    return { Y, keep, R0, shrink, strutDrop }
  })()
  return fitting
}

/** Source strut nodes (Cube.006 left, Cube.008 right) and the nacelle chines on the inlet cowls (Cube.002, Cube.004). */
const STRUTS = { left: 'Cube.006', right: 'Cube.008' }, CHINES = { left: 'Cube.002', right: 'Cube.004' }
interface Mesh { pos: number[]; nrm: number[]; idx: number[] }
let sourceMeshes: Promise<Map<string, Mesh>> | null = null
/** Triangles of the strut and chine nodes of the source model, merged per node, in the aircraft frame. */
function strutMeshes(sourceModel: string) {
  sourceMeshes ??= (async () => {
    const frame = frameMatrix(JSON.parse(readFileSync(join(root, 'src/data/aircraft/b777/aircraft.json'), 'utf8')).frame)
    const doc = await readDoc(sourceModel)
    const out = new Map<string, Mesh>()
    const wanted = new Set([...Object.values(STRUTS), ...Object.values(CHINES)])
    for (const top of doc.getRoot().listNodes()) {
      if (!wanted.has(top.getName())) continue
      const mesh: Mesh = { pos: [], nrm: [], idx: [] }
      const visit = (node: Node) => {
        const m = node.getMesh()
        if (m) {
          const w = worldMatrix(node).premultiply(frame), nm = new THREE.Matrix3().getNormalMatrix(w), el: number[] = [], v = new THREE.Vector3()
          for (const prim of m.listPrimitives()) {
            if (prim.getMode() !== 4) continue
            const P = prim.getAttribute('POSITION')!, N = prim.getAttribute('NORMAL')!, I = prim.getIndices()?.getArray()
            const base = mesh.pos.length / 3
            for (let i = 0; i < P.getCount(); i++) {
              mesh.pos.push(...v.fromArray(P.getElement(i, el)).applyMatrix4(w).toArray())
              mesh.nrm.push(...v.fromArray(N.getElement(i, el)).applyMatrix3(nm).normalize().toArray())
            }
            const n = I ? I.length : P.getCount()
            for (let i = 0; i < n; i++) mesh.idx.push(base + (I ? I[i] : i))
          }
        }
        for (const c of node.listChildren()) visit(c)
      }
      visit(top)
      out.set(top.getName(), mesh)
    }
    for (const name of wanted) if (!out.get(name)?.idx.length) throw new Error('777 strut: no source node ' + name)
    return out
  })()
  return sourceMeshes
}

/** The strut's top and bottom along x (highest and lowest point of each 5 cm station), from the source mesh. */
async function strutOutlines(sourceModel: string) {
  const meshes = await strutMeshes(sourceModel)
  const outline = (name: string) => {
    const { pos } = meshes.get(name)!
    let x0 = Infinity, x1 = -Infinity
    for (let i = 0; i < pos.length; i += 3) (x0 = Math.min(x0, pos[i])), (x1 = Math.max(x1, pos[i]))
    const step = 0.05, n = Math.ceil((x1 - x0) / step) + 1
    const hi = new Array<number>(n).fill(-Infinity), lo = new Array<number>(n).fill(Infinity)
    for (let i = 0; i < pos.length; i += 3) {
      const k = Math.round((pos[i] - x0) / step)
      hi[k] = Math.max(hi[k], pos[i + 1]), (lo[k] = Math.min(lo[k], pos[i + 1]))
    }
    // Stations without a vertex take their neighbours' values.
    for (const arr of [hi, lo]) for (let k = 0; k < n; k++) if (!Number.isFinite(arr[k])) {
      let a = k - 1, b = k + 1
      while (a >= 0 && !Number.isFinite(arr[a])) a--
      while (b < n && !Number.isFinite(arr[b])) b++
      arr[k] = a < 0 ? arr[b] : b >= n ? arr[a] : arr[a] + ((arr[b] - arr[a]) * (k - a)) / (b - a)
    }
    const at = (arr: number[]) => (x: number) => {
      const u = Math.min(n - 1, Math.max(0, (x - x0) / step)), k = Math.min(n - 2, Math.floor(u))
      return arr[k] + (arr[k + 1] - arr[k]) * (u - k)
    }
    return { x0, x1, top: at(hi), bottom: at(lo) }
  }
  return { left: outline(STRUTS.left), right: outline(STRUTS.right) }
}

export async function buildB777Engines(path: string, addAt: Add) {
  const add: Add = (name, g, m) => addAt(name, moveInlet(g), m)
  const fit = await ge90Fit(path), Y = fit.Y
  for (const side of [1, -1] as const) {
    const id = side > 0 ? 'ge90-left' : 'ge90-right'
    const xle = NACELLE.lip, rh = NACELLE.highlight, throat = (a: number) => 1.575 + 0.015 * Math.cos(a)
    const R = (x: number, a: number) => fit.R0(x, a) - fit.shrink(x, a)
    const C = (x: number, a: number, h = 0): P3 => {
      const r = R(x, a) + h
      return [x, Y + r * Math.cos(a), side * (Z + r * Math.sin(a))]
    }
    const ring = (x: number, r: number, a: number, dy = 0): P3 => [x, Y + dy + r * Math.cos(a), side * (Z + r * Math.sin(a))]
    const N = 144
    const angles = Array.from({ length: N }, (_, j) => (j / N) * Math.PI * 2)
    const lipAft = 25.8
    const edge = (a: number) => 30.735 + 0.05 * Math.cos(a)
    const mix = (p: number, q: number, t: number) => p + (q - p) * t
    const ease = (t: number) => t * t * (3 - 2 * t)
    const rows: P3[][] = []
    for (let i = 0; i <= 5; i++) rows.push(angles.map((a) => ring(mix(26.5, xle + 0.5, i / 5), mix(1.635, throat(a), ease(i / 5)), a)))
    const bandA = rows.length - 1
    for (let i = 1; i <= 7; i++) {
      const t = (i / 7) * Math.PI / 2
      rows.push(angles.map((a) => ring(xle + 0.5 * (1 - Math.sin(t)), rh - (rh - throat(a)) * Math.cos(t), a)))
    }
    for (let i = 1; i <= 9; i++) rows.push(angles.map((a) => C(mix(xle, lipAft, 1 - Math.cos((i / 9) * Math.PI / 2)), a)))
    const bandB = rows.length - 1
    for (let i = 1; i <= 22; i++) rows.push(angles.map((a) => C(mix(lipAft, edge(a), i / 22), a)))
    const [duct, lip, skin] = sheet(rows, true, [bandA, bandB], side > 0)
    add(id + '-inlet', duct, F.liner)
    add(id + '-lip', lip, F.bareLip)
    add(id + '-cowl', skin, cowl)
    // Nozzle inner wall: follows the cowl forward, then the fan duct.
    const inner: P3[][] = [angles.map((a) => C(edge(a), a)), angles.map((a) => C(edge(a) + 0.004, a, -0.02))]
    for (const [back, gap] of [[0.4, 0.04], [0.9, 0.08], [1.5, 0.16], [2.2, 0.28]] as const) inner.push(angles.map((a) => C(edge(a) - back, a, -gap)))
    for (const x of [27.9, 27.4]) inner.push(angles.map((a) => ring(x, 1.66, a)))
    add(id + '-nozzle-wall', sheet(inner, true, undefined, side < 0)[0], F.liner)
    add(id + '-fan-case', revolve([[26.5, 1.635], [26.8, 1.645], [27.45, 1.65]], Y, side * Z), F.shroud)

    const fan = fanBlades({ blades: 22, tip: 1.63, hub: 0.49, hubAft: 0.62, x: 26.77, chord: [0.48, 0.64, 0.72], stagger: [14, 39, 61], lean: [0, 4.5, 4.5, -2.5], sweep: [0, 0.02, 0.07, 0.03] }, Y, side * Z)
    add(id + '-fan-blades', fan.body, F.blade)
    add(id + '-fan-edges', fan.edge, F.titanium)
    add(id + '-fan-hub', revolve([[26.74, 0.47], [26.78, 0.49], [27.25, 0.62], [27.5, 0.64]], Y, side * Z), F.spinner)
    const cone: [number, number][] = [[26.2, 0], [26.205, 0.03], [26.23, 0.075], [26.3, 0.15], [26.42, 0.255], [26.55, 0.35], [26.66, 0.42], [26.76, 0.478]]
    const spin = spinner(smoothProfile(cone, 26), Y, side * Z, { r0: 0.055, r1: 0.225, w0: 0.03, w1: 0.085, start: 200 * deg, sweep: 340 * deg }, 0.036)
    add(id + '-spinner', spin.body, F.spinner)
    add(id + '-spinner-spiral', spin.spiral, F.spiral)
    // Guide vanes behind the fan: their number is not in the sources, so the ring is representative.
    add(id + '-guide-vanes', vanes(48, 27.55, 0.36, [0.85, 0.95], 1.66, 0.1, Y, side * Z), F.vane)
    add(id + '-core-inlet', revolve([[27.62, 0.2], [27.6, 0.6], [27.6, 0.87]], Y, side * Z, 48), F.dark)

    // Core cowl, primary nozzle and centre body. The exhaust axis drops aft, as on the source model.
    const drop = (x: number) => -0.185 * ease(Math.min(1, Math.max(0, (x - 28.5) / 3)))
    const turned = (profile: [number, number][]) => sheet(profile.map(([x, r]) => Array.from({ length: 80 }, (_, j) => ring(x, r, (j / 80) * Math.PI * 2, drop(x)))), true)[0]
    add(id + '-core-cowl', turned(smoothProfile([[27.42, 0.84], [27.5, 0.87], [28.2, 1.05], [29, 1.25], [29.8, 1.3], [30.4, 1.21], [31, 1.07], [31.55, 0.93]], 24)), F.core)
    add(id + '-primary-nozzle', turned([[31.55, 0.935], [32, 0.8], [32.33, 0.715], [32.335, 0.705], [32.33, 0.697], [32, 0.72], [31.4, 0.76]]), F.exhaust)
    add(id + '-exhaust-duct', turned([[31.45, 0.76], [31.45, 0.2]]), F.dark)
    add(id + '-centre-body', turned([...smoothProfile([[31.4, 0.5], [31.8, 0.6], [32.1, 0.6], [32.4, 0.565]], 8), [32.6, 0.505], [33, 0.36], [33.5, 0.175], [33.74, 0.085], [33.79, 0.05], [33.8, 0.02], [33.8, 0.001]]), F.plug)

    // Joint lines at the stations of the source model: lip, inlet to fan cowl (26.62), fan cowl to thrust reverser (28.54).
    const lines: THREE.BufferGeometry[] = []
    const around = (x: number, w: number, from = 0, to = 360) => {
      const pairs: [P3, P3][] = []
      const n = Math.round((to - from) / 2)
      for (let i = 0; i <= n; i++) {
        const a = (from + ((to - from) * i) / n) * deg
        pairs.push([C(x - w, a, 0.003), C(x + w, a, 0.003)])
      }
      lines.push(band(pairs, false))
    }
    const along = (a: number, x0: number, x1: number, w: number) => {
      const pairs: [P3, P3][] = []
      for (let i = 0; i <= 24; i++) {
        const x = mix(x0, x1, i / 24), r = R(x, a)
        pairs.push([C(x, a - w / r, 0.003), C(x, a + w / r, 0.003)])
      }
      lines.push(band(pairs, false))
    }
    const outline = (x: number, a: number, hx: number, hs: number, oval: boolean, w = 0.005) => {
      const r = R(x, a), pairs: [P3, P3][] = []
      for (let i = 0; i <= 48; i++) {
        const t = (i / 48) * Math.PI * 2, e = oval ? 1 : 0.25
        const p = (k: number): P3 => {
          const cx = Math.sign(Math.cos(t)) * Math.abs(Math.cos(t)) ** e, cy = Math.sign(Math.sin(t)) * Math.abs(Math.sin(t)) ** e
          return C(x + cx * (hx + k), a + (cy * (hs + k)) / r, 0.003)
        }
        pairs.push([p(-w), p(w)])
      }
      lines.push(band(pairs, false))
    }
    const panelLine = (x: number, a: number, hx: number, hs: number) => {
      outline(x, a, hx, hs, false, 0.004)
      return lines.pop()!
    }
    around(lipAft, 0.005)
    around(26.62, 0.006)
    around(28.54, 0.007, 12, 348)
    along(Math.PI, 26.62, 30.6, 0.005)
    // The pressure relief vents of the source model at 29.6, on both sides.
    for (const s of [1, -1]) outline(29.61, s * 93 * deg, 0.1, 0.1, true)
    // Oval panel on the left engine's inlet, inboard of the top (photographs of left engines).
    if (side > 0) outline(26.2, -36 * deg, 0.16, 0.085, true)
    add(id + '-cowl-joints', mergeGeometries(lines), F.seam)
    const vents = [1, -1].map((s) => sheet([0, 1, 2].map((i) => [0, 1, 2].map((j) => C(29.56 + i * 0.05, s * 93 * deg + ((j - 1) * 0.04) / 1.95, 0.0035))), false)[0])
    add(id + '-cowl-vent', mergeGeometries(vents), F.dark)
    // Red line at the fan (source model, and HB-JNA photographs), low on both sides of the cowl.
    const red = [1, -1].map((s) => band(Array.from({ length: 25 }, (_, i) => {
      const a = s * mix(108, 163, i / 24) * deg
      return [C(27.015, a, 0.003), C(27.055, a, 0.003)] as [P3, P3]
    }), false))
    add(id + '-cowl-red-line', mergeGeometries(red), redLine)
    if (side > 0) {
      // Left engine, outboard: hot air exhaust plate under the inlet (dark, with a round outlet) and a panel on the fan cowl.
      add(id + '-cowl-hot-air-plate', sheet([0, 1, 2, 3, 4].map((i) => [0, 1, 2].map((j) => C(25.86 + i * 0.16, (150 + j * 4.2) * deg, 0.0035))), false)[0], F.core)
      add(id + '-cowl-hot-air-outlet', sheet([0.01, 1].map((k) => Array.from({ length: 24 }, (_, j) => {
        const b = (j / 24) * Math.PI * 2
        return C(26.08 + 0.055 * k * Math.cos(b), 154 * deg + (0.055 * k * Math.sin(b)) / 2, 0.006)
      })), true)[0], F.dark)
      add(id + '-cowl-panel', panelLine(28.02, 62 * deg, 0.24, 0.24), F.seam)
    }
  }
  await buildB777Struts(path, fit, addAt, add)
}

/** A sheet of kept triangles (positions and normals as flat lists), without the vertices they no longer use. */
function compact(pos: ArrayLike<number>, nrm: ArrayLike<number>, idx: ArrayLike<number>) {
  const used = [...new Set(Array.from(idx))].sort((a, b) => a - b), at = new Map(used.map((v, i) => [v, i]))
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(used.flatMap((i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]), 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(used.flatMap((i) => [nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]]), 3))
  g.setIndex(Array.from(idx, (i) => at.get(i)!))
  return g
}

/**
 * The source's struts and nacelle chines, re-placed for the lowered, slimmer nacelle (NACELLE). Each strut stretches
 * downwards (Ge90Fit.strutDrop), its normals turned with the stretch, then it is lightened. The chines keep their height
 * above the cowl, which they follow inwards and down, and move aft with the inlet as the cowl under them does. The
 * recipe leaves the source nodes out.
 */
async function buildB777Struts(path: string, fit: Ge90Fit, addAt: Add, add: Add) {
  await MeshoptSimplifier.ready
  const meshes = await strutMeshes(path)
  const strutPaint = new THREE.MeshStandardMaterial({ name: 'strut-paint', color: new THREE.Color(1, 1, 1), metalness: 0, roughness: 0.6, side: THREE.DoubleSide })
  // The source's chine paint with the recipe's gloss (--gloss: roughness 0.36, clear coat 0.6), its linear factors kept.
  const grey = new THREE.Color()
  grey.r = grey.g = grey.b = 0.8
  const chinePaint = new THREE.MeshPhysicalMaterial({ name: 'nacelle-chine', color: grey, metalness: 0, roughness: 0.36, clearcoat: 0.6, clearcoatRoughness: 0.12, side: THREE.DoubleSide })
  for (const side of [1, -1] as const) {
    const hand = side > 0 ? 'left' : 'right'
    const src = meshes.get(STRUTS[hand])!
    let g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(src.pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(src.nrm, 3))
    g.setIndex(src.idx)
    g = mergeVertices(g, 1e-4)
    const p = g.getAttribute('position'), n = g.getAttribute('normal')
    const D = (x: number, y: number) => fit.strutDrop(side, x, y), h = 0.01
    let most = 0
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), d = D(x, y)
      const dx = (D(x + h, y) - D(x - h, y)) / (2 * h), dy = (D(x, y + h) - D(x, y - h)) / (2 * h)
      const v = new THREE.Vector3(n.getX(i) + (n.getY(i) * dx) / (1 - dy), n.getY(i) / (1 - dy), n.getZ(i)).normalize()
      n.setXYZ(i, v.x, v.y, v.z)
      p.setY(i, y - d)
      most = Math.max(most, d)
    }
    // The source's two struts were one mesh in the delivered file (seven pieces of 9000 triangles): half of that each.
    const [kept, error] = MeshoptSimplifier.simplify(Uint32Array.from(g.getIndex()!.array), p.array as Float32Array, 3, 31500 * 3, 0.001)
    addAt(`ge90-${hand}-strut`, compact(p.array, n.array, kept), strutPaint)
    const ch = meshes.get(CHINES[hand])!, pos: number[] = []
    for (let i = 0; i < ch.pos.length; i += 3) {
      const x = ch.pos[i], dy = ch.pos[i + 1] - Y0, dz = side * ch.pos[i + 2] - Z
      const a = Math.atan2(dz, dy), r = Math.hypot(dy, dz) - fit.shrink(x, a)
      pos.push(x, fit.Y + r * Math.cos(a), side * (Z + r * Math.sin(a)))
    }
    add(`ge90-${hand}-chine`, compact(pos, ch.nrm, ch.idx), chinePaint)
    console.log(`b777 ${hand} strut: ${src.idx.length / 3} to ${kept.length / 3} triangles (error ${(error * 1000).toFixed(2)} mm per m of size), lower edge down by up to ${most.toFixed(3)} m`)
  }
  console.log(`b777 GE90: axis ${Y0} to ${fit.Y.toFixed(3)} m, ${(fit.keep * 100).toFixed(1)}% of the cowl's height over the highlight kept at its widest`)
}

const frameGrey = paint('window-frame', '#a7aaa8', 0.35, 0.45)
const patch = paint('skin-patch', '#e7e7e7', 0, 0.35)
const rubber = paint('window-seal', '#1c1e20', 0.05, 0.7)
const wiper = paint('wiper-arm', '#2a2d30', 0.4, 0.5)
const rim = paint('lens-rim', '#3b4045', 0.6, 0.4)
const lens = new THREE.MeshPhysicalMaterial({ name: 'landing-lens', color: '#dfe8f2', emissive: '#c9dcff', emissiveIntensity: 0.12, roughness: 0.08, metalness: 0.35, clearcoat: 1, side: THREE.DoubleSide })

/**
 * Fittings on the fuselage, wing root and tail. Right-side positions of the vane, the two pitot probes, the three static
 * ports and the parked wiper were solved from a photograph of a 777-300ER (B-16732, 4300streetcar, CC BY 4.0, looked at
 * only) with the doors as reference points, to about 0.1 m; the left side mirrors them, except for the probes: the left
 * side has one pitot (the lower place) and the total air temperature probe near the upper place. Seen on two 777-300ERs:
 * "JA784A ... Nose (13891270735)" (YiFeiBot upload, CC BY-SA 3.0, left side; the temperature probe is placed from it,
 * to about 0.1 m) and "Nose of an AA B773 parked a the gate (2)" (Ariadacapo, CC BY-SA 4.0, both sides). The rudder and elevator
 * lines are the ones that cut those parts in mapping.json.
 */
export async function buildB777Skin(sourceModel: string, cast: SkinCast, add: Add) {
  const { vane, pitot, tat, staticPort } = fittings(cast, add)
  for (const side of [1, -1]) {
    vane(3.14, 5.37, side, plate, 0.075)
    if (side > 0) tat(3.31, 4.52, side)
    else pitot(3.2, 4.49, side, 0.1, 0.05, 0.17)
    pitot(2.86, 4.03, side, 0.1, 0.05, 0.17)
    for (const [x, y] of [[17.11, 3.48], [16.67, 3.48], [15.16, 4.06]] as const) staticPort(x, y, side, 0.085, 0.007)
  }
  // The source's flush square inlays (painted as skin by finish.ts) leave hairlines at their edges: a smooth piece of
  // skin, fitted to the fuselage around each one, lies just over them.
  for (const side of [1, -1]) for (const [x0, x1, y0, y1] of [[14.8, 15.2, 3.44, 3.72], [16.25, 16.64, 3.52, 3.79], [17.11, 17.7, 3.1, 3.29]]) {
    const m = 0.015, yc = 6
    const hitAt = (x: number, a: number) => {
      const d = new THREE.Vector3(0, -Math.cos(a), side * Math.sin(a))
      const h = cast(new THREE.Vector3(x, yc, 0).addScaledVector(d, 5), d.clone().negate(), 4)
      return h ? Math.hypot(h.point.y - yc, h.point.z) : null
    }
    const angle = (x: number, y: number) => {
      let a = 0.6
      for (let i = 0; i < 25; i++) a = Math.acos(Math.min(1, (yc - y) / (hitAt(x, a) ?? 3.1)))
      return a
    }
    const xm = (x0 + x1) / 2, a0 = angle(xm, y0 - m), a1 = angle(xm, y1 + m), am = (a0 + a1) / 2
    const row = (x: number, a: number) => [1, x - xm, a - am, (x - xm) ** 2, (x - xm) * (a - am), (a - am) ** 2]
    // Least squares of the radius over the surrounding skin.
    const A = Array.from({ length: 6 }, () => new Array<number>(7).fill(0))
    for (let i = 0; i <= 24; i++) for (let j = 0; j <= 24; j++) {
      const x = x0 - 0.1 + ((x1 - x0 + 0.2) * i) / 24, a = a0 - 0.04 + ((a1 - a0 + 0.08) * j) / 24, r = hitAt(x, a)
      if (r === null) continue
      const b = row(x, a)
      for (let p = 0; p < 6; p++) {
        for (let q = 0; q < 6; q++) A[p][q] += b[p] * b[q]
        A[p][6] += b[p] * r
      }
    }
    for (let i = 0; i < 6; i++) {
      for (let k = 0; k < 6; k++) if (k !== i) {
        const f = A[k][i] / A[i][i]
        for (let j = i; j <= 6; j++) A[k][j] -= f * A[i][j]
      }
    }
    const R = (x: number, a: number) => row(x, a).reduce((s, v, i) => s + v * (A[i][6] / A[i][i]), 0)
    const P = (x: number, a: number, r: number): P3 => [x, yc - r * Math.cos(a), side * r * Math.sin(a)]
    const rows: P3[][] = []
    for (let i = 0; i <= 18; i++) rows.push(Array.from({ length: 15 }, (_, j) => {
      const x = x0 - m + ((x1 - x0 + 2 * m) * i) / 18, a = a0 + ((a1 - a0) * j) / 14, fit = R(x, a)
      // Under the static port at 16.67 the piece dips below the skin, so the port stays whole.
      const q = P(x, a, fit), under = Math.hypot(q[0] - 16.67, q[1] - 3.48) < 0.105 ? -0.012 : 0.003
      return P(x, a, Math.max(fit, Math.min(fit + 0.004, hitAt(x, a) ?? fit)) + under)
    }))
    const g = sheet(rows, false, undefined, side < 0)[0], p = g.getAttribute('position'), n = g.getAttribute('normal') as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), a = Math.atan2(side * p.getZ(i), yc - p.getY(i)), e = 0.002
      const u = new THREE.Vector3(...P(x + e, a, R(x + e, a))).sub(new THREE.Vector3(...P(x - e, a, R(x - e, a))))
      const v = new THREE.Vector3(...P(x, a + e, R(x, a + e))).sub(new THREE.Vector3(...P(x, a - e, R(x, a - e))))
      const q = u.cross(v).normalize()
      if (q.z * side < 0) q.negate()
      n.setXYZ(i, q.x, q.y, q.z)
    }
    add('skin-patch', g, patch)
  }
  // Frames and seals around the flight deck panes.
  const loops = (await borderLoops('b777', sourceModel, /^Cylinder\.002$/)).filter((l) => l.length > 6)
  for (const loop of loops) {
    const frame = sealBand(loop, 0.05, 0.007, [3.5, 6.2, 0], 0.028, cast), seal = sealBand(loop, 0.016, 0.011, [3.5, 6.2, 0], 0, cast)
    if (frame) add('cockpit-window-frame', frame, frameGrey)
    if (seal) add('cockpit-window-seal', seal, rubber)
  }
  // Wipers, parked along the lower edge of the two front panes.
  const front = (y: number, z: number, out: number) => {
    const hit = cast(new THREE.Vector3(-2, y, z), new THREE.Vector3(1, 0, 0), 8)
    return hit ? hit.point.clone().addScaledVector(hit.normal, out) : null
  }
  const bar = (name: string, pts: (THREE.Vector3 | null)[], r: number) => {
    const list = pts.filter((p): p is THREE.Vector3 => !!p)
    if (list.length > 1) add(name, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(list), 20, r, 8), wiper)
  }
  for (const side of [1, -1]) {
    const name = 'wiper-' + (side > 0 ? 'left' : 'right')
    bar(name + '-arm', [front(6.25, side * 0.12, 0.012), front(6.3, side * 0.24, 0.04), front(6.345, side * 0.45, 0.045)], 0.011)
    bar(name + '-blade', [0.2, 0.35, 0.5, 0.65, 0.8].map((z) => front(6.31 + 0.1 * z, side * z, 0.022)), 0.0105)
    const base = front(6.25, side * 0.12, 0)
    if (base) add(name + '-pivot', revolveAt([base.x, base.y, base.z], [-0.75, 0.66, 0], [[-0.01, 0.035], [0.012, 0.03], [0.02, 0.016], [0.022, 0.001]], 16), wiper)
  }
  // Wing-root lights: round covers on the leading edge, at the places of the two lessons (their order is not sourced).
  // The inner cover stands clear of the joint at z 4.36, on the fixed root, as on JA784A.
  for (const side of [1, -1] as const) for (const [name, z, r] of [['landing', 4.1, 0.115], ['turnoff', 5.0, 0.09]] as const) {
    const hand = side > 0 ? '-left' : '-right'
    let y = 4.3, best = Infinity
    for (let q = 3.8; q < 5; q += 0.01) {
      const h = cast(new THREE.Vector3(20, q, side * z), new THREE.Vector3(1, 0, 0), 14)
      if (h && h.point.x < best) (best = h.point.x), (y = q)
    }
    const point = (k: number, b: number, lift: number): P3 | null => {
      // Rays come from ahead and above, square to this part of the edge.
      const h = cast(new THREE.Vector3(best - 3 * 0.87, y + 0.045 + 3 * 0.5 + Math.sin(b) * r * k * 0.8, side * (z + Math.cos(b) * r * k)), new THREE.Vector3(0.87, -0.5, 0), 5)
      return h ? [h.point.x + h.normal.x * lift, h.point.y + h.normal.y * lift, h.point.z + h.normal.z * lift] : null
    }
    const rings = (ks: number[], lift: number) => ks.map((k) => Array.from({ length: 32 }, (_, j) => point(k, (j / 32) * Math.PI * 2, lift) ?? [best, y, side * z] as P3))
    add('light-' + name + hand, sheet(rings([0.02, 0.15, 0.3, 0.45, 0.6, 0.75, 0.88], 0.016), true)[0], lens)
    add('light-' + name + hand, sheet([...rings([0.88], 0.016), ...rings([0.9, 1.02], 0.012), ...rings([1.08], 0.001)], true)[0], rim)
  }
  // Flap-track fairings: the outline and place of the source's plain boxes, with a rounded section and tapered ends.
  const low = curve([[0, 0.44], [0.03, 0.4], [0.061, 0.36], [0.15, 0.24], [0.239, 0.14], [0.327, 0.07], [0.416, 0.03], [0.505, 0.01], [0.594, 0.01], [0.683, 0.03], [0.77, 0.06], [0.86, 0.11], [0.949, 0.21], [1, 0.33]])
  const high = curve([[0, 0.5], [0.061, 0.59], [0.239, 0.62], [0.505, 0.69], [0.683, 0.72], [0.8, 0.68], [0.87, 0.58], [0.949, 0.46], [1, 0.37]])
  const wide = curve([[0, 0.02], [0.04, 0.075], [0.12, 0.14], [0.25, 0.195], [0.4, 0.22], [0.7, 0.22], [0.82, 0.185], [0.92, 0.11], [0.98, 0.045], [1, 0.015]])
  for (const side of [1, -1]) for (const [x, y, z] of [[36.65, 4.22, 8.46], [38.35, 4.9, 13.85], [40.23, 5.6, 19.27]] as const) {
    const rows = Array.from({ length: 40 }, (_, i) => {
      const t = 0.5 - 0.5 * Math.cos((Math.PI * i) / 39), y0 = y + low(t), y1 = y + high(t), w = wide(t)
      return Array.from({ length: 28 }, (_, j) => {
        const b = (j / 28) * Math.PI * 2, c = Math.cos(b), n = Math.sin(b)
        return [x + t * 3.94, (y0 + y1) / 2 + ((y1 - y0) / 2) * Math.sign(c) * Math.abs(c) ** 0.75, side * z + w * Math.sign(n) * Math.abs(n) ** 0.75] as P3
      })
    })
    add('flap-fairing', sheet(rows, true)[0], fairing)
  }
  // Rudder and elevator hinge lines.
  const strip = (pts: [THREE.Vector3, THREE.Vector3, THREE.Vector3][]) => {
    const rows = pts.map(([o, d, w]) => [-0.012, 0, 0.012].map((k) => {
      const h = cast(o.clone().addScaledVector(w, k), d, 12)
      return h ? h.point.addScaledVector(h.normal, 0.005).toArray() as P3 : null
    })).filter((r): r is P3[] => r.every((p) => !!p))
    // Keep the longest unbroken run on one surface.
    const run: P3[][][] = [[]]
    for (const r of rows) {
      const cur = run[run.length - 1], last = cur[cur.length - 1]
      if (last && Math.hypot(...r[1].map((v, k) => v - last[1][k])) > 0.45) run.push([r])
      else cur.push(r)
    }
    const longest = run.sort((p, q) => q.length - p.length)[0]
    return longest.length > 2 ? sheet(longest, false)[0] : null
  }
  const line = (name: string, a: P3, b: P3, d: P3, w: P3, n = 60) => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b)
    const g = strip(Array.from({ length: n + 1 }, (_, i) => [A.clone().lerp(B, i / n), new THREE.Vector3(...d), new THREE.Vector3(...w).normalize()]))
    if (g) add(name, g, F.seam)
  }
  for (const side of [1, -1]) {
    line('hinge-rudder', [66.62, 8.62, side * 4], [71.85, 17.82, side * 4], [0, 0, -side], [0.869, -0.495, 0], 160)
    for (const [y, d] of [[11, -1], [4, 1]] as const) line('hinge-elevator', [68.4, y, side * 1.25], [73.08, y, side * 10.5], [0, d, 0], [0.892, 0, -0.451 * side], 120)
  }
  await buildB777Gear(sourceModel, add)
  await buildB777DoorWindows(sourceModel, cast, add)
}

const root = resolve(import.meta.dirname, '../..')

/**
 * Viewing windows of the right passenger doors. Boeing's door drawings (AC777 Rev G pp.34-36, "left doors shown, right
 * doors opposite") put the window aft of the door centre on both sides, where the source has it on the left doors
 * (0.69-0.83 of the door width from the forward edge); on the right doors the source has it forward (0.17-0.31). The
 * recipe drops those panes (--drop on Cylinder.001); here each is mirrored about its door's centre and laid on the
 * skin there, and the old pane is put back in the fuselage's paint to close the opening.
 */
async function buildB777DoorWindows(sourceModel: string, cast: SkinCast, add: Add) {
  const aircraft = JSON.parse(readFileSync(join(root, 'src/data/aircraft/b777/aircraft.json'), 'utf8'))
  const frame = frameMatrix(aircraft.frame), yc: number = aircraft.fuselage.yc
  const doc = await readDoc(sourceModel)
  const tris: THREE.Vector3[][] = [], normals: THREE.Vector3[][] = []
  let glass: THREE.Material | null = null
  for (const node of doc.getRoot().listNodes()) {
    let mine = false
    for (let p: Node | null = node; p && !mine; p = p.getParentNode()) mine = p.getName() === 'Cylinder.001'
    if (!mine || !node.getMesh()) continue
    const m = worldMatrix(node).premultiply(frame), nm = new THREE.Matrix3().getNormalMatrix(m), el: number[] = []
    for (const prim of node.getMesh()!.listPrimitives()) {
      const mat = prim.getMaterial()
      if (mat?.getName() !== 'Material.002') continue
      const c = new THREE.Color()
      ;[c.r, c.g, c.b] = mat.getBaseColorFactor()
      glass ??= new THREE.MeshStandardMaterial({ name: 'door-window', color: c, metalness: mat.getMetallicFactor(), roughness: mat.getRoughnessFactor(), side: THREE.DoubleSide })
      const P = prim.getAttribute('POSITION')!, N = prim.getAttribute('NORMAL')!, I = prim.getIndices()!.getArray()!
      for (let i = 0; i < I.length; i += 3) {
        tris.push([0, 1, 2].map((k) => new THREE.Vector3().fromArray(P.getElement(I[i + k], el)).applyMatrix4(m)))
        normals.push([0, 1, 2].map((k) => new THREE.Vector3().fromArray(N.getElement(I[i + k], el)).applyMatrix3(nm).normalize()))
      }
    }
  }
  /** The skin at x, along the direction of (y, z) from the fuselage axis: its distance from the axis and its normal. */
  const skin = (x: number, y: number, z: number) => {
    const d = new THREE.Vector3(0, y - yc, z).normalize()
    const hit = cast(new THREE.Vector3(x, yc, 0).addScaledVector(d, 4.5), d.clone().negate(), 3)
    if (!hit) throw new Error(`777 door window: no skin at x ${x.toFixed(2)}`)
    return { r: Math.hypot(hit.point.y - yc, hit.point.z), n: hit.normal.clone().normalize() }
  }
  const at = (x: number, like: THREE.Vector3, r: number) => {
    const d = new THREE.Vector3(0, like.y - yc, like.z).normalize()
    return new THREE.Vector3(x, yc + d.y * r, d.z * r)
  }
  /** The pane's face, once (its front and back coincide in side view), split finely enough to follow the skin. */
  const faces = (pane: THREE.Vector3[][]) => {
    const seen = new Set<string>(), out: THREE.Vector3[][] = []
    const split = (f: THREE.Vector3[]) => {
      // Halve the longest edge until every edge is under 5 cm.
      const e = [0, 1, 2].map((i) => f[i].distanceTo(f[(i + 1) % 3])), i = e.indexOf(Math.max(...e))
      if (e[i] < 0.05) return void out.push(f)
      const [p, q, r] = [f[i], f[(i + 1) % 3], f[(i + 2) % 3]], m = p.clone().lerp(q, 0.5)
      split([p, m, r]), split([m, q, r])
    }
    for (const f of pane) {
      const area = Math.abs((f[1].x - f[0].x) * (f[2].y - f[0].y) - (f[2].x - f[0].x) * (f[1].y - f[0].y))
      const key = f.map((v) => `${v.x.toFixed(4)},${v.y.toFixed(4)}`).sort().join('|')
      if (area < 1e-8 || seen.has(key)) continue
      seen.add(key)
      split(f)
    }
    return out
  }
  /** A sheet of faces with their normals, each face turned to agree with its normals. */
  const mesh = (list: { p: THREE.Vector3; n: THREE.Vector3 }[][]) => {
    const pos: number[] = [], nrm: number[] = []
    for (const f of list) {
      const n = new THREE.Vector3().crossVectors(f[1].p.clone().sub(f[0].p), f[2].p.clone().sub(f[0].p))
      const t = n.dot(f[0].n) < 0 ? [f[0], f[2], f[1]] : f
      for (const v of t) pos.push(...v.p.toArray()), nrm.push(...v.n.toArray())
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
    g.setIndex(Array.from({ length: pos.length / 3 }, (_, i) => i))
    return g
  }
  let moved = 0
  for (const [id, side, x0, x1, y0, y1] of doors) {
    if (side > 0) continue
    const which = tris.flatMap((t, i) => {
      const c = t[0].clone().add(t[1]).add(t[2]).multiplyScalar(1 / 3)
      return c.z < 0 && c.x > x0 && c.x < x1 && c.y > y0 && c.y < y1 ? [i] : []
    })
    const pane = which.map((i) => tris[i])
    if (!pane.length) throw new Error('777 door window: no pane on door ' + id)
    const xs = pane.flat().map((v) => v.x), a = Math.min(...xs), b = Math.max(...xs), cut = faces(pane)
    // The new pane lies 3 mm proud of the skin there. The old pane stays where it was, in the fuselage's paint (the
    // finish gives 'skin-patch' the skin's own material): a blank in the opening it fills, without seams to the skin.
    const aft = cut.map((f) => f.map((v) => {
      const x = x0 + x1 - v.x, s = skin(x, v.y, v.z)
      return { p: at(x, v, s.r + 0.003), n: s.n }
    }))
    const closed = which.map((i) => tris[i].map((p, k) => ({ p, n: normals[i][k] })))
    add('passenger-door-' + id, mesh(aft), glass!)
    // 'fit-' keeps the closing piece in the fleet preview too, where the opening would otherwise show (mapping.json gives it to the door).
    add('fit-door-' + id + '-window', mesh(closed), patch)
    moved++
    console.log(`b777 door ${id} window: ${a.toFixed(3)}-${b.toFixed(3)} m to ${(x0 + x1 - b).toFixed(3)}-${(x0 + x1 - a).toFixed(3)} m`)
  }
  if (moved !== 5) throw new Error('777 door windows: expected five right doors')
}

/**
 * Main gear links (the source pieces, re-placed). The source fits each truck's diagonal (SLG) actuator from the aft
 * side of the leg down to the aft end of the truck beam, with the torque link and a brake hose ahead of the leg.
 * Boeing's semi-levered gear drawing (figure semi-lever-link, "777-300X Semi-levered Gear") and 777-300ER photographs
 * (HB-JNE left gear, figure photo-swiss-main-gear; right truck from behind, figure late-right-truck-rear) show the
 * actuator running from the front of the leg down and forward to the front of the truck beam, above the forward axle,
 * the torque link behind the leg, and the hose ladder at the aft axle. So: the leg fittings, torque link, its pin, the
 * brake hose and its ladder are mirrored about the leg's axis; the actuator is turned onto its new attachments and
 * shortened as an actuator does, its rod sliding into the cylinder; the axles and beam-end fittings, which share source
 * nodes with the actuator and the ladder, follow their wheels. The recipe leaves the replaced source nodes out (--exclude).
 */
export async function buildB777Gear(sourceModel: string, add: Add) {
  const frame = frameMatrix(JSON.parse(readFileSync(join(root, 'src/data/aircraft/b777/aircraft.json'), 'utf8')).frame)
  const doc = await readDoc(sourceModel)
  await MeshoptSimplifier.ready
  const nodes = new Map(doc.getRoot().listNodes().map((n) => [n.getName(), n]))
  // Leg axis on the source (both legs, after the 0.79 m move): x 36.968 m at 0.6 m above the ground, leaning
  // forward 0.0795 m per metre of height (sections of the outer and inner cylinders).
  const legN = new THREE.Vector3(1, 0.0795, 0).normalize(), legAt = new THREE.Vector3(36.968, 0.6, 0)
  const reflect = (p: THREE.Vector3) => p.addScaledVector(legN, -2 * (p.x - legAt.x + (p.y - legAt.y) * 0.0795) / Math.hypot(1, 0.0795))
  const reflectDir = (n: THREE.Vector3) => n.addScaledVector(legN, -2 * n.dot(legN))
  interface Piece { mat: string; color: number[]; metal: number; rough: number; double: boolean; pos: THREE.Vector3[]; nrm: THREE.Vector3[]; idx: number[] }
  /** Triangles of a source node (and its child meshes) in the aircraft frame, moved like the recipe moves them. */
  const read = (name: string, shift: THREE.Vector3) => {
    const top = nodes.get(name)
    if (!top) throw new Error('777 gear: no source node ' + name)
    const out: Piece[] = []
    const visit = (node: Node) => {
      const mesh = node.getMesh()
      if (mesh) {
        const m = worldMatrix(node).premultiply(frame), nm = new THREE.Matrix3().getNormalMatrix(m), el: number[] = []
        for (const prim of mesh.listPrimitives()) {
          if (prim.getMode() !== 4) continue
          const P = prim.getAttribute('POSITION')!, N = prim.getAttribute('NORMAL'), I = prim.getIndices()?.getArray()
          const mat = prim.getMaterial()
          const piece: Piece = { mat: mat?.getName() ?? 'gear', color: mat?.getBaseColorFactor() ?? [0.8, 0.8, 0.8, 1], metal: mat?.getMetallicFactor() ?? 0, rough: mat?.getRoughnessFactor() ?? 0.8, double: !!mat?.getDoubleSided(), pos: [], nrm: [], idx: [] }
          for (let i = 0; i < P.getCount(); i++) {
            piece.pos.push(new THREE.Vector3().fromArray(P.getElement(i, el)).applyMatrix4(m).add(shift))
            piece.nrm.push(N ? new THREE.Vector3().fromArray(N.getElement(i, el)).applyMatrix3(nm).normalize() : new THREE.Vector3())
          }
          piece.idx = I ? Array.from(I) : piece.pos.map((_, i) => i)
          out.push(piece)
        }
      }
      for (const c of node.listChildren()) visit(c)
    }
    visit(top)
    return out
  }
  const materials = new Map<string, THREE.Material>()
  const material = (p: Piece) => {
    let m = materials.get(p.mat)
    if (!m) {
      // The source's own paint (linear factors, as the delivery file stores them).
      const c = new THREE.Color()
      ;[c.r, c.g, c.b] = p.color
      m = new THREE.MeshStandardMaterial({ name: 'mlg-' + p.mat, color: c, metalness: p.metal, roughness: p.rough, side: p.double ? THREE.DoubleSide : THREE.FrontSide })
      materials.set(p.mat, m)
    }
    return m
  }
  const emit = (name: string, p: Piece, flip: boolean, keep = 1) => {
    let idx = p.idx.slice()
    if (flip) for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]]
    const flat = new Float32Array(p.pos.flatMap((v) => v.toArray()))
    if (keep < 1) {
      // Hoses are dense NURBS tubes: lighten them as the recipe lightens the source (ratio 0.3).
      const [kept] = MeshoptSimplifier.simplify(Uint32Array.from(idx), flat, 3, Math.floor((idx.length * keep) / 3) * 3, 0.002)
      idx = Array.from(kept)
    }
    const used = [...new Set(idx)].sort((a, b) => a - b), at = new Map(used.map((v, i) => [v, i]))
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(used.flatMap((i) => p.pos[i].toArray()), 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(used.flatMap((i) => p.nrm[i].toArray()), 3))
    g.setIndex(idx.map((i) => at.get(i)!))
    add(name, g, material(p))
  }
  const centre = (p: Piece) => new THREE.Box3().setFromPoints(p.pos).getCenter(new THREE.Vector3())
  // The HB-JNE photograph shows the port door forward of the leg, like the
  // starboard door. Mirror the starboard leaf and hinge in the aircraft frame.
  for (const piece of read('Cylinder.083', new THREE.Vector3(GEAR.aft, 0, GEAR.track.right))) {
    piece.pos.forEach((p) => { p.z = -p.z })
    piece.nrm.forEach((n) => { n.z = -n.z })
    emit('fit-mlg-left-leg-door', piece, true)
  }
  for (const [hand, z, strut, link, pin, hose, nose, rungs] of [
    ['left', GEAR.track.left, 'Cylinder.054', 'Cube.024', 'Cylinder.056', 'NurbsPath.014', 'Cylinder.065', 'Cylinder.064'],
    ['right', GEAR.track.right, 'Cylinder.052', 'Cube.021', 'Cylinder.060', 'NurbsPath.022', 'Cylinder.079', 'Cylinder.078'],
  ] as const) {
    const leg = new THREE.Vector3(GEAR.aft, 0, z)
    const name = (what: string) => `fit-mlg-${hand}-${what}`
    // Torque link, its pin and the brake hose with its ladder: behind the leg, the ladder at the aft axle as in the
    // photographs (the source has them at the forward axle).
    for (const p of [...read(link, leg), ...read(pin, leg)]) {
      p.pos.forEach(reflect), p.nrm.forEach(reflectDir)
      emit(name('torque-link'), p, true)
    }
    for (const p of read(hose, leg)) {
      p.pos.forEach(reflect), p.nrm.forEach(reflectDir)
      emit(name('brake-hose'), p, true, 0.3)
    }
    const front = read(nose, leg)
    for (const p of [...front.filter((q) => q.mat === 'Material.044'), ...read(rungs, leg)]) {
      p.pos.forEach(reflect), p.nrm.forEach(reflectDir)
      emit(name('hose-ladder'), p, true)
    }
    // Forward axle and the beam's forward-end fitting: with the forward wheels.
    const forwardAxle = centre(front.find((p) => p.mat === 'Material.034')!).x + GEAR.forwardAxle
    for (const p of front.filter((q) => /^Material\.0(34|56)$/.test(q.mat))) {
      p.pos.forEach((v) => (v.x += GEAR.forwardAxle))
      emit(name('forward-axle'), p, false)
    }
    const parts = read(strut, leg), by = (re: RegExp) => parts.filter((p) => re.test(p.mat))
    const axle = by(/^Material\.034$/)[0], aftAxle = centre(axle).x
    // Aft axle and the beam's aft-end fitting: with the aft wheels.
    for (const p of [axle, ...by(/^Material\.056$/)]) {
      p.pos.forEach((v) => (v.x += GEAR.aftAxle))
      emit(name('aft-axle'), p, false)
    }
    // Clevis and pin on the leg: to the front of the leg.
    for (const p of by(/^Material\.0(47|62|63)$/)) {
      p.pos.forEach(reflect), p.nrm.forEach(reflectDir)
      emit(name('slg-actuator'), p, true)
    }
    // The actuator: its axis by principal components in side view, from the leg (A) to the beam (B).
    const rod = by(/^Material\.040$/)[0], c = centre(rod)
    let sxx = 0, syy = 0, sxy = 0
    for (const v of rod.pos) (sxx += (v.x - c.x) ** 2), (syy += (v.y - c.y) ** 2), (sxy += (v.x - c.x) * (v.y - c.y))
    const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy), w = new THREE.Vector3(0, 0, 1)
    const u = new THREE.Vector3(Math.cos(angle), Math.sin(angle), 0)
    if (u.y > 0) u.negate()
    const along = rod.pos.map((v) => v.clone().sub(c).dot(u)), a0 = Math.min(...along), a1 = Math.max(...along)
    const A = c.clone().addScaledVector(u, a0), B = c.clone().addScaledVector(u, a1)
    // New ends: the clevis mirrored to the front of the leg, and the front of the beam as far from the forward axle
    // as the source end stands from the aft axle.
    const A2 = reflect(A.clone()), B2 = new THREE.Vector3(forwardAxle + (aftAxle - B.x), B.y, B.z)
    const u2 = B2.clone().sub(A2).normalize(), shorten = a1 - a0 - A2.distanceTo(B2)
    // The rod ends where the vertices leave their widest gap along the axis; the cylinder below it moves up the rod.
    const sorted = along.map((a) => a - a0).sort((p, q) => p - q)
    let split = 0, gap = 0
    for (let i = 1; i < sorted.length; i++) if (sorted[i] - sorted[i - 1] > gap && sorted[i] < (a1 - a0) * 0.6) (gap = sorted[i] - sorted[i - 1]), (split = (sorted[i] + sorted[i - 1]) / 2)
    if (gap < shorten * 0.5) throw new Error(`777 gear: the ${hand} actuator has no plain rod to retract (${gap.toFixed(2)} m)`)
    const v = new THREE.Vector3().crossVectors(w, u), v2 = new THREE.Vector3().crossVectors(w, u2).negate()
    rod.pos = rod.pos.map((p) => {
      const d = p.clone().sub(A), a = d.dot(u)
      return A2.clone().addScaledVector(u2, a > split ? a - shorten : a).addScaledVector(v2, d.dot(v)).addScaledVector(w, d.dot(w))
    })
    rod.nrm = rod.nrm.map((n) => u2.clone().multiplyScalar(n.dot(u)).addScaledVector(v2, n.dot(v)).addScaledVector(w, n.dot(w)))
    emit(name('slg-actuator'), rod, true)
    console.log(`b777 ${hand} SLG actuator: leg ${A2.toArray().map((q) => q.toFixed(3))} to beam ${B2.toArray().map((q) => q.toFixed(3))}, ${(A2.distanceTo(B2)).toFixed(3)} m (source ${(a1 - a0).toFixed(3)} m, rod retracted at ${split.toFixed(2)} m)`)
  }
}
