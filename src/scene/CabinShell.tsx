/**
 * The cabin lining a pilot sees from a seat: sidewall panels with a reveal and a shade at every
 * window of the model, header panels where the bins stop, the ceiling with its panel joints and
 * light coves, and the carpet with its aisle runners. Like the frames, it is context: drawn only
 * while the camera is inside the cabin, never selected, and clicks on it go no further (a click
 * on the lining clears the selection, as a click on empty space does).
 *
 * Built from the cabin outline of the planning cross-section (cabinSections.ts), the window panes
 * of the model (their stations, sizes and the narrowing of the fuselage towards both ends), and
 * the bins and seat batches of the Cabin system. Window panes too narrow for a cabin window mark a
 * door: the wall stops there, and its end is closed back to the skin.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { acceleratedRaycast, MeshBVH } from 'three-mesh-bvh'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import type { AircraftData } from '../data/aircraft'
import type { Component, System } from '../data/schema'
import { useStore } from '../store'
import { CABIN_SECTIONS, type CabinSection } from './cabinSections'
import { sceneRegistry } from './registry'

type P2 = readonly [number, number]
/** A window pane: centre, width, height, and `zin`, the distance of its innermost point from the centreline. */
interface Pane { x: number; y: number; z: number; w: number; h: number; zin?: number }

const COLOR = {
  wall: new THREE.Color('#e4e1da'),
  dado: new THREE.Color('#bdb9b1'),
  reveal: new THREE.Color('#d8d5ce'),
  lip: new THREE.Color('#9d998f'),
  cap: new THREE.Color('#cfcbc3'),
  ceiling: new THREE.Color('#ecebe6'),
  wash: new THREE.Color('#fbf6ea'),
  joint: new THREE.Color('#c8c4bb'),
  carpet: new THREE.Color('#36404c'),
  runner: new THREE.Color('#4b505b'),
}
/** Light the lining gives back on its own: the coves wash the ceiling, the wall gets less, the floor little. */
const GLOW = new Map<THREE.Color, number>([[COLOR.wall, 0.3], [COLOR.dado, 0.18], [COLOR.reveal, 0.3], [COLOR.lip, 0.12],
  [COLOR.cap, 0.22], [COLOR.ceiling, 0.42], [COLOR.wash, 0.72], [COLOR.joint, 0.3], [COLOR.carpet, 0.06], [COLOR.runner, 0.06]])

class Builder {
  pos: number[] = []
  nor: number[] = []
  col: number[] = []
  glow: number[] = []
  idx: number[] = []
  private a = new THREE.Vector3()
  private b = new THREE.Vector3()
  v(p: THREE.Vector3, n: THREE.Vector3, c: THREE.Color) {
    this.pos.push(p.x, p.y, p.z)
    this.nor.push(n.x, n.y, n.z)
    this.col.push(c.r, c.g, c.b)
    this.glow.push(GLOW.get(c) ?? 0)
    return this.pos.length / 3 - 1
  }
  /** One triangle, its front towards the side its first vertex normal points to. */
  tri(i: number, j: number, k: number) {
    const p = this.pos
    this.a.set(p[j * 3] - p[i * 3], p[j * 3 + 1] - p[i * 3 + 1], p[j * 3 + 2] - p[i * 3 + 2])
    this.b.set(p[k * 3] - p[i * 3], p[k * 3 + 1] - p[i * 3 + 1], p[k * 3 + 2] - p[i * 3 + 2])
    const cross = this.a.cross(this.b)
    if (cross.lengthSq() < 1e-14) return
    const n = this.nor
    if (cross.x * n[i * 3] + cross.y * n[i * 3 + 1] + cross.z * n[i * 3 + 2] < 0) this.idx.push(i, k, j)
    else this.idx.push(i, j, k)
  }
  quad(a: number, b: number, c: number, d: number) {
    this.tri(a, b, c)
    this.tri(a, c, d)
  }
  /** A strip between two rows of equal length. */
  strip(r0: number[], r1: number[]) {
    for (let i = 0; i + 1 < r0.length; i++) this.quad(r0[i], r0[i + 1], r1[i + 1], r1[i])
  }
  geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3))
    g.setAttribute('glow', new THREE.Float32BufferAttribute(this.glow, 1))
    g.setIndex(this.idx)
    g.computeBoundingBox()
    g.computeBoundingSphere()
    return g
  }
}

// ---------- Window panes of the model ----------

