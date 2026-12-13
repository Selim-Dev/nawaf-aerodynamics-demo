/**
 * 787-8 with GEnx-1B: engine, pylon and cowl fittings for close views.
 *
 * Sources: 787 ATA 71 (GEnx) p.16-24 (cowl drawing 71-10/21: joint lines, chevrons, vents, latch line, pylon
 * outline; aluminium lip skin; oil door on the right fan cowl; strake on the inboard cowl), ATA 72 p.20-26
 * (18 blades with titanium edges, 48 outlet guide vanes, black cone spinner with a white spiral, 111 in fan)
 * and ATA 78 p.8-21 (nozzle, centre bodies, chevrons). The cowl outline is measured on the source model.
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { band, curve, fanBlades, finishes as F, measuredRadius, nodeSkin, paint, revolve, sheet, smoothProfile, spinner, strake, vanes, type Add, type P3 } from './detailNacelle.ts'
import { borderLoops, fittings, revolveAt, sealBand, type SkinCast } from './detailBoeingParts.ts'

const cowl = paint('cowl-paint', '#ffffff', 0, 0.2)
/** Engine axis of the source model (height, distance out): the cowl is measured around it. */
const Y = 2.795, Z = 10.03
/**
 * 787 ACAP Rev Q (D6-58333, Oct 2025) p.21, 787-8: inlet front 58 ft 3 in (17.76 m) aft of the nose and the engine
 * centreline 31 ft 11 in (9.73 m) from the airplane centreline. The source engine stands 0.25 m aft (inlet front 18.01 m)
 * and 0.30 m outboard (10.03 m), at the same distance ahead of the local wing leading edge. Every engine and pylon
 * shape below is built on the source engine's stations and then moved by this much as one assembly; the pylon
 * meets the wing where it now hangs.
 */
const MOVE_X = -0.25, MOVE_IN = 0.3
const deg = Math.PI / 180

