/**
 * Close-range exterior of the A320-200 (CFM56-5B, wingtip fences), built in code on the model's own skin.
 *
 * Sources: Airbus "A320 Aircraft Characteristics" (Jul 01/26): 2-12-0 p.129-130 (CFM56 engine and nacelle
 * stations, reverser doors and panels), 2-9-0 p.101 and 7-2-0 p.365 (main wheels, 46x17R20 tyres),
 * 2-2-0 p.44-45 (three-view, flap-track fairings at 4.87, 8.30 and 11.91 m). Photographs were looked at only.
 */
import type { Document } from '@gltf-transform/core'
import * as THREE from 'three'
import { frameMatrix, readDoc, worldMatrix } from './gltf.ts'
import { connectedBounds } from './meshSections.ts'
import { INLET_FRONT } from './a320Nacelles.ts'
import { Collector, V, fanBlades, lerp, loft, material, paint, seam, smooth, swirl, turn, wheel, type Add, type Cast } from './detailAirbusKit.ts'

const joint = () => material('panel-joint', '#4b5157', 0.7, 0.05)
/** Engine centre line after the nacelle registration (a320Nacelles.ts): it drops slightly towards the nozzle. */
const AXIS_Z = 5.754
const axisY = (x: number) => 1.925 - 0.038 * Math.max(0, x - 12.25)
/**
 * The engine below is drawn on the stations of AC320 p.130 (inlet front 11.00 m) and stands INLET_FRONT - 11 = 0.19 m
 * further aft as one assembly, at the 11.19 m of p.45/p.47 where a320Nacelles.ts registers the nacelle: the skin is
 * measured where the nacelle now is and every shape moves with it.
 */
const ENGINE_AFT = Math.round((INLET_FRONT - 11) * 1000) / 1000

