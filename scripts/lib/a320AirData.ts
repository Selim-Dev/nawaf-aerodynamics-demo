import { readFileSync } from 'node:fs'
import type { Document } from '@gltf-transform/core'
import * as THREE from 'three'
import { worldMatrix } from './gltf.ts'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

type Side = 1 | -1
type Hit = { point: THREE.Vector3; normal: THREE.Vector3 }
type Cast = (origin: THREE.Vector3, direction: THREE.Vector3, far: number) => Hit | null

// AC320 July 2026 PDF p.119, 2-11-0-991-003-A01. Each side has its own
// nose, ground and scale. The drawing is a locator, not a rigging dimension.
const profiles = {
  left: { nose: 160.97, ground: 277.23, length: 341.72 },
  right: { nose: 463.15, ground: 529.07, length: 341.52 },
}
type Sensor = 'pitot' | 'aoa' | 'tat' | 'static'
type Station = [Sensor, number, Side, number, number]
const stations: Station[] = [
  ['pitot', 1, 1, 188.05, 249.91],
  ['pitot', 3, 1, 188.4, 255.87],
  ['pitot', 2, -1, 435.95, 501.62],
  ['aoa', 1, 1, 231.48, 244.25],
  ['aoa', 3, 1, 222.08, 249.04],
  ['aoa', 2, -1, 392.52, 495.93],
  ['tat', 1, 1, 183.13, 255.98],
  ['tat', 2, -1, 440.88, 507.67],
  ['static', 3, 1, 176.41, 247.39],
  ['static', 3, -1, 447.76, 498.98],
  ['static', 2, 1, 220.48, 256.04],
  ['static', 1, 1, 222.66, 256.04],
  ['static', 1, -1, 403.9, 508.71],
  ['static', 2, -1, 401.74, 508.71],
]

/** A rounded mast or vane. Each row gives height, chord centre, semichord and half-thickness. */
function loft(rows: number[][]) {
  const positions: number[] = [],
    indices: number[] = []
  const count = 24
  for (const [y, cx, rx, rz] of rows) {
    for (let i = 0; i < count; i++) {
      const angle = (i * Math.PI * 2) / count
      positions.push(cx + rx * Math.cos(angle), y, rz * Math.sin(angle))
    }
  }
  for (let row = 1; row < rows.length; row++)
    for (let i = 0; i < count; i++) {
      const a = (row - 1) * count + i,
        b = (row - 1) * count + ((i + 1) % count)
      indices.push(a, a + count, b, b, a + count, b + count)
    }
  const last = (rows.length - 1) * count
  for (let i = 1; i < count - 1; i++) indices.push(last, last + i + 1, last + i)
  const g = new THREE.BufferGeometry()
  g.setIndex(indices)
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.computeVertexNormals()
  return g
}