/** Every pane vertex in the cabin window band, in aircraft coordinates. `paneMaterial` also takes that material's meshes. */
function paneVertices(floor: number, halfWidth: number, paneMaterial?: string) {
  const out: THREE.Vector3[] = []
  const v = new THREE.Vector3()
  for (const mesh of sceneRegistry.skinMeshes) {
    const base = (mesh.userData.baseMaterial ?? mesh.material) as THREE.Material | THREE.Material[]
    if (Array.isArray(base) || !(base.userData.pane || (paneMaterial && base.name === paneMaterial))) continue
    mesh.updateWorldMatrix(true, false)
    const position = mesh.geometry.getAttribute('position')
    const index = mesh.geometry.index
    const seen = new Uint8Array(position.count)
    const count = index ? index.count : position.count
    for (let i = 0; i < count; i++) {
      const k = index ? index.getX(i) : i
      if (seen[k]) continue
      seen[k] = 1
      v.fromBufferAttribute(position, k).applyMatrix4(mesh.matrixWorld)
      if (v.x > 2.5 && v.y > floor + 0.35 && v.y < floor + 2 && Math.abs(v.z) > halfWidth * 0.6) out.push(v.clone())
    }
  }
  return out
}

const median = (values: number[]) => {
  const s = [...values].sort((a, b) => a - b)
  return s.length ? s[Math.floor(s.length / 2)] : 0
}

/** Panes of one side, forward to aft. A pane split in two by the model is joined again. */
function sidePanes(points: THREE.Vector3[], side: number) {
  const pts = points.filter((p) => Math.sign(p.z) === side).sort((a, b) => a.x - b.x)
  const groups: THREE.Box3[] = []
  for (const p of pts) {
    const g = groups.at(-1)
    if (g && p.x - g.max.x < 0.04) g.expandByPoint(p)
    else groups.push(new THREE.Box3(p.clone(), p.clone()))
  }
  const widths = groups.map((g) => g.max.x - g.min.x).filter((w) => w > 0.15)
  const w0 = median(widths)
  for (let i = 0; i + 1 < groups.length; i++) {
    const a = groups[i], b = groups[i + 1]
    if (a.max.x - a.min.x < w0 * 0.8 && b.max.x - b.min.x < w0 * 0.8 && b.max.x - a.min.x < w0 * 1.3) {
      a.union(b)
      groups.splice(i + 1, 1)
    }
  }
  const panes = groups.map((g): Pane => ({ x: (g.min.x + g.max.x) / 2, y: (g.min.y + g.max.y) / 2,
    z: Math.abs(g.min.z + g.max.z) / 2, w: g.max.x - g.min.x, h: g.max.y - g.min.y,
    zin: Math.min(Math.abs(g.min.z), Math.abs(g.max.z)) }))
  const h0 = median(panes.filter((p) => p.w > 0.15).map((p) => p.h))
  const cabin = panes.filter((p) => p.w > w0 * 0.75 && p.w < w0 * 1.3 && p.h > h0 * 0.7 && p.h < h0 * 1.3)
  const doors = panes.filter((p) => !cabin.includes(p) && p.h > 0.1)
  return { cabin, doors }
}

// ---------- Cabin outline ----------

/** Inward normal of an outline at each point (the outline runs up the wall or inboard across the ceiling). */
function outlineNormals(pts: P2[]) {
  return pts.map((_, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]
    const tz = b[0] - a[0], th = b[1] - a[1], l = Math.hypot(tz, th) || 1
    return [-th / l, tz / l] as P2
  })
}

/** Lateral position of the wall at a height inside the window band (where the wall rises steadily). */
function wallAt(wall: P2[], h: number): P2 {
  for (let i = 0; i + 1 < wall.length; i++) {
    const [z0, h0] = wall[i], [z1, h1] = wall[i + 1]
    if (h1 > h0 && h >= h0 && h <= h1) {
      const t = (h - h0) / (h1 - h0)
      const tz = z1 - z0, th = h1 - h0, l = Math.hypot(tz, th)
      return [z0 + (z1 - z0) * t, Math.atan2(tz / l, -th / l)]
    }
  }
  return [wall[0][0], Math.PI]
}

/** Station-dependent fit of one side: narrowing of the section and lift of the window line. */
function sideFit(panes: Pane[], floor: number) {
  const zRef = median(panes.map((p) => p.z)), hRef = median(panes.map((p) => p.y - floor))
  const at = (x: number, f: (p: Pane) => number) => {
    if (!panes.length) return f({ x: 0, y: floor + hRef, z: zRef, w: 0, h: 0 })
    if (x <= panes[0].x) return f(panes[0])
    for (let i = 0; i + 1 < panes.length; i++) {
      const a = panes[i], b = panes[i + 1]
      if (x <= b.x) return THREE.MathUtils.lerp(f(a), f(b), (x - a.x) / (b.x - a.x))
    }
    return f(panes[panes.length - 1])
  }
  return {
    zRef, hRef,
    scale: (x: number) => at(x, (p) => p.z / zRef),
    lift: (x: number) => at(x, (p) => p.y - floor - hRef),
  }
}