function engine(all: Collector, skin: Cast, side: 1 | -1) {
  const cast: Cast = (o, d, far) => {
    const h = skin(o.clone().setX(o.x + ENGINE_AFT), d, far)
    return h && { ...h, point: h.point.setX(h.point.x - ENGINE_AFT) }
  }
  const out = { add: (part: string, g: THREE.BufferGeometry, m: THREE.Material) => all.add(part, g.translate(ENGINE_AFT, 0, 0), m) }
  const n = side > 0 ? 1 : 2
  const z0 = side * AXIS_Z
  // The same names as the objects they replace, so mapping.json stays as it is.
  const name = (part: string) => `cfm-${n}-${part}`
  const N = 96
  const ang = Array.from({ length: N }, (_, j) => (j / N) * Math.PI * 2)
  const dir = (a: number) => V(0, Math.sin(a), Math.cos(a))
  const yi = 1.85 // centre of the inlet, slightly below the fan's
  // Radius of the existing cowl at a station and angle, measured from the inlet centre.
  const shell = (x: number, a: number) => {
    const d = dir(a)
    const h = cast(V(x, yi, z0).addScaledVector(d, 1.6), d.clone().negate(), 1.2)
    return h && /cfm-\d-(intake|fan-cowl|reverser)/.test(h.node) ? 1.6 - h.point.distanceTo(V(x, yi, z0).addScaledVector(d, 1.6)) : null
  }
  // ---- Intake: lip, inner barrel (AC320 p.130: 11.00 m at the top, 0.36 m further aft at the bottom, throat 1.6 m).
  const rake = (a: number) => 0.36 * (1 - Math.sin(a)) / 2
  const front = ang.map((a) => {
    let x = 11.0 + rake(a) + 0.05
    for (; x < 12; x += 0.01) if (shell(x, a) !== null) break
    const joinX = x + 0.03
    return { x: joinX, r: (shell(joinX, a) ?? 1.0) + 0.0015 }
  })
  // Even out facet noise along the join.
  const even = (list: number[], w = 2) => list.map((_, i) => { let s = 0; for (let k = -w; k <= w; k++) s += list[(i + k + N) % N]; return s / (2 * w + 1) })
  const fx = even(front.map((f) => f.x), 3), fr = front.map((f) => f.r)
  const throat = 0.8
  const rows: THREE.Vector3[][] = []
  const add = (f: (j: number, a: number) => [number, number, number]) => rows.push(ang.map((a, j) => {
    const [x, r, cy] = f(j, a)
    return V(x, cy + Math.sin(a) * r, z0 + Math.cos(a) * r)
  }))
  const hi = (j: number) => Math.max(throat + 0.055, fr[j] - 0.115)
  for (const t of [1, 0.85, 0.7, 0.55, 0.42, 0.3, 0.2, 0.12, 0.06, 0.015, 0]) // outside: join to highlight
    add((j, a) => {
      const x0 = 11.0 + rake(a), u = Math.sqrt(Math.max(0, 1 - (1 - t) ** 2))
      return [lerp(x0, fx[j], t), lerp(hi(j), fr[j], u), yi]
    })
  for (const t of [0.015, 0.06, 0.13, 0.24, 0.4, 0.6, 0.8, 1]) // inside: highlight to throat
    add((j, a) => {
      const x0 = 11.0 + rake(a), u = Math.sqrt(Math.max(0, 1 - (1 - t) ** 2))
      return [lerp(x0, x0 + 0.34, t), lerp(hi(j), throat, u), yi]
    })
  out.add(name('intake'), loft(rows, { orient: 'none' }), paint('lip'))
  const barrel: THREE.Vector3[][] = []
  for (const t of [0, 0.2, 0.4, 0.6, 0.8, 1]) barrel.push(ang.map((a) => {
    const x = lerp(11.34 + rake(a), 12.08, t), r = lerp(throat, 0.868, t * t * (3 - 2 * t)), cy = lerp(yi, axisY(12.08), t)
    return V(x, cy + Math.sin(a) * r, z0 + Math.cos(a) * r)
  }))
  out.add(name('intake'), loft(barrel, { inward: true }), paint('liner'))
  const c = (x: number) => V(x, axisY(x), z0)
  out.add(name('fan'), turn(V(0, 0, 0), V(1, 0, 0), [[12.08, 0.868], [12.2, 0.872], [12.45, 0.874], [12.95, 0.86]], N, { inward: true }).translate(0, axisY(12.3), z0), material('fan-track', '#4d5257', 0.6, 0.2))
  // ---- Fan: 36 blades (AC320 p.129 front view), tip 1.735 m across; spinner tip 0.343 m ahead of the case flange.
  out.add(name('fan'), fanBlades(c(11.93).setX(11.93), {
    blades: 36, hand: 1,
    sections: [
      [0.285, 0.215, 0.43, 18, 0, 0.1], [0.42, 0.2, 0.435, 30, -0.5, 0.07], [0.56, 0.205, 0.425, 41, 0, 0.05], [0.7, 0.22, 0.405, 51, 0.6, 0.036], [0.8, 0.235, 0.385, 57, 1.2, 0.028], [0.862, 0.25, 0.37, 61, 1.8, 0.024],
    ],
  }, 6), paint('fan'))
  const cone = smooth([[11.6, 0.002], [11.66, 0.05], [11.78, 0.135], [11.93, 0.232], [12.05, 0.275], [12.14, 0.287], [12.4, 0.32]])
  out.add(name('spinner'), turn(c(0).setX(0).setY(axisY(12.1)), V(1, 0, 0), [11.6, 11.62, 11.66, 11.72, 11.8, 11.88, 11.96, 12.04, 12.1, 12.16, 12.3, 12.4].map((x) => [x, cone(x)] as [number, number]), 56), paint('spinner'))
  out.add(name('spinner'), swirl(V(0, axisY(12.1), z0), cone, { x0: 11.64, x1: 11.83, turns: 1.2, w0: 0.02, w1: 0.07, start: 0.5, hand: 1 }, 0.002), paint('spiral'))
  // Stator vanes and the dark bay behind the fan.
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2
    const p = (x: number, r: number, t: number) => c(x).add(V(0, Math.sin(a + t / r) * r, Math.cos(a + t / r) * r))
    out.add(name('fan'), loft([0, 1].map((k) => [p(12.66, lerp(0.42, 0.865, k), -0.025), p(12.76, lerp(0.42, 0.865, k), 0), p(12.86, lerp(0.42, 0.865, k), 0.008)]), { closed: false, orient: 'none' }), paint('fanDark'))
  }
  out.add(name('fan'), turn(c(12.9), V(1, 0, 0), [[0, 0.2], [0, 0.88]], 48), paint('darkDuct'))
  // ---- Primary nozzle and centre body (AC320 p.130: 14.76 to 15.96 m, then 0.19 m of centre body).
  const at = (x: number, r: number) => Array.from({ length: 80 }, (_, j) => {
    const a = (j / 80) * Math.PI * 2
    return V(x, axisY(x) + Math.sin(a) * r, z0 + Math.cos(a) * r)
  })
  const start = (() => {
    const list = [0.3, 1.2, 3.6, 4.2, 5.2].map((a) => {
      const d = dir(a), o = c(14.74).addScaledVector(d, 0.8)
      const h = cast(o, d.clone().negate(), 0.5)
      return h ? 0.8 - h.point.distanceTo(o) : null
    }).filter((r): r is number => r !== null && r > 0.4).sort((p, q) => p - q)
    return list.length ? list[Math.floor(list.length / 2)] : 0.58
  })()
  const prof: [number, number][] = [[14.7, start - 0.012], [14.78, start + 0.002], [15.0, lerp(start, 0.33, 0.24)], [15.25, lerp(start, 0.33, 0.47)], [15.5, lerp(start, 0.33, 0.71)], [15.7, lerp(start, 0.33, 0.9)], [15.8, 0.335], [15.85, 0.33], [15.96, 0.328]]
  out.add(name('nozzle'), loft(prof.map(([x, r]) => at(x, r))), paint('nozzle'))
  out.add(name('nozzle'), loft([at(15.96, 0.328), at(15.96, 0.314), at(15.6, 0.318), at(15.0, 0.46)], { inward: true, crease: [1] }), paint('plug'))
  out.add(name('nozzle'), loft([at(14.83, lerp(start, 0.33, 0.06) + 0.003), at(14.845, lerp(start, 0.33, 0.075) + 0.002)]), material('nozzle-joint', '#5f5347', 0.5, 0.7))
  out.add(name('centerbody'), loft([[15.05, 0.27], [15.5, 0.21], [15.8, 0.12], [15.96, 0.072], [16.14, 0.066], [16.15, 0.056], [16.15, 0.0001]].map(([x, r]) => at(x, r)), { crease: [4, 5] }), paint('plug'))
  // ---- Cowl joints on the skin, reverser doors and panels.
  // The cowls of the source leave a gap where their seal was: a flush band closes it, with one fine joint line.
  const closeGap = (part: string, x0: number, x1: number, x: number, keep: RegExp) => {
    const M = 120
    const at = (sx: number) => {
      const rs = Array.from({ length: M }, (_, i) => {
        const o = c(sx).addScaledVector(dir((i / M) * Math.PI * 2), 1.5)
        const h = cast(o, c(sx).sub(o).normalize(), 0.9)
        return h && keep.test(h.node) ? 1.5 - h.point.distanceTo(o) : NaN
      })
      // Under the pylon there is no cowl to measure: carry the neighbours across.
      for (let pass = 0; pass < M; pass++) rs.forEach((r, i) => { if (Number.isNaN(r)) { const n = rs[(i + 1) % M], p = rs[(i + M - 1) % M]; if (!Number.isNaN(n) || !Number.isNaN(p)) rs[i] = Number.isNaN(n) ? p : Number.isNaN(p) ? n : (n + p) / 2 } })
      return rs
    }
    const r0 = at(x0), r1 = at(x1)
    // Where the two cowls really meet, measured on three sides.
    const meets = [0.1, -0.5, Math.PI - 0.1].map((a) => {
      let last = NaN, first = NaN, from = ''
      for (let sx = x0; sx <= x1; sx += 0.002) {
        const o = c(sx).addScaledVector(dir(a), 1.5), h = cast(o, c(sx).sub(o).normalize(), 0.9)
        const m = h && /cfm-\d-(intake|fan-cowl|reverser)/.exec(h.node)?.[1]
        if (!m) continue
        from ||= m
        if (m === from) last = sx
        else if (Number.isNaN(first)) first = sx
      }
      return (last + first) / 2
    }).filter((v) => !Number.isNaN(v)).sort((p, q) => p - q)
    if (meets.length) x = meets[meets.length >> 1]
    const row = (sx: number, lift: number) => Array.from({ length: M }, (_, i) => c(sx).addScaledVector(dir((i / M) * Math.PI * 2), lerp(r0[i], r1[i], (sx - x0) / (x1 - x0)) + lift))
    out.add(name(part), loft([row(x0, -0.003), row(lerp(x0, x1, 0.5), -0.001), row(x1, -0.003)]), paint('white'))
    out.add(name(part), loft([row(x - 0.005, 0.0025), row(x + 0.005, 0.0025)]), joint())
  }
  closeGap('intake', 11.87, 12.05, 11.95, /cfm-\d-(intake|fan-cowl)/)
  closeGap('fan-cowl', 13.13, 13.33, 13.23, /cfm-\d-(fan-cowl|reverser)/)
  // Drawing pixels to metres: A-A 649, B-B 859, D-D 1044; the axis is at y 500 (B-B) and 151 px is a metre.
  const X = (px: number) => px < 859 ? 11.93 + ((px - 649) / 210) * 1.3 : 13.23 + ((px - 859) / 185) * 1.2
  const Y = (py: number, x: number) => axisY(x) + (500 + (x - 13.23) * 4.4 - py) / 151
  const outline = (pts: [number, number][], closed: boolean, part: string, keep: RegExp) => {
    for (const s of [1, -1]) {
      const path = pts.map(([px, py]) => { const x = X(px); return V(x, Y(py, x), z0 + s * 1.5) })
      const g = seam(cast, path, () => V(0, 0, -s), { width: 0.01, step: 0.05, far: 1.5, lift: 0.003, closed, keep: (_, node) => keep.test(node) })
      if (g) out.add(name(part), g, joint())
    }
  }
  outline([[861, 384], [914, 350], [939, 354], [945, 359], [959, 360], [975, 373], [975, 476], [959, 493], [941, 493], [938, 498], [861, 496]], false, 'reverser', /cfm-\d-reverser/)
  outline([[861, 531], [935, 527], [941, 533], [956, 533], [975, 555], [975, 643], [957, 655], [945, 655], [938, 660], [911, 664], [861, 644]], false, 'reverser', /cfm-\d-reverser/)
  outline([[780, 407], [828, 407], [828, 439], [780, 439]], true, 'fan-cowl', /cfm-\d-fan-cowl/)
  outline([[788, 511], [828, 511], [828, 559], [788, 559]], true, 'fan-cowl', /cfm-\d-fan-cowl/)
}