export function buildA320AirData(
  cast: Cast,
  add: (name: string, geometry: THREE.BufferGeometry, material: THREE.Material) => void,
) {
  const metal = new THREE.MeshStandardMaterial({
    name: 'air-data-satin',
    color: '#b9b5a8',
    roughness: 0.38,
    metalness: 0.57,
  })
  const vane = new THREE.MeshStandardMaterial({
    name: 'angle-vane',
    color: '#484b48',
    roughness: 0.42,
    metalness: 0.52,
  })
  const base = new THREE.MeshStandardMaterial({
    name: 'air-data-plinth',
    color: '#dedfdc',
    roughness: 0.42,
    metalness: 0.24,
  })
  const bore = new THREE.MeshStandardMaterial({ name: 'probe-inlet', color: '#252728', roughness: 0.92 })
  const panelMaterials = new Map<string, THREE.MeshStandardMaterial>()
  const attach = (x: number, y: number, side: Side) => {
    const hit = cast(new THREE.Vector3(x, y, side * 8), new THREE.Vector3(0, 0, -side), 8)
    if (!hit) throw new Error('No A320 fuselage skin at air-data station ' + [x, y, side].join(', '))
    return hit
  }
  for (const [sensor, channel, side, px, py] of stations) {
    const hand = side === 1 ? 'left' : 'right'
    const drawing = profiles[hand],
      scale = 37.57 / drawing.length
    const x = (px - drawing.nose) * scale * side,
      y = (drawing.ground - py) * scale
    const name = 'probe-' + sensor + '-' + channel + (sensor === 'static' ? '-' + hand : '')
    if (sensor === 'static') {
      // SA34 p.19 pictures both ports in one perforated plate. Give each half
      // its own pick geometry and continuous UVs across the photographic seam.
      const paired = channel !== 3,
        tile = (paired ? 'paired-' : 'standby-') + hand
      let paint = panelMaterials.get(tile)
      if (!paint) {
        paint = new THREE.MeshStandardMaterial({
          name: 'static-plate-' + tile,
          roughness: 0.62,
          transparent: true,
        })
        paint.userData.image = {
          data: readFileSync(new URL('../assets/a320-air-data/' + tile + '.png', import.meta.url)),
          mimeType: 'image/png',
        }
        panelMaterials.set(tile, paint)
      }
      const pair = stations.filter(([type, ch, s]) => type === 'static' && ch !== 3 && s === side)
      const pairMid = (pair[0][3] + pair[1][3]) / 2
      const cx = paired ? (pairMid - drawing.nose) * scale * side : x
      const width = paired ? (Math.abs(pair[0][3] - pair[1][3]) * scale * 132) / 34 : 0.31
      const height = paired ? (width * 115) / 132 : 0.34
      const u0 = paired && (x - cx) * side > 0 ? 0.5 : 0
      const u1 = paired ? u0 + 0.5 : 1
      const centre = attach(cx, y, side)
      const horizontal = new THREE.Vector3(side, 0, 0)
        .addScaledVector(centre.normal, -side * centre.normal.x)
        .normalize()
      const vertical = centre.normal.clone().cross(horizontal).normalize()
      const positions: number[] = [],
        uvs: number[] = [],
        indices: number[] = []
      const cols = 8,
        rows = 12
      for (let row = 0; row <= rows; row++)
        for (let col = 0; col <= cols; col++) {
          const u = u0 + ((u1 - u0) * col) / cols,
            v = row / rows
          const tangent = centre.point
            .clone()
            .addScaledVector(horizontal, (u - 0.5) * width)
            .addScaledVector(vertical, (0.5 - v) * height)
          const hit = cast(
            tangent.clone().addScaledVector(centre.normal, 0.15),
            centre.normal.clone().negate(),
            0.45,
          )
          if (!hit) throw new Error('Missing A320 static mounting surface for ' + name)
          positions.push(...hit.point.addScaledVector(centre.normal, 0.0035).toArray())
          uvs.push(u, v)
          if (row && col) {
            const d = row * (cols + 1) + col,
              c = d - 1,
              b = d - cols - 1,
              a = b - 1
            indices.push(a, c, b, b, c, d)
          }
        }
      const plate = new THREE.BufferGeometry()
      plate.setIndex(indices)
      plate.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
      plate.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
      plate.computeVertexNormals()
      add(name, plate, paint)
      continue
    }
    const hit = attach(x, y, side),
      normal = hit.normal
    const aft = new THREE.Vector3(1, 0, 0).addScaledVector(normal, -normal.x).normalize()
    const frame = new THREE.Matrix4().makeBasis(aft, normal, aft.clone().cross(normal)).setPosition(hit.point)
    const batches = new Map<THREE.Material, THREE.BufferGeometry[]>()
    function piece(material: THREE.Material, g: THREE.BufferGeometry) {
      const flat = g.index ? g.toNonIndexed() : g
      flat.deleteAttribute('uv')
      if (!batches.has(material)) batches.set(material, [])
      batches.get(material)!.push(flat)
    }
    if (sensor === 'pitot') {
      piece(
        metal,
        loft([
          [-0.006, 0, 0.115, 0.055],
          [0.007, 0, 0.113, 0.054],
          [0.012, -0.001, 0.104, 0.049],
        ]),
      )
      piece(
        metal,
        loft([
          [0.008, 0, 0.082, 0.045],
          [0.031, -0.002, 0.077, 0.041],
          [0.125, -0.03, 0.061, 0.027],
          [0.151, -0.055, 0.044, 0.019],
        ]),
      )
      // A real opening and recessed dark end remain readable looking aft into the tube.
      const tube = new THREE.LatheGeometry(
        [
          [0.009, -0.32],
          [0.011, -0.32],
          [0.015, -0.16],
          [0.016, -0.045],
        ].map(([r, h]) => new THREE.Vector2(r, h)),
        24,
      )
      piece(metal, tube.rotateZ(-Math.PI / 2).translate(0, 0.143, 0))
      piece(bore, new THREE.CircleGeometry(0.0105, 24).rotateY(-Math.PI / 2).translate(-0.312, 0.143, 0))
    } else if (sensor === 'aoa') {
      piece(
        base,
        loft([
          [-0.007, 0, 0.115, 0.105],
          [0.004, 0, 0.115, 0.105],
          [0.007, 0, 0.111, 0.101],
        ]),
      )
      const tile = 'vane-fasteners-' + hand
      let fasteners = panelMaterials.get(tile)
      if (!fasteners) {
        fasteners = new THREE.MeshStandardMaterial({ name: tile, roughness: 0.55, transparent: true })
        fasteners.userData.image = {
          data: readFileSync(new URL('../assets/a320-air-data/' + tile + '.png', import.meta.url)),
          mimeType: 'image/png',
        }
        panelMaterials.set(tile, fasteners)
      }
      const face = new THREE.PlaneGeometry(0.224, 0.205)
      const uv = face.getAttribute('uv')
      for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i))
      add(
        name,
        face
          .rotateX(-Math.PI / 2)
          .translate(0, 0.0076, 0)
          .applyMatrix4(frame),
        fasteners,
      )
      piece(
        vane,
        loft([
          [0.006, 0, 0.038, 0.038],
          [0.024, 0, 0.036, 0.036],
          [0.033, 0, 0.026, 0.026],
        ]),
      )
      piece(
        vane,
        loft([
          [0.025, 0, 0.023, 0.008],
          [0.06, 0.012, 0.026, 0.006],
          [0.136, 0.065, 0.035, 0.005],
          [0.15, 0.068, 0.03, 0.003],
        ]),
      )
    } else {
      piece(
        metal,
        loft([
          [-0.005, 0, 0.071, 0.064],
          [0.009, 0, 0.07, 0.062],
          [0.014, 0, 0.063, 0.056],
        ]),
      )
      piece(
        metal,
        loft([
          [0.009, 0, 0.047, 0.036],
          [0.047, 0.014, 0.044, 0.031],
          [0.132, 0.04, 0.046, 0.03],
          [0.169, 0.036, 0.046, 0.03],
        ]),
      )
      const lip = new THREE.LatheGeometry(
        [
          [0.021, -0.04],
          [0.026, -0.04],
          [0.029, -0.027],
          [0.028, 0.043],
        ].map(([r, h]) => new THREE.Vector2(r, h)),
        24,
      )
      piece(
        metal,
        lip
          .rotateZ(-Math.PI / 2)
          .scale(1, 0.75, 1)
          .translate(0.005, 0.153, 0),
      )
      piece(
        bore,
        new THREE.CircleGeometry(0.023, 24)
          .rotateY(-Math.PI / 2)
          .scale(1, 0.75, 1)
          .translate(-0.032, 0.153, 0),
      )
    }
    for (const [material, forms] of batches) add(name, mergeGeometries(forms).applyMatrix4(frame), material)
  }
}