/** Stations along x where a set of components covers the cabin, merged into intervals. */
function cover(items: Component[]) {
  const spans = items.map((c) => [c.position![0] - c.size![0] / 2, c.position![0] + c.size![0] / 2]).sort((a, b) => a[0] - b[0])
  const out: number[][] = []
  for (const s of spans) {
    const last = out.at(-1)
    if (last && s[0] <= last[1] + 0.05) last[1] = Math.max(last[1], s[1])
    else out.push([...s])
  }
  return (x: number) => out.some(([a, b]) => x > a && x < b)
}

interface ShellInput {
  section: CabinSection
  floor: number
  yc: number
  system: System
  points: THREE.Vector3[]
}

type Built = NonNullable<ReturnType<typeof buildShell>>

function buildShell({ section, floor, yc, system, points }: ShellInput) {
  const shell = new Builder(), carpet = new Builder(), lights = new Builder(), glass = new Builder()
  const wall = section.wall
  const top = Math.max(...wall.map(([, h]) => h))
  const sides = ([1, -1] as const).map((side) => ({ side, ...sidePanes(points, side) }))
  const all = sides.flatMap((s) => s.cabin)
  if (all.length < 4) return null
  const pitch = median(sides.flatMap((s) => s.cabin.slice(1).map((p, i) => p.x - s.cabin[i].x)))
  const paneW = median(all.map((p) => p.w)), paneH = median(all.map((p) => p.h))
  const mouthW = paneW + 0.07, mouthH = paneH + 0.07, radius = Math.min(mouthW, mouthH) * 0.44
  const comps = system.components.filter((c) => c.position && c.size)
  const binParts = comps.filter((c) => /bin/.test(c.partId) && c.position![1] > floor + 1.2)
  const sideBin = (side: number) => cover(binParts.filter((c) => c.position![2] * side > 0.6 || (c.mirror && Math.abs(c.position![2]) > 0.6)))
  const centreBin = cover(binParts.filter((c) => Math.abs(c.position![2]) < 0.3))
  // The reference row of the A320 and the window stack of the 787 station are modelled as parts.
  const own = comps.filter((c) => c.partId === 'cabin-upper-liner' || c.partId === 'edw-window-reveal')
    .map((c) => ({ side: Math.sign(c.position![2]) || 1, a: c.position![0] - c.size![0] / 2, b: c.position![0] + c.size![0] / 2 }))
  let xStart = Infinity, xEnd = -Infinity
  const v = new THREE.Vector3(), n = new THREE.Vector3()

  for (const { side, cabin, doors } of sides) {
    const fit = sideFit(cabin, floor)
    const hw = fit.hRef
    const band0 = hw - mouthH / 2 - 0.09, band1 = hw + mouthH / 2 + 0.09
    // The wall outline split at the window band.
    const split: P2[] = []
    for (let i = 0; i < wall.length; i++) {
      const [z, h] = wall[i]
      if (i > 0) {
        const [zp, hp] = wall[i - 1]
        for (const b of [band0, band1]) if ((hp < b && h > b)) split.push([zp + (z - zp) * (b - hp) / (h - hp), b])
      }
      split.push([z, h])
    }
    const splitN = outlineNormals(split)
    const lift = (x: number, h: number) => fit.lift(x) * (h <= hw ? Math.max(0, h / hw) : Math.max(0, (top - h) / (top - hw)))
    const point = (x: number, z: number, h: number) => v.set(x, floor + h + lift(x, h), side * z * fit.scale(x))
    const normal = (nz: number, nh: number) => n.set(0, nh, side * nz).normalize()
    const colourAt = (h: number) => h < 0.34 ? COLOR.dado : h > top - 0.12 ? COLOR.wash : COLOR.wall
    const row = (x: number, from: number, to: number) => {
      const ids: number[] = []
      for (let i = from; i <= to; i++) ids.push(shell.v(point(x, split[i][0], split[i][1]), normal(...splitN[i]), colourAt(split[i][1])))
      return ids
    }
    const iBand0 = split.findIndex(([, h]) => Math.abs(h - band0) < 1e-9), iBand1 = split.findIndex(([, h]) => Math.abs(h - band1) < 1e-9)

    // Runs of window bays between doors. A missing window leaves a plain panel.
    const runs: { x: number; pane?: Pane }[][] = []
    for (let i = 0; i < cabin.length; i++) {
      const p = cabin[i], prev = cabin[i - 1]
      const gap = prev ? p.x - prev.x : Infinity
      const door = prev && doors.some((d) => d.x > prev.x && d.x < p.x)
      if (!prev || door || gap > pitch * 2.6) runs.push([])
      else if (gap > pitch * 1.5) {
        const k = Math.round(gap / pitch) - 1
        for (let j = 1; j <= k; j++) runs.at(-1)!.push({ x: prev.x + (gap * j) / (k + 1) })
      }
      runs.at(-1)!.push({ x: p.x, pane: p })
    }
    // Where the cabin plan runs on past the first and last windows, plain bays carry the wall to its ends.
    if (section.span && runs.length) {
      const [s0, s1] = section.span, first = runs[0], last = runs[runs.length - 1]
      while (first[0].x - pitch / 2 > s0 + 0.05) first.unshift({ x: first[0].x - pitch })
      while (last[last.length - 1].x + pitch / 2 < s1 - 0.05) last.push({ x: last[last.length - 1].x + pitch })
    }

    const endCap = (x: number) => {
      // From the end of the wall back to the skin, the radius taken from the nearest window.
      const p = cabin.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a))
      const r = Math.hypot(p.z, p.y - yc) + 0.02
      const inner: number[] = [], outer: number[] = []
      const nx = new THREE.Vector3(Math.sign(x - p.x) || 1, 0, 0)
      for (const [z, h] of wall) {
        point(x, z, h)
        const dy = v.y - yc, zs = Math.sqrt(Math.max(0, r * r - dy * dy))
        inner.push(shell.v(v, nx, COLOR.cap))
        outer.push(shell.v(v.set(x, v.y, side * Math.max(zs, Math.abs(v.z))), nx, COLOR.cap))
      }
      shell.strip(inner, outer)
    }

    for (const run of runs) {
      const bounds = run.map((b, i) => (i ? (run[i - 1].x + b.x) / 2 : b.x - pitch / 2))
      bounds.push(run[run.length - 1].x + pitch / 2)
      if (section.span && run === runs[0]) bounds[0] = section.span[0]
      if (section.span && run === runs[runs.length - 1]) bounds[bounds.length - 1] = section.span[1]
      xStart = Math.min(xStart, bounds[0])
      xEnd = Math.max(xEnd, bounds[bounds.length - 1])
      for (let i = 0; i < run.length; i++) {
        const xa = bounds[i], xb = bounds[i + 1], bay = run[i]
        if (own.some((o) => o.side === side && bay.x > o.a && bay.x < o.b)) continue
        // Lining below and above the window band.
        shell.strip(row(xa, 0, iBand0), row(xb, 0, iBand0))
        shell.strip(row(xa, iBand1, split.length - 1), row(xb, iBand1, split.length - 1))
        if (!bay.pane) {
          shell.strip(row(xa, iBand0, iBand1), row(xb, iBand0, iBand1))
          continue
        }
        windowBay(shell, xa, xb, bay.pane, { band0, band1, hw, mouthW, mouthH, radius, side, floor, wall, point, lift, shades: section.shades,
          glass: section.paneMaterial ? glass : undefined })
      }
      // A run that ends at a door or at the end of the cabin is closed back to the skin.
      endCap(bounds[0])
      endCap(bounds[bounds.length - 1])
    }
  }
  if (!Number.isFinite(xStart)) return null

  // ---------- Header panels, ceiling and light coves ----------
  const ceiling = section.ceiling
  const joints: number[] = []
  for (let x = xStart + 1.6; x < xEnd - 0.4; x += 1.6) joints.push(x)
  const fits = sides.map(({ cabin }) => sideFit(cabin, floor))
  const scaleAt = (x: number) => (fits[0].scale(x) + fits[1].scale(x)) / 2
  // The ceiling at a station: over a centre-bin gap it runs on level to the centreline; where the
  // side bin stops, a header panel joins it to the top of the wall. Smoothed through its points.
  const smoothCache = new Map<string, P2[]>()
  const ceilingAt = (x: number, header: boolean) => {
    const gap = section.centreFrom !== undefined && !centreBin(x)
    const key = `${gap}${header}`
    let out = smoothCache.get(key)
    if (!out) {
      let o: P2[] = gap ? [...ceiling.slice(0, section.centreFrom), [0, ceiling[section.centreFrom! - 1][1]]] : [...ceiling]
      o = smooth(o)
      if (header) o = [wall[wall.length - 1], ...o]
      smoothCache.set(key, (out = o))
    }
    return out
  }
  for (const { side } of sides) {
    const hasSide = sideBin(side)
    const cuts = new Set([xStart, xEnd, ...joints])
    for (const c of binParts) for (const s of [-1, 1]) cuts.add(c.position![0] + s * c.size![0] / 2)
    const xs = [...cuts].filter((x) => x >= xStart && x <= xEnd).sort((a, b) => a - b)
    for (let i = 0; i + 1 < xs.length; i++) {
      const xa = xs[i], xb = xs[i + 1], mid = (xa + xb) / 2
      if (xb - xa < 0.01) continue
      const header = !hasSide(mid)
      const outline = ceilingAt(mid, header)
      const normals = outlineNormals(outline)
      const rowAt = (x: number) => outline.map(([z, h], k) => {
        const s = scaleAt(x)
        const wash = Math.hypot(z - outline[0][0], h - outline[0][1]) < (header ? 0.75 : 0.3) ? COLOR.wash : COLOR.ceiling
        return shell.v(v.set(x, floor + h, side * z * s), n.set(0, normals[k][1], side * normals[k][0]).normalize(), wash)
      })
      shell.strip(rowAt(xa), rowAt(xb))
      if (!header) {
        // Ceiling light: a glowing edge where the ceiling meets the top of the bin.
        const [z0, h0] = ceiling[0], [z1, h1] = ceiling[1]
        const t = 0.05 / Math.hypot(z1 - z0, h1 - h0)
        const e0: P2 = [z0, h0], e1: P2 = [z0 + (z1 - z0) * t, h0 + (h1 - h0) * t]
        lightStrip(lights, xa, xb, side, floor, scaleAt, e0, e1, -0.004)
      }
    }
    // The light cove of a separate centre panel, and the panel itself.
    if (section.centre) {
      const c = smooth(section.centre), normals = outlineNormals(c)
      const rowAt = (x: number) => c.map(([z, h], k) => shell.v(v.set(x, floor + h, side * z * scaleAt(x)),
        n.set(0, normals[k][1], side * normals[k][0]).normalize(), k < 2 ? COLOR.wash : COLOR.ceiling))
      for (let i = 0; i + 1 < xs.length; i++) shell.strip(rowAt(xs[i]), rowAt(xs[i + 1]))
      const last = ceiling[ceiling.length - 1], before = ceiling[ceiling.length - 2]
      const t = 0.05 / Math.hypot(before[0] - last[0], before[1] - last[1])
      lightStrip(lights, xStart, xEnd, side, floor, scaleAt, [last[0] + (before[0] - last[0]) * t, last[1] + (before[1] - last[1]) * t], last, -0.004)
    }
    // Window light under the bins, at the top of the wall.
    const [zt, ht] = wall[wall.length - 1], [zp, hp] = wall[wall.length - 2]
    const t = 0.05 / Math.hypot(zp - zt, hp - ht)
    for (let i = 0; i + 1 < xs.length; i++) if (hasSide((xs[i] + xs[i + 1]) / 2))
      lightStrip(lights, xs[i], xs[i + 1], side, floor, scaleAt, [zt + (zp - zt) * t, ht + (hp - ht) * t], [zt, ht], -0.004)
    // Panel joints across the ceiling, on the same outline as the panels beside them.
    for (const x of joints) {
      const outline = ceilingAt(x, !hasSide(x)), normals = outlineNormals(outline)
      const rowAt = (xx: number) => outline.map(([z, h], k) => {
        const nz = normals[k][0], nh = normals[k][1]
        return shell.v(v.set(xx, floor + h + nh * 0.0015, side * (z * scaleAt(xx) + nz * 0.0015)), n.set(0, nh, side * nz).normalize(), COLOR.joint)
      })
      shell.strip(rowAt(x - 0.005), rowAt(x + 0.005))
    }
  }
  // Closing panels at both ends of the ceiling, up to the crown.
  const crown = Math.max(...all.map((p) => Math.hypot(p.z, p.y - yc))) + 0.02
  for (const x of [xStart, xEnd]) for (const { side } of sides) {
    const nx = new THREE.Vector3(x === xStart ? 1 : -1, 0, 0)
    const inner: number[] = [], outer: number[] = []
    for (const [z, h] of ceiling) {
      const zz = z * scaleAt(x)
      inner.push(shell.v(v.set(x, floor + h, side * zz), nx, COLOR.cap))
      outer.push(shell.v(v.set(x, Math.max(floor + h, yc + Math.sqrt(Math.max(0, crown * crown - zz * zz))), side * zz), nx, COLOR.cap))
    }
    shell.strip(inner, outer)
  }

  // ---------- Carpet and aisle runners ----------
  const seats = system.components.filter((c) => c.shape === 'seats' && (c.seatPositions?.length ?? 2) > 1)
  const main = seats.reduce<Component | undefined>((a, c) => ((c.seatPositions?.length ?? 0) > (a?.seatPositions?.length ?? 0) ? c : a), undefined)
  const aisles = main ? aisleSpans(main) : []
  const edges = [-1, ...aisles.flat().map((z) => z / wall[0][0]), 1].sort((a, b) => a - b)
  const up = new THREE.Vector3(0, 1, 0)
  for (let x = xStart; x < xEnd - 1e-6; x += 1) {
    const xb = Math.min(xEnd, x + 1)
    for (let i = 0; i + 1 < edges.length; i++) {
      const runner = aisles.some(([a, b]) => Math.abs((edges[i] + edges[i + 1]) / 2 * wall[0][0] - (a + b) / 2) < 1e-6)
      const c = runner ? COLOR.runner : COLOR.carpet
      const q = [[x, edges[i]], [xb, edges[i]], [xb, edges[i + 1]], [x, edges[i + 1]]].map(([xx, e]) =>
        carpet.v(v.set(xx, floor + 0.001, e * wall[0][0] * scaleAt(xx)), up, c))
      carpet.quad(q[0], q[1], q[2], q[3])
    }
  }
  return { shell: shell.geometry(), carpet: carpet.geometry(), lights: lights.geometry(), glass: glass.geometry() }
}