function mainWheels(out: Collector) {
  for (const s of [1, -1] as const) for (const [z, face] of [[4.3, 1], [3.37, -1]] as const)
    wheel(out, 'fit-main-wheels', V(17.84, 0.59, s * z), (s * face) as 1 | -1, { r: 0.587, width: 0.425, rim: 0.272, hub: 0.085, bolts: 16, holes: 9, grooves: 4 }, 56)
}

/** Flap-track fairings: the source's own lengths, at the stations of AC320 p.45. */
function fairings(out: Collector, cast: Cast) {
  for (const f of [{ z: 4.9, x0: 16.81, x1: 19.82, depth: 0.43 }, { z: 8.34, x0: 16.88, x1: 20.4, depth: 0.42 }, { z: 11.97, x0: 18.31, x1: 21.48, depth: 0.38 }]) for (const s of [1, -1] as const) {
    const z = s * f.z
    const under = (x: number) => { const h = cast(V(x, 1.6, z), V(0, 1, 0), 3); return h && h.point.y > 2.2 ? h.point.y : null }
    let te = f.x1
    while (te > f.x0 && under(te) === null) te -= 0.01
    const yTE = under(te - 0.02) ?? 3
    const len = f.x1 - f.x0, aft = f.x1 - te
    const top = (x: number) => (x < te - 0.02 ? (under(x) ?? yTE) + 0.04 : lerp(yTE + 0.015, yTE - f.depth * 0.5, Math.pow(Math.max(0, x - te) / aft, 1.25)))
    const belly = smooth([[0, 0], [0.05, 0.1], [0.15, 0.38], [0.3, 0.74], [0.48, 0.96], [0.6, 1], [0.75, 0.97], [0.88, 0.88], [0.96, 0.78], [1, 0.68]])
    const half = smooth([[0, 0.01], [0.1, 0.075], [0.25, 0.15], [0.45, 0.2], [0.62, 0.205], [0.8, 0.165], [0.92, 0.095], [1, 0.02]])
    const rows: THREE.Vector3[][] = []
    for (let i = 0; i <= 32; i++) {
      const t = i / 32, x = lerp(f.x0, f.x1, t), w = half(t), yt = top(x)
      const yb = Math.min((x < te - 0.02 ? under(x) ?? yTE : yTE) - f.depth * belly(t), yt - 0.025)
      rows.push(Array.from({ length: 19 }, (_, k) => {
        const a = (Math.PI * k) / 18, cs = Math.cos(a), sn = Math.sin(a)
        return V(x, yt - (yt - yb) * Math.pow(sn, 0.64), z + Math.sign(cs) * Math.pow(Math.abs(cs), 0.64) * w)
      }))
    }
    out.add('fit-flap-fairings', loft(rows, { capStart: true, capEnd: true }), paint('wing'))
  }
}

