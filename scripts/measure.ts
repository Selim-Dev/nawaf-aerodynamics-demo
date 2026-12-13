/**
 * Measures a model in the aircraft frame, for the "surfaces" and "fuselage"
 * blocks of aircraft.json (dev tool).
 *
 *   # A lifting surface: leading/trailing edge and thickness at two spanwise stations.
 *   npm run measure -- surface <model.glb> --frame <aircraft.json> --match '<node regex>' [--box x0,y0,z0,x1,y1,z1] \
 *        --span z --at 2.1,17.0          # wing / tailplane: stations along +Z (port side)
 *        --span y --at 5.9,12.0          # fin: stations up the fin
 *   # A fuselage section: centre height, half width and vertical stretch at a station.
 *   npm run measure -- section <model.glb> --frame <aircraft.json> --match '<node regex>' --x 20
 *   # Vertices needed to fit the actual silhouette at the configured home azimuth/elevation.
 *   npm run measure -- outline <model.glb> --frame <aircraft.json>
 *   # Where things are: the box of every node matching a regex.
 *   npm run measure -- box <model.glb> --frame <aircraft.json> --match '<node regex>'
 *
 * Vertices are taken from the nodes whose own or ancestor name matches, and
 * optionally only inside --box. --band <m> sets the slab width around a station
 * (surface: grows by itself on low-poly models; section: default 0.25 m).
 * Prints JSON ready to paste.
 */
import { readFileSync } from 'node:fs'
import type { Node } from '@gltf-transform/core'
import * as THREE from 'three'
import { frameMatrix, readDoc, worldMatrix, type Frame } from './lib/gltf.ts'

const argv = process.argv.slice(2)
const [mode, file] = argv
const opt = (n: string) => {
  const i = argv.indexOf(n)
  return i >= 0 ? argv[i + 1] : undefined
}
if (!mode || !file || !opt('--frame')) {
  console.error('usage: npm run measure -- <surface|section|box> <model.glb> --frame <aircraft.json|json> --match <regex> ...')
  process.exit(1)
}
const frameArg = opt('--frame')!
const frameJson = frameArg.trim().startsWith('{') ? JSON.parse(frameArg) : JSON.parse(readFileSync(frameArg, 'utf8'))
const F = frameMatrix((frameJson.frame ?? frameJson) as Frame)
const re = new RegExp(opt('--match') ?? '.', 'i')
const boxArg = opt('--box')?.split(',').map(Number)
const limit = boxArg ? new THREE.Box3(new THREE.Vector3(boxArg[0], boxArg[1], boxArg[2]), new THREE.Vector3(boxArg[3], boxArg[4], boxArg[5])) : null

const doc = await readDoc(file)
const matches = (n: Node) => {
  for (let p: Node | null = n; p; p = p.getParentNode()) if (re.test(p.getName())) return true
  return false
}
const pts: THREE.Vector3[] = []
for (const node of doc.getRoot().listNodes()) {
  const mesh = node.getMesh()
  if (!mesh || !matches(node)) continue
  const m = worldMatrix(node).premultiply(F)
  for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute('POSITION')
    if (!pos) continue
    const el = [0, 0, 0]
    for (let i = 0; i < pos.getCount(); i++) {
      pos.getElement(i, el)
      const v = new THREE.Vector3(el[0], el[1], el[2]).applyMatrix4(m)
      if (!limit || limit.containsPoint(v)) pts.push(v)
    }
  }
}
if (!pts.length) {
  console.error('no vertices matched')
  process.exit(1)
}
const r2 = (n: number) => Math.round(n * 100) / 100
const r3 = (n: number) => Math.round(n * 1000) / 1000