/**
 * The source standby markings occupy actual holes in Cylinder.027. Close the
 * slots with the skin's own boundary vertices, normals, UVs and paint before
 * placing the course photograph. A flat cap leaves a hard square in close view.
 */
export function restoreA320StaticSurround(doc: Document, frame: THREE.Matrix4) {
  const nodes = doc.getRoot().listNodes()
  if (!nodes.some((n) => n.getName() === 'Cylinder.018')) return
  const fuselage = nodes.find((n) => n.getName() === 'Cylinder.027')
  if (!fuselage?.getMesh()) throw new Error('A320 standby static ports need the original nose skin')
  const transform = worldMatrix(fuselage).premultiply(frame)
  for (const prim of fuselage.getMesh()!.listPrimitives()) {
    const position = prim.getAttribute('POSITION')!,
      indices = prim.getIndices()!
    const original = indices.getArray()!
    const added: number[] = []
    for (const side of [1, -1]) {
      // Resolve split normal/UV vertices to their common geometric corner.
      const welded = new Map<string, number>(),
        xy = new Map<number, THREE.Vector2>(),
        aliases = new Map<number, number>()
      const v = new THREE.Vector3(),
        raw = [0, 0, 0]
      for (let i = 0; i < position.getCount(); i++) {
        v.fromArray(position.getElement(i, raw)).applyMatrix4(transform)
        if (v.x < 1.45 || v.x > 2.12 || v.y < 2.92 || v.y > 3.7 || v.z * side < 0.6) continue
        const key = v
          .toArray()
          .map((x) => Math.round(x * 2000))
          .join('/')
        const index = welded.get(key) ?? i
        welded.set(key, index)
        aliases.set(i, index)
        xy.set(index, new THREE.Vector2(v.x, v.y))
      }
      const edges = new Map<string, [number, number] | null>()
      for (let i = 0; i < original.length; i += 3)
        for (let j = 0; j < 3; j++) {
          const a = aliases.get(original[i + j]),
            b = aliases.get(original[i + ((j + 1) % 3)])
          if (a === undefined || b === undefined || a === b) continue
          const key = Math.min(a, b) + '/' + Math.max(a, b)
          edges.set(key, edges.has(key) ? null : [a, b])
        }
      const neighbors = new Map<number, number[]>()
      for (const pair of edges.values())
        if (pair)
          for (let j = 0; j < 2; j++) {
            const a = pair[j],
              b = pair[1 - j]
            if (!neighbors.has(a)) neighbors.set(a, [])
            neighbors.get(a)!.push(b)
          }
      const loops: number[][] = [],
        seen = new Set<number>()
      for (const start of neighbors.keys()) {
        if (seen.has(start)) continue
        const loop: number[] = []
        let current = start,
          previous = -1
        while (!seen.has(current)) {
          const next = neighbors.get(current)!
          if (next.length !== 2) throw new Error('Open edge at the A320 standby static-port surround')
          loop.push(current)
          seen.add(current)
          const following = next[0] === previous ? next[1] : next[0]
          previous = current
          current = following
        }
        if (current !== start) throw new Error('Incomplete standby static-port perimeter')
        loops.push(loop)
      }
      const points = (ring: number[]) => ring.map((i) => xy.get(i)!)
      loops.sort((a, b) => Math.abs(THREE.ShapeUtils.area(points(b))) - Math.abs(THREE.ShapeUtils.area(points(a))))
      if (loops.length !== 3) throw new Error('Expected an outline slot and a pickup opening on the A320 nose')
      // The two large loops border a thin slot. The innermost loop has a solid centre.
      for (const [outline, holes] of [
        [loops[0], [loops[1]]],
        [loops[2], []],
      ] as [number[], number[][]][]) {
        const order = outline.concat(...holes)
        for (const tri of THREE.ShapeUtils.triangulateShape(points(outline), holes.map(points))) {
          const [a, b, c] = tri.map((i) => order[i])
          const face = THREE.ShapeUtils.area([xy.get(a)!, xy.get(b)!, xy.get(c)!])
          added.push(a, ...(face * side > 0 ? [b, c] : [c, b]))
        }
      }
    }
    const output = position.getCount() > 65535 ? Uint32Array : Uint16Array
    prim.setIndices(
      doc
        .createAccessor()
        .setType('SCALAR')
        .setArray(new output([...original, ...added]))
        .setBuffer(position.getBuffer()),
    )
  }
}