/** Rudder and elevator joints, on the same lines as their picking volumes in mapping.json (AC320 2-2-0 p.44-45). */
function tailJoints(out: Collector, cast: Cast) {
  const rad = Math.PI / 180, a = -25 * rad, b = 20.8 * rad
  for (const side of [1, -1] as const) {
    const at = (u: number, v: number) => V(36.39 + u * Math.cos(a) - v * Math.sin(a), 8.57 + u * Math.sin(a) + v * Math.cos(a), side * 2)
    const g = seam(cast, [at(-1.5, -3.45), at(-1.5, 3.5)], () => V(0, 0, -side), { width: 0.013, step: 0.1, far: 2.2, lift: 0.004, keep: (p) => Math.abs(p.z) < 0.5 && p.y > 5.7 })
    if (g) out.add('fit-rudder-joints', g, joint())
    const el = (u: number, w: number, y: number) => V(36.64 + u * Math.cos(b) + w * Math.sin(b), y, side * (3.16 - u * Math.sin(b) + w * Math.cos(b)))
    for (const d of [1, -1]) for (const l of [[el(-1.25, -3, d > 0 ? 7 : 3), el(-1.25, 3, d > 0 ? 7 : 3)], [el(-1.25, 3, d > 0 ? 7 : 3), el(1.25, 3, d > 0 ? 7 : 3)]]) {
      const e = seam(cast, l, () => V(0, -d, 0), { width: 0.013, step: 0.08, far: 3.5, lift: 0.004, keep: (p, node) => node === 'Cylinder.011' && p.y > 4.5 && p.y < 5.6 })
      if (e) out.add('fit-elevator-joints', e, joint())
    }
  }
}