/** A centripetal Catmull-Rom curve through the outline points, one point about every 6 cm. */
function smooth(pts: P2[]): P2[] {
  if (pts.length < 3) return pts
  const out: P2[] = [pts[0]]
  const at = (i: number) => pts[Math.max(0, Math.min(pts.length - 1, i))]
  for (let i = 0; i + 1 < pts.length; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2)
    const d = (a: P2, b: P2) => Math.max(1e-6, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])))
    const t0 = 0, t1 = t0 + d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3)
    const steps = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 0.06))
    for (let s = 1; s <= steps; s++) {
      const t = t1 + (t2 - t1) * (s / steps)
      const lerp = (a: P2, b: P2, ta: number, tb: number): P2 => {
        const u = tb === ta ? 0 : (t - ta) / (tb - ta)
        return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]
      }
      const a1 = lerp(p0, p1, t0, t1), a2 = lerp(p1, p2, t1, t2), a3 = lerp(p2, p3, t2, t3)
      const b1 = lerp(a1, a2, t0, t2), b2 = lerp(a2, a3, t1, t3)
      out.push(s === steps ? p2 : lerp(b1, b2, t1, t2))
    }
  }
  return out
}

/** Lateral spans of the aisles of a seat batch, port to starboard. */
function aisleSpans(c: Component): [number, number][] {
  const seatW = c.seatWidth ?? 0.46, aisle = c.aisle ?? 0.5
  if (!c.blocks) return [[aisle / 2 + 0.03, -aisle / 2 - 0.03]]
  const total = c.blocks.reduce((a, b) => a + b, 0) * seatW + (c.blocks.length - 1) * aisle
  const out: [number, number][] = []
  let z = total / 2
  c.blocks.forEach((count, i) => {
    z -= count * seatW
    if (i < c.blocks!.length - 1) {
      out.push([z + 0.03, z - aisle - 0.03])
      z -= aisle
    }
  })
  return out
}