if (mode === 'outline') {
  const dir = new THREE.Vector3(...frameJson.camera.position).sub(new THREE.Vector3(...frameJson.camera.target)).normalize()
  const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize()
  const up = new THREE.Vector3().crossVectors(dir, right)
  // In camera space the horizontal frustum planes touch the convex hull of
  // (right, depth). The vertical planes touch the hull of (up, depth).
  const vertices = new Set<THREE.Vector3>()
  for (const axis of [right, up]) {
    const points = pts.map((v) => ({ x: v.dot(axis), y: v.dot(dir), v })).sort((a, b) => a.x - b.x || a.y - b.y)
    const chain: typeof points = []
    for (let pass = 0; pass < 2; pass++) {
      chain.length = 0
      for (const p of points) {
        while (chain.length > 1) {
          const [a, b] = [chain[chain.length - 2], chain[chain.length - 1]]
          if ((b.x - a.x) * (p.y - a.y) > (b.y - a.y) * (p.x - a.x)) break
          chain.pop()
        }
        chain.push(p)
      }
      for (const p of chain) vertices.add(p.v)
      points.reverse()
    }
  }
  console.log(JSON.stringify(Array.from(vertices, (v) => v.toArray().map(r3))))
} else if (mode === 'box') {
  const b = new THREE.Box3().setFromPoints(pts)
  console.log(JSON.stringify({ min: b.min.toArray().map(r2), max: b.max.toArray().map(r2), size: b.getSize(new THREE.Vector3()).toArray().map(r2), vertices: pts.length }))
} else if (mode === 'section') {
  const x = Number(opt('--x'))
  const slab = pts.filter((p) => Math.abs(p.x - x) < Number(opt('--band') ?? 0.25))
  const zs = slab.map((p) => p.z)
  const ys = slab.map((p) => p.y)
  const r = (Math.max(...zs) - Math.min(...zs)) / 2
  const yc = (Math.max(...ys) + Math.min(...ys)) / 2
  const ky = (Math.max(...ys) - Math.min(...ys)) / 2 / r
  console.log(JSON.stringify({ yc: r2(yc), r: r2(r), ky: r3(ky), belly: r2(Math.min(...ys)), crown: r2(Math.max(...ys)), vertices: slab.length }))
} else if (mode === 'surface') {
  const axis = (opt('--span') ?? 'z') as 'y' | 'z'
  const [a, b] = (opt('--at') ?? '').split(',').map(Number)
  const thick = axis === 'z' ? 'y' : 'z'
  const at = (s: number) => {
    // Low-poly models have few vertices near any one station: widen the slab until it catches some.
    let band = Number(opt('--band') ?? Math.max(0.12, Math.abs(b - a) * 0.01))
    let slab = pts.filter((p) => Math.abs(p[axis] - s) < band)
    for (let k = 0; k < 6 && slab.length < 12; k++) {
      band *= 2
      slab = pts.filter((p) => Math.abs(p[axis] - s) < band)
    }
    if (!slab.length) throw new Error(`no vertices at ${axis} = ${s}`)
    const le = slab.reduce((m, p) => (p.x < m.x ? p : m))
    const te = slab.reduce((m, p) => (p.x > m.x ? p : m))
    const chord = te.x - le.x
    // Thickness: the largest spread across the surface within the forward 60 % of the chord.
    const front = slab.filter((p) => p.x < le.x + chord * 0.6)
    const t = Math.max(...front.map((p) => p[thick])) - Math.min(...front.map((p) => p[thick]))
    const nearLe = slab.filter((p) => p.x < le.x + chord * 0.04)
    const leMid = nearLe.reduce((s, p) => s + p[thick], 0) / nearLe.length
    const point = axis === 'z' ? [le.x, leMid, s] : [le.x, s, leMid]
    return { le: point.map(r2), chord: r2(chord), tc: r3(t / chord) }
  }
  const root = at(a)
  const tip = at(b)
  console.log(
    JSON.stringify({
      rootLE: root.le,
      rootChord: root.chord,
      tipLE: tip.le,
      tipChord: tip.chord,
      thickness: [Math.min(0.2, root.tc), Math.min(0.2, tip.tc)],
      normal: axis === 'z' ? [0, 1, 0] : [0, 0, 1],
      ...(axis === 'z' ? { mirror: true } : {}),
    }),
  )
} else {
  console.error(`unknown mode ${mode}`)
  process.exit(1)
}