export function buildA320Exterior(cast: Cast, add: Add) {
  const out = new Collector()
  for (const s of [1, -1] as const) engine(out, cast, s)
  mainWheels(out)
  fairings(out, cast)
  tailJoints(out, cast)
  out.flush(add)
}

// ------------------------------------------------------------------ window surrounds

/** Outline loops of a pane mesh, one per connected pane. */
function paneLoops(doc: Document, frame: THREE.Matrix4, nodeName: string) {
  const node = doc.getRoot().listNodes().find((n) => n.getName() === nodeName)
  if (!node?.getMesh()) throw new Error('missing ' + nodeName)
  const m = worldMatrix(node).premultiply(frame)
  const loops: THREE.Vector3[][] = []
  for (const prim of node.getMesh()!.listPrimitives()) {
    const pos = prim.getAttribute('POSITION')!, idx = Array.from(prim.getIndices()!.getArray()!, Number), el: number[] = []
    const ids = new Map<string, number>(), P: THREE.Vector3[] = []
    const id = Array.from({ length: pos.getCount() }, (_, i) => {
      const p = new THREE.Vector3().fromArray(pos.getElement(i, el)).applyMatrix4(m)
      const k = p.toArray().map((v) => Math.round(v * 800)).join('/')
      let n = ids.get(k)
      if (n === undefined) { n = P.length; ids.set(k, n); P.push(p) }
      return n
    })
    const next = new Map<number, number[]>()
    const count = new Map<string, number>()
    for (let i = 0; i < idx.length; i += 3) for (let k = 0; k < 3; k++) {
      const a = id[idx[i + k]], b = id[idx[i + ((k + 1) % 3)]]
      if (a !== b) count.set(a < b ? a + '_' + b : b + '_' + a, (count.get(a < b ? a + '_' + b : b + '_' + a) ?? 0) + 1)
    }
    for (const [k, c] of count) if (c === 1) {
      const [a, b] = k.split('_').map(Number)
      for (const [u, v] of [[a, b], [b, a]]) next.set(u, [...(next.get(u) ?? []), v])
    }
    const seen = new Set<number>()
    for (const start of next.keys()) {
      if (seen.has(start)) continue
      const loop: number[] = []
      let cur = start, prev = -1
      while (!seen.has(cur)) {
        seen.add(cur); loop.push(cur)
        const step = (next.get(cur) ?? []).find((v) => v !== prev && !seen.has(v))
        if (step === undefined) break
        prev = cur; cur = step
      }
      if (loop.length >= 4) loops.push(loop.map((i) => P[i]))
    }
  }
  return loops
}