/** A thin glowing band along the cabin between two points of the outline, slightly inside it. */
function lightStrip(b: Builder, xa: number, xb: number, side: number, floor: number, scaleAt: (x: number) => number, e0: P2, e1: P2, inset: number) {
  const tz = e1[0] - e0[0], th = e1[1] - e0[1], l = Math.hypot(tz, th) || 1
  const nz = -th / l, nh = tz / l
  const n = new THREE.Vector3(0, nh, side * nz).normalize()
  const v = new THREE.Vector3(), c = new THREE.Color('#fff2da')
  const at = (x: number, [z, h]: P2) => b.v(v.set(x, floor + h - nh * inset, side * (z * scaleAt(x) - nz * inset)), n, c)
  b.quad(at(xa, e0), at(xb, e0), at(xb, e1), at(xa, e1))
}

interface BayFit {
  band0: number; band1: number; hw: number; mouthW: number; mouthH: number; radius: number
  side: number; floor: number; wall: P2[]; shades: boolean
  point: (x: number, z: number, h: number) => THREE.Vector3
  lift: (x: number, h: number) => number
  /** Where the model's panes are not drawn as daylight: the sky panel that closes each opening. */
  glass?: Builder
}

const SKY = new THREE.Color('#d6e4f1')

/** Rounded rectangle around (cx, cy), anticlockwise from the right side. */
function roundRect(cx: number, cy: number, w: number, h: number, r: number, n = 4): P2[] {
  const out: P2[] = []
  for (let c = 0; c < 4; c++) {
    const sx = c === 0 || c === 3 ? 1 : -1, sy = c < 2 ? 1 : -1
    for (let i = 0; i <= n; i++) {
      const a = ((c + i / n) * Math.PI) / 2
      out.push([cx + sx * (w / 2 - r) + r * Math.cos(a), cy + sy * (h / 2 - r) + r * Math.sin(a)])
    }
  }
  return out
}