export async function buildB787Engines(path: string, add: Add) {
  const cast = await nodeSkin('b787', path, /^EngineOutside/)
  const wing = await nodeSkin('b787', path, /^1MainWing_79$/)
  for (const side of [1, -1] as const) {
    const id = side > 0 ? 'genx-left' : 'genx-right'
    const put: Add = (name, g, m) => add(name, g.translate(MOVE_X, 0, -side * MOVE_IN), m)
    const rM = measuredRadius(cast, Y, Z, side, [18.5, 18.75, 19, 19.5, 20, 20.5, 21, 21.5, 22, 22.5, 23, 23.35, 23.55])
    const xle = (a: number) => 18.105 - 0.095 * Math.cos(a)
    const rh = (a: number) => 1.45 - 0.09 * Math.cos(a) + 0.03 * Math.sin(a)
    const throat = (a: number) => 1.317 - 0.09 * Math.cos(a) + 0.035 * Math.sin(a)
    const round = (u: number) => Math.sqrt(Math.max(0, 1 - (1 - Math.min(1, u)) ** 2))
    const R = (x: number, a: number) => {
      const u = (x - xle(a)) / 1.9
      const at = Math.max(18.55, x)
      return rh(a) + (rM(at, a) - rh(a)) * round(u) / round((at - xle(a)) / 1.9)
    }
    const C = (x: number, a: number, h = 0): P3 => {
      const r = R(x, a) + h
      return [x, Y + r * Math.cos(a), side * (Z + r * Math.sin(a))]
    }
    const ring = (x: number, r: number, a: number): P3 => [x, Y + r * Math.cos(a), side * (Z + r * Math.sin(a))]

    // Cowl: inlet duct, lip skin and painted cowl in one smooth surface, cut at the joints of the drawing.
    const N = 216
    const angles = Array.from({ length: N }, (_, j) => (j / N) * Math.PI * 2)
    const lipAft = (a: number) => 18.877 - 0.108 * Math.cos(a)
    const sleeve = (a: number) => 21.425 + 0.035 * Math.cos(a)
    // 18 chevrons, 20 degrees apart, tips at 10, 30, 50 ... degrees (71-10/21).
    const edge = (a: number) => {
      const u = a / (20 * deg)
      const notch = (0.5 + 0.5 * Math.cos((u - Math.round(u)) * Math.PI * 2)) ** 0.75
      return 23.92 + 0.03 * Math.cos(a) - 0.3 * notch
    }
    const rows: P3[][] = []
    const mix = (p: number, q: number, t: number) => p + (q - p) * t
    const ease = (t: number) => t * t * (3 - 2 * t)
    for (let i = 0; i <= 5; i++) rows.push(angles.map((a) => ring(mix(18.98, xle(a) + 0.42, i / 5), mix(1.405, throat(a), ease(i / 5)), a)))
    const bandA = rows.length - 1
    for (let i = 1; i <= 7; i++) {
      const t = (i / 7) * Math.PI / 2
      rows.push(angles.map((a) => ring(xle(a) + 0.42 * (1 - Math.sin(t)), rh(a) - (rh(a) - throat(a)) * Math.cos(t), a)))
    }
    for (let i = 1; i <= 11; i++) rows.push(angles.map((a) => C(mix(xle(a), lipAft(a), 1 - Math.cos((i / 11) * Math.PI / 2)), a)))
    const bandB = rows.length - 1
    for (let i = 1; i <= 9; i++) rows.push(angles.map((a) => C(mix(lipAft(a), sleeve(a), i / 9), a)))
    for (const t of [0.18, 0.35, 0.5, 0.63, 0.74, 0.83, 0.9, 0.95, 0.98, 1]) rows.push(angles.map((a) => C(mix(sleeve(a), edge(a), t), a)))
    const [duct, lip, skin] = sheet(rows, true, [bandA, bandB], side > 0)
    put(id + '-inlet', duct, F.liner)
    put(id + '-lip', lip, F.bareLip)
    put(id + '-cowl', skin, cowl)
    // Nozzle inner wall, from the chevron edge forward.
    const inner: P3[][] = [angles.map((a) => C(edge(a), a))]
    for (const [t, gap] of [[0.98, 0.014], [0.95, 0.022], [0.9, 0.03], [0.83, 0.036], [0.74, 0.042], [0.63, 0.05], [0.5, 0.075]] as const) inner.push(angles.map((a) => C(mix(sleeve(a), edge(a), t), a, -gap)))
    for (const x of [21.9, 21.2, 20.3, 19.9]) inner.push(angles.map((a) => ring(x, 1.44 - 0.015 * (22 - x), a)))
    put(id + '-nozzle-wall', sheet(inner, true, undefined, side < 0)[0], F.liner)
    put(id + '-fan-case', revolve([[18.98, 1.405], [19.3, 1.412], [19.9, 1.412]], Y, side * Z), F.shroud)

    // Fan, spinner and outlet guide vanes.
    const fan = fanBlades({ blades: 18, tip: 1.398, hub: 0.4, hubAft: 0.52, x: 19.27, chord: [0.5, 0.63, 0.68], stagger: [14, 39, 60], lean: [0, 4, 4.5, -1], sweep: [0, 0.02, 0.07, 0.03] }, Y, side * Z)
    put(id + '-fan-blades', fan.body, F.blade)
    put(id + '-fan-edges', fan.edge, F.titanium)
    put(id + '-fan-hub', revolve([[19.24, 0.385], [19.27, 0.4], [19.75, 0.52], [19.95, 0.53]], Y, side * Z), F.spinner)
    const cone: [number, number][] = [[18.6, 0], [18.604, 0.02], [18.625, 0.055], [18.7, 0.125], [18.85, 0.228], [19.0, 0.31], [19.13, 0.363], [19.25, 0.395]]
    const spin = spinner(smoothProfile(cone, 26), Y, side * Z, { r0: 0.05, r1: 0.235, w0: 0.035, w1: 0.085, start: -0.5, sweep: -5.6 }, 0.034)
    put(id + '-spinner', spin.body, F.spinner)
    put(id + '-spinner-spiral', spin.spiral, F.spiral)
    put(id + '-guide-vanes', vanes(48, 20, 0.36, [0.7, 0.8], 1.425, 0.1, Y, side * Z), F.vane)
    put(id + '-core-inlet', revolve([[20.08, 0.2], [20.06, 0.5], [20.06, 0.72]], Y, side * Z, 48), F.dark)

    // Core cowl, primary nozzle and the two centre bodies.
    const core: [number, number][] = [[19.86, 0.69], [19.9, 0.715], [20.4, 0.8], [21.2, 0.98], [22.1, 1.07], [22.9, 1.03], [23.5, 0.92], [23.93, 0.845]]
    put(id + '-core-cowl', revolve(smoothProfile(core, 22), Y - 0.02, side * Z, 72), F.core)
    put(id + '-primary-nozzle', revolve([[23.93, 0.85], [24.2, 0.782], [24.5, 0.703], [24.505, 0.694], [24.5, 0.686], [24.2, 0.7], [23.6, 0.72]], Y - 0.04, side * Z, 72), F.exhaust)
    put(id + '-exhaust-duct', revolve([[23.65, 0.72], [23.65, 0.3]], Y - 0.04, side * Z, 48), F.dark)
    put(id + '-centre-body', revolve([...smoothProfile([[23.6, 0.46], [23.95, 0.555], [24.2, 0.572], [24.52, 0.535]], 8), [24.52, 0.53], [25.95, 0.092], [26.06, 0.06], [26.09, 0.045], [26.09, 0.034], [25.9, 0.034]], Y - 0.04, side * Z, 64), F.plug)

    // Joint lines of drawing 71-10/21: lip skin, inlet to fan cowl, fan cowl to thrust reverser, translating sleeve.
    const lines: THREE.BufferGeometry[] = []
    const around = (x: (a: number) => number, w: number, from = 0, to = 360) => {
      const pairs: [P3, P3][] = []
      const n = Math.round((to - from) / 2)
      for (let i = 0; i <= n; i++) {
        const a = (from + ((to - from) * i) / n) * deg
        pairs.push([C(x(a) - w, a, 0.003), C(x(a) + w, a, 0.003)])
      }
      lines.push(band(pairs, false))
    }
    const along = (a: (x: number) => number, x0: number, x1: number, w: number) => {
      const pairs: [P3, P3][] = []
      for (let i = 0; i <= 24; i++) {
        const x = mix(x0, x1, i / 24), r = R(x, a(x))
        pairs.push([C(x, a(x) - w / r, 0.003), C(x, a(x) + w / r, 0.003)])
      }
      lines.push(band(pairs, false))
    }
    around(lipAft, 0.005)
    around((a) => 19.3 + 0.045 * Math.cos(a), 0.006, 8, 352)
    around((a) => 21.19 + 0.035 * Math.cos(a), 0.0045, 10, 350)
    around(sleeve, 0.008, 12, 348)
    for (const s of [1, -1]) {
      along(() => s * 25 * deg, 21.47, 23.5, 0.005)
      along((x) => s * mix(174, 168, (x - 21.4) / 2.2) * deg, 21.4, 23.52, 0.005)
    }
    along(() => Math.PI, 19.26, 23.4, 0.005)
    /** Closed outline around a box or an oval on the cowl. */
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
    const patch = (x: number, a: number, hx: number, hs: number, h: number) =>
      sheet([0, 1, 2].map((i) => [0, 1, 2].map((j) => C(x - hx + i * hx, a + ((j - 1) * hs) / R(x, a), h))), false)[0]
    // Vents on the translating sleeve.
    outline(22.69, 40 * deg, 0.115, 0.066, true)
    outline(22.65, 86 * deg, 0.12, 0.11, true)
    outline(22.65, 150 * deg, 0.115, 0.066, true)
    // Oil tank door on the right fan cowl of both engines (the right side of the aircraft).
    outline(20.69, (side > 0 ? -1 : 1) * 73.5 * deg, 0.26, 0.21, false)
    // Four latches along the bottom of the fan cowl.
    for (const x of [19.43, 19.96, 20.46, 20.96]) outline(x, Math.PI, 0.12, 0.05, false, 0.004)
    put(id + '-cowl-joints', mergeGeometries(lines), F.seam)
    put(id + '-cowl-vent', patch(22.65, 86 * deg, 0.05, 0.034, 0.0035), F.dark)

    // Strake on the inboard fan cowl, where the source model has it.
    const sa = -56 * deg
    const stations = Array.from({ length: 13 }, (_, i) => mix(19.56, 21.2, i / 12))
    put(id + '-strake', strake(
      stations.map((x) => C(x, sa)),
      stations.map((x) => Math.min(0.47, Math.max(0.004, 0.31 * (x - 19.56))) * Math.min(1, (21.26 - x) / 0.1)),
      stations.map(() => [0, Math.cos(sa), side * Math.sin(sa)]),
      stations.map(() => [0, -Math.sin(sa), side * Math.cos(sa)]),
      0.016), cowl)
    // Inlet temperature probe at the top of the inlet (ATA 71 p.18) and the drain fitting under the fan cowl.
    const probeBase = ring(18.72, throat(0) + 0.03, 0)
    put(id + '-inlet-probe', revolveAt(probeBase, [0, -1, 0], [[0, 0.02], [0.1, 0.014], [0.12, 0.008], [0.12, 0]]), F.titanium)
    put(id + '-drain', strake([20.63, 20.69, 20.75, 20.81, 20.86].map((x) => C(x, Math.PI)), [0.03, 0.1, 0.12, 0.12, 0.09], Array(5).fill([0, -1, 0]), Array(5).fill([0, 0, 1]), 0.035), F.grey)

    // Pylon: side outline of 71-10/21, running up into the wing's lower surface.
    const top = curve([[19.7, 4.6], [20.0, 4.735], [20.3, 4.79], [20.8, 4.84], [21.2, 4.85], [22.07, 4.8], [22.95, 4.73], [23.7, 4.69], [24.1, 4.72], [24.44, 4.77], [24.8, 4.92], [25.4, 4.95], [27, 4.9], [28.5, 4.82], [29.4, 4.74], [30.05, 4.66]])
    const bottom = curve([[19.7, 4.5], [20.3, 4.5], [20.8, 4.3], [21.4, 3.55], [23.5, 3.5], [23.9, 3.78], [24.4, 3.66], [25.18, 3.5], [26, 3.45], [27.42, 3.42], [27.8, 3.6], [28.2, 3.86], [29.08, 4.25], [30.05, 4.56]])
    const half = curve([[19.7, 0.03], [20, 0.13], [20.5, 0.2], [21.2, 0.235], [23, 0.25], [25, 0.25], [27, 0.235], [28.2, 0.19], [29.2, 0.11], [30.05, 0.02]])
    const section = (x: number, y0: number, y1: number, w: number, power: number): P3[] =>
      Array.from({ length: 40 }, (_, j) => {
        const t = (j / 40) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t)
        return [x, (y0 + y1) / 2 + ((y1 - y0) / 2) * Math.sign(c) * Math.abs(c) ** power, side * (Z + w * Math.sign(s) * Math.abs(s) ** power)]
      })
    const px = Array.from({ length: 46 }, (_, i) => 19.7 + 10.35 * (i / 45))
    put(id + '-pylon', sheet(px.map((x) => {
      // Keep the top of the box inside the wing, at the station where the moved pylon hangs.
      const under = x > 24.5 ? wing([x + MOVE_X, 0, side * (Z - MOVE_IN)], [0, 1, 0], 8)?.point.y : undefined
      const y1 = under === undefined ? top(x) : Math.max(Math.min(top(x), under + 0.22), under + 0.04)
      return section(x, Math.min(bottom(x), y1 - 0.02), y1, half(x), 0.42)
    }), true, undefined, side < 0)[0], cowl)
    const sx = Array.from({ length: 22 }, (_, i) => 23.55 + 3.95 * (i / 21))
    const low = curve([[23.55, 3.5], [23.9, 3.45], [24.53, 3.27], [25.49, 3.1], [26.3, 3.08], [27.02, 3.1], [27.3, 3.25], [27.5, 3.4]])
    put(id + '-pylon-heat-shield', sheet(sx.map((x) => section(x, low(x), bottom(x) + 0.06, 0.205 * Math.min(1, 0.3 + (27.5 - x) / 0.8), 0.45)), true, undefined, side < 0)[0], F.exhaust)
    // Joint between the forward pylon fairing and the aft pylon (line at 780 of the drawing).
    const jx = 21.46
    const pts = section(jx, bottom(jx), top(jx), half(jx) + 0.003, 0.42).filter((p) => p[1] > 4.3)
    put(id + '-pylon-joint', band(pts.map((p) => [[jx - 0.005, p[1] + 0.003, p[2]], [jx + 0.005, p[1] + 0.003, p[2]]] as [P3, P3]).sort((p, q) => p[0][2] - q[0][2]), false), F.seam)
  }
}