/** Depth of a skin as a + bx + cy + dy², fitted to points with the strays left out. */
function sideCurve(points: [number, number, number][]) {
  const terms = (x: number, y: number) => [1, x, y, y * y]
  let k = [0, 0, 0, 0]
  const at = (x: number, y: number) => terms(x, y).reduce((sum, v, i) => sum + v * k[i], 0)
  const middle = points.map((p) => p[2]).sort((a, b) => a - b)[points.length >> 1]
  let use = points.filter((p) => Math.abs(p[2] - middle) < 0.09)
  for (const limit of [0.03, 0.012, 0.006, 0]) {
    // Normal equations, solved by elimination.
    const m = Array.from({ length: 4 }, () => [0, 0, 0, 0, 0])
    for (const [x, y, z] of use) { const f = terms(x, y); f.forEach((a, i) => { f.forEach((b, j) => (m[i][j] += a * b)); m[i][4] += a * z }) }
    for (let i = 0; i < 4; i++) {
      let best = i
      for (let r = i + 1; r < 4; r++) if (Math.abs(m[r][i]) > Math.abs(m[best][i])) best = r
      ;[m[i], m[best]] = [m[best], m[i]]
      for (let r = 0; r < 4; r++) if (r !== i) { const g = m[r][i] / m[i][i]; for (let c = i; c < 5; c++) m[r][c] -= g * m[i][c] }
    }
    k = m.map((row, i) => row[4] / row[i])
    if (limit) use = points.filter(([x, y, z]) => Math.abs(z - at(x, y)) < limit)
  }
  return at
}