/**
 * One window bay of the wall band: the panel around the window opening, the reveal from the opening
 * to the pane, and the lower edge of the raised shade at the top of the opening.
 */
function windowBay(b: Builder, xa: number, xb: number, pane: Pane, f: BayFit) {
  const { band0, band1, hw, side } = f
  const cx = pane.x, cy = hw
  const hole = roundRect(cx, cy, f.mouthW, f.mouthH, f.radius)
  const angle = ([x, y]: P2) => {
    const a = Math.atan2(y - cy, x - cx)
    return a < 0 ? a + Math.PI * 2 : a
  }
  const corners: P2[] = [[xb, band1], [xa, band1], [xa, band0], [xb, band0]]
  const ray = (a: number): P2 => {
    const dx = Math.cos(a), dy = Math.sin(a)
    const tx = dx > 1e-9 ? (xb - cx) / dx : dx < -1e-9 ? (xa - cx) / dx : Infinity
    const ty = dy > 1e-9 ? (band1 - cy) / dy : dy < -1e-9 ? (band0 - cy) / dy : Infinity
    const t = Math.min(tx, ty)
    return [cx + dx * t, cy + dy * t]
  }
  const v = new THREE.Vector3()
  const normalAt = (h: number) => {
    const [, a] = wallAt(f.wall, h)
    return new THREE.Vector3(0, Math.sin(a), side * Math.cos(a)).normalize()
  }
  const vertex = ([x, h]: P2, c = COLOR.wall) => {
    const [z] = wallAt(f.wall, h)
    return b.v(f.point(x, z, h), normalAt(h), c)
  }
  const inner = hole.map((p) => vertex(p))
  const outer = hole.map((p) => vertex(ray(angle(p))))
  const cornerIds = corners.map((p) => vertex(p))
  const cornerAngles = corners.map(angle)
  for (let i = 0; i < hole.length; i++) {
    const j = (i + 1) % hole.length
    const a0 = angle(hole[i]), a1 = j ? angle(hole[j]) : angle(hole[j]) + Math.PI * 2
    const k = cornerAngles.findIndex((a) => (a > a0 && a < a1) || (a + Math.PI * 2 > a0 && a + Math.PI * 2 < a1))
    if (k < 0) b.quad(inner[i], inner[j], outer[j], outer[i])
    else {
      b.tri(inner[i], inner[j], cornerIds[k])
      b.tri(inner[i], cornerIds[k], outer[i])
      b.tri(inner[j], outer[j], cornerIds[k])
    }
  }
  // Reveal: from the opening in the lining to the pane, its faces turned towards the window axis.
  const mouth = hole.map(([x, h]) => f.point(x, wallAt(f.wall, h)[0], h).clone())
  const glass = roundRect(pane.x, pane.y, pane.w + 0.012, pane.h + 0.012, Math.min(pane.w, pane.h) * 0.4)
    .map(([x, y]) => new THREE.Vector3(x, y, side * (pane.z + 0.006)))
  const mc = mouth.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(mouth.length)
  const gc = glass.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(glass.length)
  const axis = gc.clone().sub(mc).normalize()
  const inward = (p: THREE.Vector3, c: THREE.Vector3) => {
    const r = c.clone().sub(p)
    return r.sub(axis.clone().multiplyScalar(r.dot(axis))).normalize()
  }
  const m = mouth.map((p) => b.v(p, inward(p, mc), COLOR.reveal))
  const g = glass.map((p) => b.v(p, inward(p, gc), COLOR.reveal))
  b.strip([...m, m[0]], [...g, g[0]])
  if (f.glass && pane.zin !== undefined) {
    // A sky panel just inside the pane's innermost point, a little larger than the reveal there: the
    // reveal and the wall hide its edge.
    const zg = side * (pane.zin - 0.004), nIn = new THREE.Vector3(0, 0, -side)
    const centre = f.glass.v(v.set(pane.x, pane.y, zg), nIn, SKY)
    const ring = roundRect(pane.x, pane.y, pane.w + 0.04, pane.h + 0.04, Math.min(pane.w, pane.h) * 0.45)
      .map(([x, y]) => f.glass!.v(v.set(x, y, zg), nIn, SKY))
    for (let i = 0; i < ring.length; i++) f.glass.tri(centre, ring[i], ring[(i + 1) % ring.length])
  }
  if (!f.shades) return
  // The raised shade: only its lower edge shows, just inside the top of the opening.
  const lip = f.mouthW * 0.36, h1 = hw + f.mouthH / 2 - 0.006, h0 = h1 - 0.03
  const [z1] = wallAt(f.wall, h1), [z0] = wallAt(f.wall, h0)
  const nIn = new THREE.Vector3(0, 0, -side)
  const q = [[cx - lip, h0, z0], [cx + lip, h0, z0], [cx + lip, h1, z1], [cx - lip, h1, z1]].map(([x, h, z]) => {
    const p = f.point(x, z, h)
    return b.v(v.set(p.x, p.y, p.z + side * 0.018), nIn, COLOR.lip)
  })
  b.quad(q[0], q[1], q[2], q[3])
}