const seal = paint('window-seal', '#33383d', 0.05, 0.7)

/**
 * Fittings on the nose: probes as in 787 training notes 2D p.32-61 and ATA 34 p.11-21 (left side: angle-of-attack
 * vane, temperature probe, one pitot; right side: vane and two pitots), the six static ports of the 787-8 at
 * STA 577 / 620 / 645 (2D p.34-35), and the seals around the flight deck windows (5D p.175).
 */
export async function buildB787Skin(skinPath: string, cast: SkinCast, add: Add) {
  const { at, vane, pitot, tat, staticPort } = fittings(cast, add)
  // Door outlines (the source models the doors as separate leaves) and the radome joint. The lines follow a
  // smooth section of the fuselage measured around each door, lifted over the faces of both skins.
  const axis = 5.2
  const towards = (o: P3, d: P3, far?: number) => {
    const h = cast(new THREE.Vector3(...o), new THREE.Vector3(...d), far)
    return h && { ...h, distance: h.point.distanceTo(new THREE.Vector3(...o)) }
  }
  const section = (x0: number, x1: number) => measuredRadius(towards, axis, 0, 1, [x0 - 0.15, x0 + 0.12, (x0 * 2 + x1) / 3, (x0 + x1 * 2) / 3, x1 - 0.12, x1 + 0.15], 3.4, 5, 3.13)
  const surface = (R: ReturnType<typeof section>, side: number) => {
    const angle = (x: number, y: number) => {
      let a = Math.PI / 2
      for (let i = 0; i < 30; i++) a = Math.acos(Math.max(-1, Math.min(1, (y - axis) / R(x, side > 0 ? a : Math.PI * 2 - a))))
      return a
    }
    return (x: number, y: number, lift: number): P3 => {
      const a = angle(x, y), r = R(x, side > 0 ? a : Math.PI * 2 - a), u: P3 = [0, Math.cos(a), side * Math.sin(a)]
      let top = 0
      for (const dx of [-0.03, 0, 0.03]) for (const da of [-0.011, 0, 0.011]) {
        const d: P3 = [0, Math.cos(a + da), side * Math.sin(a + da)]
        const h = towards([x + dx, axis + d[1] * 3.4, d[2] * 3.4], [0, -d[1], -d[2]], 3)
        const over = h ? 3.4 - h.distance - R(x + dx, side > 0 ? a + da : Math.PI * 2 - a - da) : 0
        if (over < 0.02) top = Math.max(top, over)
      }
      const q = r + top + lift
      return [x, axis + u[1] * q, u[2] * q]
    }
  }
  const softened = (rows: P3[][]) => {
    const n = rows.length
    const out = rows.map((r, i) => r.map((p, k) => p.map((v, d) => v * 0.5 + rows[(i + n - 1) % n][k][d] * 0.25 + rows[(i + 1) % n][k][d] * 0.25) as P3))
    return sheet([...out, out[0]], false)[0]
  }
  const doors: [string, number, [number, number, number, number], number][] = [
    ...([1, -1] as const).flatMap((s) => ([
      [5.711, 7.033, 4.878, 6.893], [14.843, 16.163, 4.826, 6.841], [32.158, 33.478, 4.783, 6.797], [43.478, 44.798, 4.737, 6.751],
    ] as [number, number, number, number][]).map((b) => ['passenger-doors', s, b, 0.24] as [string, number, [number, number, number, number], number])),
    ['cargo-door-forward', -1, [9.779, 12.542, 2.9, 4.6], 0.16],
    ['cargo-door-aft', -1, [36.419, 39.13, 2.8, 4.49], 0.16],
    ['cargo-door-bulk', 1, [41.687, 42.764, 2.85, 4.07], 0.14],
  ]
  for (const [part, side, [x0, x1, y0, y1], r] of doors) {
    const S = surface(section(x0, x1), side)
    const path: P3[][] = []
    const point = (x: number, y: number, nx: number, ny: number) => path.push([-0.011, 0, 0.011].map((k) => S(x + nx * k, y + ny * k, 0.0045)))
    const straight = (ax: number, ay: number, bx: number, by: number, nx: number, ny: number) => {
      const n = Math.max(2, Math.round(Math.hypot(bx - ax, by - ay) / 0.06))
      for (let i = 0; i < n; i++) point(ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n, nx, ny)
    }
    const corner = (cx: number, cy: number, from: number) => {
      for (let i = 0; i < 7; i++) {
        const a = from + (i / 7) * (Math.PI / 2)
        point(cx + r * Math.cos(a), cy + r * Math.sin(a), Math.cos(a), Math.sin(a))
      }
    }
    straight(x1, y0 + r, x1, y1 - r, 1, 0); corner(x1 - r, y1 - r, 0)
    straight(x1 - r, y1, x0 + r, y1, 0, 1); corner(x0 + r, y1 - r, Math.PI / 2)
    straight(x0, y1 - r, x0, y0 + r, -1, 0); corner(x0 + r, y0 + r, Math.PI)
    straight(x0 + r, y0, x1 - r, y0, 0, -1); corner(x1 - r, y0 + r, Math.PI * 1.5)
    add('seam-' + part, softened(path), F.seam)
  }
  {
    const rows: P3[][] = []
    for (let i = 0; i < 160; i++) {
      const a = (i / 160) * Math.PI * 2, out: P3 = [0, Math.cos(a), Math.sin(a)]
      rows.push([-0.008, 0, 0.008].map((w) => {
        const hits = [-0.012, 0, 0.012].map((k) => towards([1.45 + w + k, 4.3 + out[1] * 3.2, out[2] * 3.2], [0, -out[1], -out[2]], 3.2)).filter((h) => !!h)
        const h = towards([1.45 + w, 4.3 + out[1] * 3.2, out[2] * 3.2], [0, -out[1], -out[2]], 3.2) ?? hits[0]!
        return h.point.clone().addScaledVector(h.normal, 0.0055).toArray() as P3
      }))
    }
    add('seam-radome', softened(rows), F.seam)
  }
  for (const side of [1, -1]) {
    vane(3.93, 4.71, side)
    if (side > 0) tat(3.95, 4.01, side)
    else pitot(3.95, 4.01, side)
    pitot(3.93, 3.295, side)
    // Static ports. Stations follow the door 1 and door 2 centres of the model (STA 304 and 658.5 on the aircraft).
    const X = (sta: number) => 6.372 + (sta - 304) * ((15.503 - 6.372) / (658.5 - 304))
    const heightAt = (x: number, half: number) => {
      // Waterline from the stated buttock line: where the skin is that far from the centreline, below the widest point.
      for (let y = 5; y > 2.6; y -= 0.01) {
        const h = at(x, y, side)
        if (h && Math.abs(h.point.z) < half) return y
      }
      return 3.3
    }
    for (const [sta, inches] of [[645, 95], [620, 95], [577, 106]] as const) {
      const x = X(sta), y = heightAt(x, inches * 0.0254)
      staticPort(x, y, side, 0.085)
    }
  }
  // Seals around the six flight deck panes: the borders of the glass, rounded and drawn as a narrow dark band.
  for (const loop of (await borderLoops('b787', skinPath, /^1Window_89$/)).filter((l) => l.every((p) => p[0] < 3.7 && p[1] > 5.4) && l.length > 8)) {
    const g = sealBand(loop, 0.022, 0.012, [3.5, 5.6, 0])
    if (g) add('cockpit-window-seal', g, seal)
  }
}