/** Clean frames round the cabin windows and seals round the six flight-deck panes. */
export async function buildA320Windows(path: string, frameSpec: Parameters<typeof frameMatrix>[0], cast: Cast, add: Add) {
  const doc = await readDoc(path)
  const frame = frameMatrix(frameSpec)
  const out = new Collector()
  // Cabin windows: one centre and size for each pane.
  {
    const node = doc.getRoot().listNodes().find((n) => n.getName() === 'Cylinder.015')!
    const m = worldMatrix(node).premultiply(frame), el: number[] = []
    const boxes: THREE.Box3[] = []
    for (const prim of node.getMesh()!.listPrimitives()) {
      const pos = prim.getAttribute('POSITION')!
      const pts = Array.from({ length: pos.getCount() }, (_, i) => new THREE.Vector3().fromArray(pos.getElement(i, el)).applyMatrix4(m))
      const idx = prim.getIndices()!.getArray()!
      const bounds = connectedBounds(idx, pts)
      for (const b of new Set(Array.from(idx, (v) => bounds(v)))) boxes.push(b)
    }
    // Pieces of one pane that the simplifier left apart.
    const panes: THREE.Box3[] = []
    for (const b of boxes) {
      const hit = panes.find((q) => q.clone().expandByScalar(0.04).intersectsBox(b))
      if (hit) hit.union(b); else panes.push(b.clone())
    }
    const good = panes.filter((b) => b.max.x - b.min.x > 0.15 && b.max.y - b.min.y > 0.22)
    const w = good.map((b) => b.max.x - b.min.x).sort((a, b) => a - b)[good.length >> 1], h = good.map((b) => b.max.y - b.min.y).sort((a, b) => a - b)[good.length >> 1]
    const frameMat = material('window-frame', '#c3c8cc', 0.42, 0.25, 0.2)
    const seal = material('window-seal', '#1c1f22', 0.75)
    let fixed = 0
    for (const b of good) {
      const cx = (b.min.x + b.max.x) / 2, cy = (b.min.y + b.max.y) / 2, s = b.max.z > 0 ? 1 : -1
      const K = 44
      const spots = (grow: number) => Array.from({ length: K }, (_, i) => {
        const a = (i / K) * Math.PI * 2, e = 2 / 3.1
        const x = cx + Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), e) * (w / 2 + grow), y = cy + Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), e) * (h / 2 + grow)
        return { x, y, q: cast(V(x, y, s * 2.6), V(0, 0, -s), 2) }
      })
      // A ray can slip through the hairline crack between pane and hull: such points go back onto the skin's own curve.
      const skin = sideCurve([-0.013, 0.01, 0.026].flatMap(spots).flatMap((p) => (p.q ? [[p.x - cx, p.y - cy, p.q.point.z] as [number, number, number]] : [])))
      const ring = (grow: number, lift: number) => spots(grow).map(({ x, y, q }) => {
        const z = skin(x - cx, y - cy)
        if (q && Math.abs(q.point.z - z) < 0.008) return q.point.addScaledVector(q.normal, lift)
        fixed++
        return V(x, y, z + s * lift)
      })
      out.add('fit-window-frames', loft([ring(-0.013, 0.0045), ring(-0.002, 0.006)], { orient: 'none' }), seal)
      out.add('fit-window-frames', loft([ring(-0.002, 0.006), ring(0.004, 0.009), ring(0.02, 0.0085), ring(0.026, 0.001)], { orient: 'none' }), frameMat)
    }
    console.log(`a320: ${good.length} cabin window frames, ${w.toFixed(3)} x ${h.toFixed(3)} m, ${fixed} points put back on the skin`)
  }
  // Flight-deck panes: a dark seal and a thin metal retainer follow each pane's own outline.
  {
    const loops = paneLoops(doc, frame, 'Cylinder.005').filter((l) => l.reduce((s, p, i) => s + p.distanceTo(l[(i + 1) % l.length]), 0) > 0.9)
    const retainer = material('windshield-retainer', '#8d949a', 0.45, 0.35)
    const seal = material('window-seal', '#1c1f22', 0.75)
    for (const loop of loops) {
      let pts = loop
      for (let k = 0; k < 2; k++) pts = pts.flatMap((p, i) => { const q = pts[(i + 1) % pts.length]; return [p.clone().lerp(q, 0.25), p.clone().lerp(q, 0.75)] })
      const centre = pts.reduce((s, p) => s.add(p), V(0, 0, 0)).multiplyScalar(1 / pts.length)
      // Mean plane of the pane.
      const nrm = V(0, 0, 0)
      pts.forEach((p, i) => nrm.add(p.clone().sub(centre).cross(pts[(i + 1) % pts.length].clone().sub(centre))))
      nrm.normalize()
      if (nrm.dot(centre.clone().sub(V(3.2, 4.2, 0))) < 0) nrm.negate()
      const ring = (grow: number, lift: number) => pts.map((p, i) => {
        const t = pts[(i + 1) % pts.length].clone().sub(pts[(i - 1 + pts.length) % pts.length]).normalize()
        const side = t.cross(nrm).normalize()
        if (side.dot(p.clone().sub(centre)) < 0) side.negate()
        const q = p.clone().addScaledVector(side, grow)
        const h = cast(q.clone().addScaledVector(nrm, 0.12), nrm.clone().negate(), 0.3)
        return h ? h.point.addScaledVector(h.normal, lift) : q.addScaledVector(nrm, lift)
      })
      out.add('fit-windshield-seals', loft([ring(-0.012, 0.004), ring(0.008, 0.005)], { orient: 'none' }), seal)
      out.add('fit-windshield-seals', loft([ring(0.008, 0.005), ring(0.012, 0.0065), ring(0.034, 0.006), ring(0.038, 0.001)], { orient: 'none' }), retainer)
    }
    console.log(`a320: ${loops.length} flight-deck pane seals`)
  }
  out.flush(add)
}