// ---------- Scene component ----------

const noRaycast = () => null

/** The lining adds part of its own colour as light, per vertex (the `glow` attribute). */
function glowing<T extends THREE.MeshStandardMaterial>(m: T) {
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float glow;\nvarying float vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vGlow;')
  }
  m.customProgramCacheKey = () => 'cabin-glow'
  return m
}

/**
 * The sky seen through a window whose pane the model does not mark (cabinSections `paneMaterial`): the
 * same view-dependent sky and ground as the daylight panes of the other models, at its own depth.
 */
function windowSky() {
  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vDir = world.xyz - cameraPosition;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        float y = normalize(vDir).y;
        vec3 sky = mix(vec3(0.93, 0.96, 0.99), vec3(0.36, 0.60, 0.88), smoothstep(-0.02, 0.5, y));
        vec3 ground = mix(vec3(0.93, 0.96, 0.99), vec3(0.62, 0.68, 0.74), smoothstep(0.0, -0.25, y));
        gl_FragColor = vec4(y > 0.0 ? sky : ground, 1.0);
      }
    `,
    side: THREE.DoubleSide,
  })
}

export function CabinShell({ data, system }: { data: AircraftData; system: System }) {
  const inside = useStore((s) => s.inside)
  const version = useStore((s) => s.sceneVersion)
  const select = useStore((s) => s.select)
  const authorMode = useStore((s) => s.authorMode)
  const section = CABIN_SECTIONS[data.aircraft.id]
  const fuselage = data.aircraft.fuselage
  // Built the first time the camera goes inside, once the model and its panes are in, then kept.
  const [armed, setArmed] = useState(false)
  useEffect(() => { if (inside) setArmed(true) }, [inside])
  const cache = useRef<{ meshes: THREE.Mesh[]; system: System; built: Built | null } | null>(null)
  const built = useMemo(() => {
    void version
    const meshes = sceneRegistry.skinMeshes
    if (!armed || !section || !fuselage || !meshes.length) return null
    if (cache.current && cache.current.meshes === meshes && cache.current.system === system) return cache.current.built
    const out = buildShell({ section, floor: fuselage.floor, yc: fuselage.yc, system, points: paneVertices(fuselage.floor, fuselage.r, section.paneMaterial) })
    if (out) out.shell.boundsTree = new MeshBVH(out.shell)
    cache.current = { meshes, system, built: out }
    return out
  }, [armed, section, fuselage, system, version])
  const materials = useMemo(() => ({
    shell: glowing(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0, side: THREE.DoubleSide })),
    carpet: glowing(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })),
    lights: new THREE.MeshBasicMaterial({ color: '#fff4de', toneMapped: false, side: THREE.DoubleSide }),
    glass: windowSky(),
  }), [])
  useEffect(() => () => { if (built) for (const g of Object.values(built)) g.dispose() }, [built])
  useEffect(() => () => { for (const m of Object.values(materials)) m.dispose() }, [materials])
  // Shown only while the eye is in the cabin itself: an inspection view from above the ceiling or
  // from behind a wall looks through the shell, as the skin lets it.
  const group = useRef<THREE.Group>(null)
  const shown = useRef(false)
  const limits = useMemo(() => section && {
    top: Math.min(...section.ceiling.map(([, h]) => h), ...(section.centre ?? []).map(([, h]) => h)) - 0.03,
    // Distance of the wall from the centreline at a height above the floor; above the wall, the bins.
    side: (h: number) => {
      const w = section.wall
      if (h <= w[0][1]) return w[0][0] - 0.03
      for (let i = 0; i + 1 < w.length; i++) if (w[i + 1][1] > w[i][1] && h >= w[i][1] && h <= w[i + 1][1])
        return w[i][0] + (w[i + 1][0] - w[i][0]) * (h - w[i][1]) / (w[i + 1][1] - w[i][1]) - 0.03
      return section.ceiling[0][0] - 0.03
    },
  }, [section])
  const shell = useMemo(() => {
    const mesh = new THREE.Mesh()
    mesh.raycast = function (raycaster, hits) { if (shown.current) acceleratedRaycast.call(this, raycaster, hits) }
    return mesh
  }, [])
  useFrame(({ camera }) => {
    const g = group.current
    if (!g || !limits || !fuselage) return
    const { y, z } = camera.position
    shown.current = inside && y < fuselage.floor + limits.top && Math.abs(z) < limits.side(y - fuselage.floor)
    g.visible = shown.current
  })
  if (!built) return null
  const absorb = (e: ThreeEvent<PointerEvent>) => e.stopPropagation()
  return (
    <group name="cabin-shell" ref={group} visible={false}>
      <primitive object={shell} geometry={built.shell} material={materials.shell}
        onPointerOver={absorb} onPointerMove={absorb}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation()
          if (e.delta <= 6 && authorMode !== 'route') select(null)
        }} />
      <mesh geometry={built.carpet} material={materials.carpet} raycast={noRaycast} />
      <mesh geometry={built.lights} material={materials.lights} raycast={noRaycast} />
      {built.glass.index!.count > 0 && <mesh geometry={built.glass} material={materials.glass} raycast={noRaycast} />}
    </group>
  )
}
