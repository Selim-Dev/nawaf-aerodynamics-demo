/**
 * Internal systems and compartments, generated from systems.json rather than
 * taken from the model: components are simple shapes, or detailed units when
 * they name a `model` (equipment.ts). Pipes follow filleted paths and are
 * drawn as tubes, ducts, harnesses or shafts (routeGeometry.ts). Only the active system is mounted, so nothing else can be picked.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { perforatedLiner } from './perforatedLiner'
import { CabinShell } from './CabinShell'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { useUi } from '../ui/uiStore'
import { onTrimTrace, trimBranchOpen } from '../ui/trimFeed'
import { onRefuelTrace, pairOpen, valveTank } from '../ui/refuel'
import { hiddenParts, inspectionContext, isolateOnFocus, type AircraftData } from '../data/aircraft'
import type { Component, Route, System, V3 } from '../data/schema'
import { useStore } from '../store'
import { liftingPanel, mergeSimple, surfacePoint } from './geometry'
import { equipmentGeometry, HardwareMaterial, isFurniture } from './equipment'
import { cabinSeatGeometry, flightDeckSeatGeometry, seatGeometry } from './seatGeometry'
import { disposeLooks, lookFor } from './materials'
import { sceneRegistry } from './registry'
import { filletedPath, flowTexture, tubeFor } from './routeCurve'
import { routeKind, routeShape, type LineEnd } from './routeGeometry'
import { InspectionCorners } from './InspectionCorners'

const DEG = Math.PI / 180
const seatInspectionHeight = 0.67

function colorOf(system: System, circuit?: string) {
  return system.circuits?.find((c) => c.id === circuit)?.color ?? system.color
}

function componentMaterial(color: string, volume = false) {
  return new THREE.MeshStandardMaterial({
    color,
    emissive: new THREE.Color(color).multiplyScalar(volume ? 0.5 : 0.25),
    roughness: 0.45,
    metalness: 0.1,
    toneMapped: false,
    ...(volume ? { transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide } : {}),
  })
}

/** Centre of a component in the aircraft frame (unmirrored). */
export function componentCenter(data: AircraftData, c: Component): THREE.Vector3 {
  if (c.shape === 'panel' && c.surface && c.span && c.chord) {
    const s = data.aircraft.surfaces[c.surface]
    if (s) return surfacePoint(s, (c.span[0] + c.span[1]) / 2, (c.chord[0] + c.chord[1]) / 2, 0)
  }
  const p = new THREE.Vector3(...(c.position ?? [0, 0, 0]))
  if (c.half && c.size) {
    const [x, y, z] = c.rotation ?? [0, 0, 0]
    const offset = new THREE.Vector3(0, c.size[1] * (c.half === 'upper' ? .25 : -.25), 0)
    return p.add(offset.applyEuler(new THREE.Euler(x * DEG, y * DEG, z * DEG)))
  }
  if (c.seatPositions) {
    const meanX = c.seatPositions.reduce((sum, seat) => sum + seat[0], 0) / c.seatPositions.length
    // Anchor the inspection dot on a real seat in the port bank nearest mid-cabin.
    const port = c.seatPositions.filter((seat) => seat[1] > 0)
    const nearest = (port.length ? port : c.seatPositions).reduce((a, b) =>
      Math.abs(a[0] - meanX) <= Math.abs(b[0] - meanX) ? a : b)
    return p.add(new THREE.Vector3(nearest[0], 1, nearest[1]))
  }
  if (c.shape === 'seats') {
    // The dot sits over the middle of the port-most block.
    const zs = seatColumns(c)
    const port = zs.slice(0, (c.blocks ?? [c.abreast?.[0] ?? 3])[0])
    p.add(new THREE.Vector3((((c.rows ?? 1) - 1) * (c.pitch ?? 0.75)) / 2, 1.0, port.reduce((a, b) => a + b, 0) / port.length))
  }
  return p
}

/**
 * Lateral positions of the seats in a row, port to starboard. With `blocks`,
 * blocks of seats separated by aisles, centred on the centreline; otherwise
 * the original layout: `abreast` seats either side of one 0.5 m aisle.
 */
function seatColumns(c: Component): number[] {
  const seatW = c.seatWidth ?? 0.46
  if (!c.blocks) {
    const abreast = c.abreast ?? [3, 3]
    const half = (c.aisle ?? 0.5) / 2
    const zs: number[] = []
    for (let k = abreast[0] - 1; k >= 0; k--) zs.push(half + seatW / 2 + k * seatW)
    for (let k = 0; k < abreast[1]; k++) zs.push(-(half + seatW / 2 + k * seatW))
    return zs
  }
  const aisle = c.aisle ?? 0.5
  const total = c.blocks.reduce((a, b) => a + b, 0) * seatW + (c.blocks.length - 1) * aisle
  const zs: number[] = []
  let z = total / 2
  c.blocks.forEach((n, bi) => {
    for (let k = 0; k < n; k++) zs.push(z - seatW / 2 - k * seatW)
    z -= n * seatW + (bi < c.blocks!.length - 1 ? aisle : 0)
  })
  return zs
}

function seatInstances(c: Component, geometry: THREE.BufferGeometry, material: THREE.Material) {
  const columns = seatColumns(c)
  const mesh = new THREE.InstancedMesh(geometry, material, c.seatPositions?.length ?? c.rows! * columns.length)
  const m = new THREE.Matrix4()
  let i = 0
  if (c.seatPositions) {
    for (const [x, z, yaw] of c.seatPositions) mesh.setMatrixAt(i++, m.makeRotationY(yaw * DEG).setPosition(x, 0, z))
  } else {
    for (let row = 0; row < c.rows!; row++)
      for (const z of columns) mesh.setMatrixAt(i++, m.makeTranslation(row * c.pitch!, 0, z))
  }
  mesh.computeBoundingBox()
  mesh.computeBoundingSphere()
  return mesh
}

/** The plain shape of a component. With a `model` it is the pick shape, and equipment.ts draws the visible one. */
export function componentGeometry(data: AircraftData, c: Component): THREE.BufferGeometry {
  const [sx, sy, sz] = c.size ?? [0.3, 0.3, 0.3]
  switch (c.shape) {
    case 'disc':
    case 'plate': {
      let g: THREE.BufferGeometry
      if (c.shape === 'disc') {
        g = new THREE.CircleGeometry(.5, c.half ? 20 : 40, c.half === 'lower' ? Math.PI : 0, c.half ? Math.PI : 2 * Math.PI).scale(sx, sy, 1)
      } else if (c.faceOutline) {
        const contour = c.faceOutline.map(([u, v]) => new THREE.Vector2(u, 1 - v))
        // ShapeGeometry takes its UVs from these unit coordinates. Trim both the visible and pickable surface.
        g = new THREE.ShapeGeometry(new THREE.Shape(contour)).translate(-0.5, -0.5, 0).scale(sx, sy, 1)
      } else {
        g = new THREE.PlaneGeometry(sx, sy)
      }
      const [x0,y0,x1,y1] = c.region ?? [0,0,1,1]
      const uv = g.getAttribute('uv')
      for (let i = 0; i < uv.count; i++) uv.setXY(i, x0 + uv.getX(i) * (x1-x0), 1-y1 + uv.getY(i) * (y1-y0))
      return g
    }
    case 'panel': {
      const surface = data.aircraft.surfaces[c.surface!]
      // A panel on a surface this aircraft does not have (the validator reports it) draws nothing.
      if (!surface) return new THREE.BufferGeometry()
      return liftingPanel(surface, c.span!, c.chord!, {
        shrink: c.thickness ?? 0.72,
        chordSteps: 8,
        spanSteps: 4,
      })
    }
    case 'seats':
      // A batch whose planning layout gives the pan depth gets the class seat; the others keep the simple one.
      return c.seatDepth ? cabinSeatGeometry(c.seatWidth ?? 0.46, c.seatDepth, c.detailedMountSide)
        : seatGeometry(c.seatWidth ?? 0.46, c.seatDepth, c.detailedMountSide)
    case 'seat': {
      const g = c.seatProfile === '787-flight-deck' ? flightDeckSeatGeometry() : seatGeometry(sz)
      g.computeBoundingBox()
      const bounds = g.boundingBox!
      const extent = bounds.getSize(new THREE.Vector3())
      const centre = bounds.getCenter(new THREE.Vector3())
      return g.translate(-centre.x, -centre.y, -centre.z).scale(sx / extent.x, sy / extent.y, sz / extent.z)
    }
    case 'couplingCap': {
      // AC330 5-4-6-991-013-A01 shows three curved openings around the cap rim.
      const cap = new THREE.Shape()
      const radius = sx / 2
      cap.absarc(0, 0, radius, 0, Math.PI * 2, false)
      for (let i = 0; i < 3; i++) {
        const angle = Math.PI / 2 + i * Math.PI * 2 / 3
        const from = angle - 0.26, to = angle + 0.26
        const slot = new THREE.Path()
        slot.absarc(0, 0, radius * 0.89, to, from, true)
        slot.absarc(0, 0, radius * 0.72, from, to, false)
        slot.closePath()
        cap.holes.push(slot)
      }
      return new THREE.ExtrudeGeometry(cap, { depth: sz, bevelEnabled: false, curveSegments: 24 })
        .translate(0, 0, -sz / 2)
    }
    case 'bezel': {
      // The sidewall trim surrounds the visible switch. Its open centre lets
      // the pilot pick the switch face independently from the annular bezel.
      const ring = new THREE.Shape()
      ring.absellipse(0, 0, sx / 2, sy / 2, 0, Math.PI * 2, false, 0)
      const opening = new THREE.Path()
      const rx = c.rimWidth ? sx / 2 - c.rimWidth : sx * 0.35
      const ry = c.rimWidth ? sy / 2 - c.rimWidth : sy * 0.35
      opening.absellipse(0, 0, rx, ry, 0, Math.PI * 2, true, 0)
      ring.holes.push(opening)
      return new THREE.ExtrudeGeometry(ring, { depth: sz, bevelEnabled: false, curveSegments: 16 })
        .translate(0, 0, -sz / 2)
    }
    case 'liner': {
      const profile = new THREE.Shape(c.profile!.map(([z, y]) => new THREE.Vector2(z, y)))
      const g = c.openings ? perforatedLiner(c) : new THREE.ExtrudeGeometry(profile, { depth: sx, bevelEnabled: false })
        .translate(0, 0, -sx / 2).rotateY(-Math.PI / 2)
      if (c.aftSection) {
        const vertices = g.getAttribute('position')
        const { scale, offset } = c.aftSection
        for (let i = 0; i < vertices.count; i++) {
          const t = THREE.MathUtils.clamp(vertices.getX(i) / sx + .5, 0, 1)
          const z = vertices.getZ(i), y = vertices.getY(i)
          vertices.setXYZ(i, vertices.getX(i), THREE.MathUtils.lerp(y, y * scale[1] + offset[1], t),
            THREE.MathUtils.lerp(z, z * scale[0] + offset[0], t))
        }
        g.computeVertexNormals()
      }
      if (!c.stationOffsets?.length) return g
      const copies = [g, ...c.stationOffsets.map((x) => g.clone().translate(x, 0, 0))]
      const batch = mergeSimple(copies)
      copies.forEach((copy) => copy.dispose())
      return batch
    }
    case 'cargoNet': {
      // One open web, clipped to the sloping lining. The pitch represents the
      // training illustration. The compartment end remains visible through it.
      const top = sx / 2, foot = c.bottomWidth! / 2, half = sy / 2
      const perimeter = new THREE.Shape([new THREE.Vector2(-foot, -half), new THREE.Vector2(foot, -half),
        new THREE.Vector2(top, half), new THREE.Vector2(-top, half)])
      const nx = Math.max(2, Math.round(sx / .18)), ny = Math.max(2, Math.round(sy / .18))
      const inset = .011
      for (let row = 0; row < ny; row++) {
        const low = -half + sy * row / ny + inset, high = -half + sy * (row + 1) / ny - inset
        const lowerWidth = THREE.MathUtils.lerp(foot, top, (low + half) / sy)
        const upperWidth = THREE.MathUtils.lerp(foot, top, (high + half) / sy)
        for (let col = 0; col < nx; col++) {
          const a = 2 * col / nx - 1, b = 2 * (col + 1) / nx - 1
          perimeter.holes.push(new THREE.Path([new THREE.Vector2(a * lowerWidth + inset, low),
            new THREE.Vector2(a * upperWidth + inset, high), new THREE.Vector2(b * upperWidth - inset, high),
            new THREE.Vector2(b * lowerWidth - inset, low)]))
        }
      }
      return new THREE.ExtrudeGeometry(perimeter, { depth: sz, bevelEnabled: false }).translate(0, 0, -sz / 2).rotateY(-Math.PI / 2)
    }
    case 'window': {
      const radius = Math.min(c.cornerRadius ?? Math.min(sx, sy) * 0.34, sx / 2, sy / 2)
      const contour = (w: number, h: number, r: number) => {
        const s = new THREE.Shape()
        s.moveTo(-w + r, -h)
        s.lineTo(w - r, -h); s.quadraticCurveTo(w, -h, w, -h + r)
        s.lineTo(w, h - r); s.quadraticCurveTo(w, h, w - r, h)
        s.lineTo(-w + r, h); s.quadraticCurveTo(-w, h, -w, h - r)
        s.lineTo(-w, -h + r); s.quadraticCurveTo(-w, -h, -w + r, -h)
        return s
      }
      const s = contour(sx / 2, sy / 2, radius)
      if (c.rimWidth) {
        const t = c.rimWidth
        s.holes.push(new THREE.Path(contour(sx / 2 - t, sy / 2 - t, Math.max(0, radius - t)).getPoints(6).reverse()))
      }
      for (const opening of c.openings ?? []) {
        const [w, h] = opening.size
        const path = contour(w / 2, h / 2, opening.radius).getPoints(6).reverse()
        for (const point of path) point.set(point.x + opening.center[0], point.y + opening.center[1])
        s.holes.push(new THREE.Path(path))
      }
      const geometry = new THREE.ExtrudeGeometry(s, { depth: sz, bevelEnabled: false, curveSegments: 6 })
      if (c.backSection) {
        const back = c.backSection
        const positions = geometry.getAttribute('position')
        for (let i = 0; i < positions.count; i++) {
          if (positions.getZ(i) <= sz / 2) continue
          positions.setXY(i, positions.getX(i) * back.size[0] / sx + back.offset[0],
            positions.getY(i) * back.size[1] / sy + back.offset[1])
        }
        geometry.computeVertexNormals()
      }
      return geometry.translate(0, 0, -sz / 2)
    }
    case 'box':
      return new THREE.BoxGeometry(sx, sy, sz)
    case 'cylinder':
      if (c.axialProfile) {
        const section = c.axialProfile.map(([station, radius]) => new THREE.Vector2(sx * radius / 2, (station - 0.5) * sy))
        const arc = c.surfacePhotoArc
        const geometry = new THREE.LatheGeometry(section, c.radialSegments ?? 24,
          arc ? arc[0] * DEG : 0, arc ? arc[1] * DEG : 2 * Math.PI).scale(1, 1, sz / sx)
        if (arc) {
          const uv = geometry.getAttribute('uv')
          for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), 1 - uv.getX(i))
        }
        return geometry
      }
      return new THREE.CylinderGeometry(sx / 2, sx / 2, sy, c.radialSegments ?? 24)
    case 'capsule':
      return new THREE.CapsuleGeometry(sx / 2, Math.max(0.001, sy - sx), 6, 16)
    case 'ellipsoid': {
      const g = new THREE.SphereGeometry(0.5, 20, 14)
      g.scale(sx, sy, sz)
      return g
    }
  }
}

interface BuiltItem {
  key: string
  partId: string | null
  label: string
  geometry: THREE.BufferGeometry
  seats?: THREE.InstancedMesh
  /** A fatter invisible tube, so thin pipes are easy to hit. */
  pickGeometry?: THREE.BufferGeometry
  /** Outline for see-through compartments. */
  edges?: THREE.BufferGeometry
  /** Rendering only. Originals retain the bounds, anchors and focus of every piece. */
  batch?: BuiltItem | null
  volume: boolean
  color: string
  material: THREE.MeshStandardMaterial
  /** Set for detailed units and pipes: they light up through this material instead of changing it. */
  hardware?: HardwareMaterial
  position: THREE.Vector3
  rotation: THREE.Euler
  mirror: boolean
  /** Hotspot / focus point (port-side copy for mirrored items). */
  anchor: THREE.Vector3
  route?: { id: string; length: number; flow?: 1 | -1; map?: THREE.Texture }
  preserveFinish?: boolean
  cabinLight?: boolean
  paintedOnPart?: boolean
  illustration?: THREE.Texture
  inspectionImage?: string
  contextPart?: string
  starboard?: boolean
}

function routePoints(data: AircraftData, system: System, r: Route): THREE.Vector3[] {
  const end = (e: string | V3) => {
    if (typeof e !== 'string') return new THREE.Vector3(...e)
    const comp = system.components.find((c) => c.partId === e)
    return comp ? componentCenter(data, comp) : new THREE.Vector3()
  }
  return [end(r.from), ...r.via.map((v) => new THREE.Vector3(...v)), end(r.to)]
}

/** The unit that a pipe starts or ends in. `nearest` gives the point of its visible shape closest to a point. */
function unitAt(system: System, partId: string, unitGeometry: ReadonlyMap<Component, THREE.BufferGeometry>): LineEnd & { nearest?: (p: THREE.Vector3) => THREE.Vector3 } {
  const units = system.components.filter((c) => c.partId === partId && c.position && c.size)
  const boxes = units.map((c) => {
    const [x, y, z] = c.rotation ?? [0, 0, 0]
    const matrix = new THREE.Matrix4().compose(new THREE.Vector3(...c.position!),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(x * DEG, y * DEG, z * DEG)), new THREE.Vector3(1, 1, 1))
    return { matrix, inverse: matrix.clone().invert(), half: c.size!.map((v) => v / 2) }
  })
  const local = new THREE.Vector3()
  const inside = (p: THREE.Vector3) => boxes.some(({ inverse, half }) => {
    local.copy(p).applyMatrix4(inverse)
    return Math.abs(local.x) < half[0] && Math.abs(local.y) < half[1] && Math.abs(local.z) < half[2]
  })
  // The pipe runs to the part's first component: only when that one is detailed does the pipe stop at its surface.
  if (!system.components.find((c) => c.partId === partId)?.model) return { inside }
  const meshes = units.flatMap((c, i) => {
    const geometry = unitGeometry.get(c)
    if (!geometry) return []
    const mesh = new THREE.Mesh(geometry)
    const { matrix, inverse } = boxes[i]
    mesh.matrixWorld.copy(matrix)
    return [{ mesh, inverse }]
  })
  const rayTargets = meshes.map(({ mesh }) => mesh)
  const ray = new THREE.Raycaster()
  return {
    inside,
    meet: (a, b) => {
      ray.far = a.distanceTo(b)
      ray.set(a, b.clone().sub(a).normalize())
      return ray.intersectObjects(rayTargets, false)[0]?.distance
    },
    nearest: (p) => {
      const best = p.clone(), face = new THREE.Triangle(), q = new THREE.Vector3()
      let least = Infinity
      for (const { mesh: { geometry, matrixWorld }, inverse } of meshes) {
        const { array } = geometry.index!, position = geometry.getAttribute('position')
        const own = p.clone().applyMatrix4(inverse)
        for (let i = 0; i < array.length; i += 3) {
          face.setFromAttributeAndIndices(position, array[i], array[i + 1], array[i + 2])
          const d = face.closestPointToPoint(own, q).distanceToSquared(own)
          if (d < least) {
            least = d
            best.copy(q).applyMatrix4(matrixWorld)
          }
        }
      }
      return best
    },
  }
}

/**
 * Two pedals, a probe or a bracketed pump leave most of their box empty, so a pipe towards the middle can pass
 * the visible shape. Such an end is moved onto the shape.
 */
function reachUnit(points: THREE.Vector3[], { inside, meet, nearest }: ReturnType<typeof unitAt>): THREE.Vector3[] {
  if (!meet || !nearest) return points
  let out = 1
  while (out < points.length - 1 && inside(points[out])) out++
  for (let i = out; i > 0; i--) if (meet(points[i], points[i - 1]) !== undefined) return points
  // Where the pipe comes into the unit's box.
  const a = points[out - 1], b = points[out], entry = a.clone(), length = a.distanceTo(b)
  for (let s = 0; s < length && inside(entry); s += 0.02) entry.copy(a).lerp(b, s / length)
  const end = nearest(entry)
  return [end.add(end.clone().sub(entry).setLength(0.004)), ...points.slice(out)]
}

// Only simple, opaque pieces sharing a pick target and visibility rules can
// share a draw. Merge the outline segments independently to retain seams.
function batchFittings(pieces: BuiltItem[]) {
  if (pieces.length < 2) return
  const [first] = pieces
  const solids: THREE.BufferGeometry[] = [], outlines: THREE.BufferGeometry[] = []
  const matrix = new THREE.Matrix4()
  for (const piece of pieces) {
    matrix.makeRotationFromEuler(piece.rotation).setPosition(piece.position)
    solids.push(piece.geometry.clone().applyMatrix4(matrix))
    outlines.push(piece.edges!.clone().applyMatrix4(matrix))
  }
  const geometry = mergeGeometries(solids), edges = mergeGeometries(outlines)
  if (!geometry || !edges) return
  first.batch = { ...first, geometry, edges, position: new THREE.Vector3(), rotation: new THREE.Euler() }
  for (let i = 1; i < pieces.length; i++) pieces[i].batch = null
}

/** Builds a layer one item per step, so the work can be spread over several frames. */
function* buildSystemSteps(data: AircraftData, system: System, anisotropy: number): Generator<BuiltItem[], BuiltItem[]> {
  const items: BuiltItem[] = []
  const illustrations = new Map<string, THREE.Texture>()
  const unitGeometry = new Map<Component, THREE.BufferGeometry>()
  const fittings = new Map<string, BuiltItem[]>()
  const primitives = new Map<string, { geometry: THREE.BufferGeometry; edges: THREE.EdgesGeometry }>()
  // Plain units and pipes of one colour share a material: building a program for
  // each of hundreds of parts made every layer switch stall. Anything that later
  // changes its own material (pictures, glass, seats, volumes, flow) keeps its own.
  const plainMaterials = new Map<string, THREE.MeshStandardMaterial>()
  const plainMaterial = (color: string) => {
    let m = plainMaterials.get(color)
    if (!m) plainMaterials.set(color, (m = componentMaterial(color)))
    return m
  }
  const physicalParts = new Set(system.components.filter((c) => c.color && !c.image).map((c) => c.partId))

  for (const [i, c] of system.components.entries()) {
    const placed = c.shape !== 'panel'
    const volume = c.style === 'volume'
    const r = c.rotation ?? [0, 0, 0]
    const color = c.color ?? colorOf(system, c.circuit)
    const paintedOnPart = c.style === 'decal' && physicalParts.has(c.partId)
    const unit = equipmentGeometry(c)
    if (unit) unitGeometry.set(c, unit)
    const hardware = unit ? new HardwareMaterial(colorOf(system, c.circuit), c.color, !c.color || !isFurniture(c.model!)) : undefined
    const ownMaterial = volume || c.style === 'glazing' || c.shape === 'seat' || c.shape === 'seats' || !!c.image || !!c.inspectionImage ||
      c.style === 'cabinLight'
    const simple = c.color && !unit && !ownMaterial && !c.style && !c.pickOpening &&
      (c.shape === 'box' || (c.shape === 'cylinder' && !c.axialProfile))
    const shapeKey = simple ? [c.shape, c.size, c.radialSegments].join('/') : ''
    const shared = shapeKey ? primitives.get(shapeKey) : undefined
    const geometry = unit ?? shared?.geometry ?? componentGeometry(data, c)
    const edges = shared?.edges ?? (!unit && !paintedOnPart && (volume || c.image || c.color)
      ? new THREE.EdgesGeometry(geometry, c.color ? 30 : 1) : undefined)
    if (shapeKey && edges && !shared) primitives.set(shapeKey, { geometry, edges })
    const material = hardware ?? (ownMaterial ? componentMaterial(color, volume) : plainMaterial(color))
    if (c.style === 'glazing') {
      material.transparent = true
      material.opacity = 0.24
      material.depthWrite = false
      material.roughness = 0.18
    }
    if (c.shape === 'seat' || c.shape === 'seats') {
      material.vertexColors = true
      material.color.set('#e9f0f6')
      material.emissive.set('#0b1017')
      material.roughness = 0.89
      material.metalness = 0.03
    }
    if (c.image) {
      let image = illustrations.get(c.image)
      if (!image) {
        image = new THREE.Texture()
        image.name = c.image
        image.colorSpace = THREE.SRGBColorSpace
        image.anisotropy = anisotropy
        illustrations.set(c.image, image)
      }
      material.map = image
      material.color.set('white')
      material.emissive.set('white')
      material.emissiveIntensity = 0.6
      material.emissiveMap = image
      material.side = THREE.DoubleSide
      material.alphaTest = 0.025
      if (c.style === 'decal') {
        material.transparent = true
        material.depthWrite = false
        material.polygonOffset = true
        material.polygonOffsetFactor = -1
        material.polygonOffsetUnits = -1
      }
    }
    let pickGeometry = unit && !c.reservoirSection ? componentGeometry(data, c) : undefined
    if (c.pickOpening && c.size) {
      const [width, height, depth] = c.size
      // A bezel lies in local XY. A turned coupling runs along local Y.
      if (c.shape === 'bezel') {
        pickGeometry = new THREE.CylinderGeometry(0.5, 0.5, depth, 32)
          .rotateX(Math.PI / 2).scale(width, height, 1)
      } else {
        pickGeometry = new THREE.CylinderGeometry(width / 2, width / 2, height, c.radialSegments ?? 24).scale(1, 1, depth / width)
      }
    }
    items.push({
      key: `c${i}-${c.partId}`,
      partId: c.partId,
      label: c.circuit ?? '',
      geometry,
      pickGeometry,
      seats: c.shape === 'seats' ? seatInstances(c, geometry, material) : undefined,
      edges,
      preserveFinish: !!c.color && !unit,
      cabinLight: c.style === 'cabinLight',
      hardware,
      paintedOnPart,
      volume,
      color,
      material, illustration: material.map ?? undefined, inspectionImage: c.inspectionImage, contextPart: c.contextPart,
      position: placed ? new THREE.Vector3(...c.position!) : new THREE.Vector3(),
      rotation: new THREE.Euler(r[0] * DEG, r[1] * DEG, r[2] * DEG),
      mirror: !!c.mirror,
      starboard: c.side === 'starboard',
      anchor: c.hotspotOffset && c.position
        ? new THREE.Vector3(...c.hotspotOffset).applyEuler(new THREE.Euler(r[0] * DEG, r[1] * DEG, r[2] * DEG))
            .add(new THREE.Vector3(...c.position))
        : componentCenter(data, c),
    })
    if (simple && edges) {
      const item = items[items.length - 1]
      const key = [item.partId, material.uuid, item.label, item.contextPart, item.mirror, item.starboard].join('/')
      const group = fittings.get(key)
      if (group) group.push(item)
      else fittings.set(key, [item])
    }
    yield items
  }
  for (const group of fittings.values()) {
    batchFittings(group)
    yield items
  }

  const freeEnd: LineEnd = { inside: () => false }
  const routeEnds = new Map<string, ReturnType<typeof unitAt>>()
  const atEnd = (end: Route['from']) => {
    if (typeof end !== 'string') return freeEnd
    let unit = routeEnds.get(end)
    if (!unit) {
      unit = unitAt(system, end, unitGeometry)
      routeEnds.set(end, unit)
    }
    return unit
  }
  for (const [i, r] of system.routes.entries()) {
    const points = routePoints(data, system, r)
    const color = r.color ?? colorOf(system, r.circuit)
    const kind = routeKind(system, r)
    const hardware = kind === 'plain' ? undefined : new HardwareMaterial(color)
    const ends = hardware ? [atEnd(r.from), atEnd(r.to)] as const : undefined
    const alignedPoints = ends
      ? reachUnit(reachUnit(points, ends[0]).slice().reverse(), ends[1]).reverse()
      : points
    const path = filletedPath(alignedPoints)
    const material = hardware ?? (r.flow ? componentMaterial(color) : plainMaterial(color))
    const length = path.getLength()
    const pickRadius = r.pickRadius ?? Math.max(r.radius * 3.5, 0.13)
    let map: THREE.Texture | undefined
    if (r.flow) {
      map = flowTexture().clone()
      map.repeat.set(Math.max(1, length / 0.9), 1)
      material.map = map
    }
    let geometry: THREE.BufferGeometry
    if (hardware && ends) {
      const shape = routeShape(kind, path, r.radius, ends)
      geometry = shape.geometry
      hardware.growPipe(shape.near, shape.far)
    } else geometry = tubeFor(path, r.radius)
    const physicalFinish = !!r.color && !r.flow
    items.push({
      key: `r${i}-${r.id}`,
      partId: r.partId ?? null,
      contextPart: r.contextPart,
      label: r.circuit ?? '',
      geometry,
      preserveFinish: physicalFinish,
      hardware,
      edges: physicalFinish ? new THREE.EdgesGeometry(geometry, 32) : undefined,
      pickGeometry: tubeFor(path, Math.max(r.radius, pickRadius), 6),
      volume: false,
      color,
      material,
      position: new THREE.Vector3(),
      rotation: new THREE.Euler(),
      mirror: !!r.mirror,
      anchor: path.getPointAt(0.5),
      route: { id: r.id, length, flow: r.flow, map },
    })
    yield items
  }
  return items
}

function disposeItems(items: BuiltItem[]) {
  for (const texture of new Set(items.map((it) => it.illustration))) texture?.dispose()
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.Material>()
  items.forEach((it) => {
    it.seats?.dispose()
    geometries.add(it.geometry)
    if (it.pickGeometry) geometries.add(it.pickGeometry)
    if (it.edges) geometries.add(it.edges)
    if (it.batch) {
      geometries.add(it.batch.geometry)
      if (it.batch.edges) geometries.add(it.batch.edges)
    }
    it.route?.map?.dispose()
    if (materials.has(it.material)) return
    materials.add(it.material)
    disposeLooks(it.material)
    it.material.dispose()
  })
  geometries.forEach(g => g.dispose())
}

const NO_ITEMS: BuiltItem[] = []

/**
 * Builds a layer in slices of about 10 ms between frames and hands it over when complete.
 * Building hundreds of units and pipes at once froze the view for up to 0.2 s on each switch.
 */
function useBuiltSystem(data: AircraftData, system: System, anisotropy: number, gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
  const [built, setBuilt] = useState<{ system: System; items: BuiltItem[] } | null>(null)
  useEffect(() => {
    let alive = true, done = false
    const steps = buildSystemSteps(data, system, anisotropy)
    let partial: BuiltItem[] = []
    const channel = new MessageChannel()
    const closeChannel = () => {
      channel.port1.close()
      channel.port2.close()
    }
    const slice = () => {
      if (!alive) return
      const end = performance.now() + 10
      for (;;) {
        const r = steps.next()
        if (r.done) {
          done = true
          closeChannel()
          // Compile the layer's shaders in the background where the browser can, then show it.
          const items = r.value, probe = new THREE.Group()
          for (const it of items) {
            if (it.batch !== null) probe.add(it.seats ?? new THREE.Mesh(it.batch?.geometry ?? it.geometry, it.material))
          }
          const show = () => { probe.clear(); if (alive) setBuilt({ system, items }); else disposeItems(items) }
          gl.compileAsync(probe, camera, scene).then(show, show)
          return
        }
        partial = r.value
        if (performance.now() > end) break
      }
      channel.port2.postMessage(0)
    }
    channel.port1.onmessage = slice
    slice()
    return () => {
      alive = false
      closeChannel()
      // A layer left before it was shown is released here; a shown one by SystemMeshes.
      if (!done) disposeItems(partial)
    }
  }, [data, system, anisotropy, gl, scene, camera])
  return built?.system === system ? built.items : NO_ITEMS
}

const noRaycast = () => null

export function SystemsLayer({ data }: { data: AircraftData }) {
  const level = useStore((s) => s.level)
  const activeId = useStore((s) => s.activeSystem)
  const system = level === 'systems' && activeId ? data.systemsById.get(activeId) : undefined
  if (!system) return null
  return (
    <>
      {system.id === 'cabin' && <CabinShell data={data} system={system} />}
      <SystemMeshes key={system.id} data={data} system={system} />
    </>
  )
}

// The cockpit faces forward (-X). The three teaching motions rotate rigid
// parts around their own pivots. Amounts exaggerate direction for visibility.
function poseInput(base: THREE.BufferGeometry, mode: string) {
  const geometry = base.clone()
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const point = new THREE.Vector3()
  const direction = mode === 'left' ? 1 : -1
  const pitch = mode === 'push' || mode === 'pull'
  const joints: { name: string; first: number; end: number; pivot: THREE.Vector3 }[] = base.userData.joints
  for (const { name, first, end, pivot } of joints) {
    const rotation = new THREE.Matrix4()
    if (pitch) rotation.makeRotationZ(mode === 'push' ? 0.14 : -0.14)
    else if (name === 'wheel') rotation.makeRotationX(direction * 0.42)
    else if (name === 'column') continue
    else rotation.makeRotationZ((name === 'left' ? -1 : 1) * direction * 0.19)
    for (let i = first; i < end; i++) {
      point.fromBufferAttribute(position, i).sub(pivot).applyMatrix4(rotation).add(pivot)
      position.setXYZ(i, point.x, point.y, point.z)
      point.fromBufferAttribute(normal, i).transformDirection(rotation)
      normal.setXYZ(i, point.x, point.y, point.z)
    }
  }
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}

function SystemMeshes({ data, system }: { data: AircraftData; system: System }) {
  const lang = useStore((s) => s.lang)
  const selected = useStore((s) => s.selected)
  const seatPoint = useStore((s) => s.selected === s.focus.partId ? s.focus.seatPoint : undefined)
  const flow = useStore((s) => s.flow)
  const setHovered = useStore((s) => s.setHovered)
  const select = useStore((s) => s.select)
  const bumpScene = useStore((s) => s.bumpScene)
  const authorMode = useStore((s) => s.authorMode)
  const invalidate = useThree((s) => s.invalidate)
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera)
  const items = useBuiltSystem(data, system, Math.min(8, gl.capabilities.getMaxAnisotropy()), gl, scene, camera)
  const inputLesson = selected ? data.partsById.get(selected)?.flightInputLesson : undefined
  const inputMode = useUi(s => inputLesson && s.lessons[inputLesson])
  const posed = useMemo(() => {
    if (!inputLesson || !inputMode || inputMode === 'neutral') return
    const frames = new Map<THREE.BufferGeometry, THREE.BufferGeometry>()
    for (const item of items) {
      if (!item.geometry.userData.joints || frames.has(item.geometry) || !item.partId ||
        data.partsById.get(item.partId)?.flightInputLesson !== inputLesson) continue
      frames.set(item.geometry, poseInput(item.geometry, inputMode))
    }
    return frames
  }, [items, data, inputMode, inputLesson])
  useEffect(() => () => posed?.forEach(geometry => geometry.dispose()), [posed])
  const pickMaterial = useMemo(() => new THREE.MeshBasicMaterial({
    colorWrite: false, depthWrite: false, transparent: true, opacity: 0,
  }), [])
  // Pick the far face of a compartment so its contents win a nearer hit.
  const volumePickMaterial = useMemo(() => {
    const material = pickMaterial.clone()
    material.side = THREE.BackSide
    return material
  }, [pickMaterial])
  useEffect(() => () => { pickMaterial.dispose(); volumePickMaterial.dispose() }, [pickMaterial, volumePickMaterial])
  const isolated = useStore((s) => s.isolate)
  const selectedItem = selected ? items.find((it) => it.partId === selected) : undefined
  const selectedBounds = useStore((s) => s.selected
    ? sceneRegistry.sysNear.get(s.selected) ?? sceneRegistry.sysBounds.get(s.selected)
    : undefined)
  const hidden = useMemo(() => hiddenParts(system, selected), [system, selected])
  const members = selected ? data.partsById.get(selected)?.members : undefined
  const inside = useStore((s) => s.inside)
  // A group inspection keeps the same mounting surfaces as inspecting its members individually.
  const memberMounts = useMemo(() => {
    const mounts = new Set<string>()
    if (members) for (const item of items) {
      if (!item.route && item.contextPart && item.partId && members.includes(item.partId)) mounts.add(item.contextPart)
    }
    return mounts
  }, [items, members])
  const nearby = inspectionContext(system, selected)
  const neighbors = selected ? data.partsById.get(selected)?.inspectionNeighbors : undefined
  const assembly = selectedItem?.illustration
  // A housing can be built before its textured placard. Inspecting a plug also
  // keeps the identification on its mounting face at the available resolution.
  const inspectionFace = useMemo(() => {
    if (!selectedItem || selectedItem.inspectionImage) return selectedItem
    return items.find((it) => it.partId === selectedItem.partId && it.inspectionImage) ??
      (selectedItem.contextPart && !hidden.has(selectedItem.contextPart)
        ? items.find((it) => it.partId === selectedItem.contextPart && it.inspectionImage) : undefined)
  }, [items, selectedItem, hidden])
  const inspectionImage = inspectionFace?.inspectionImage
  const inspectionBase = inspectionFace?.illustration
  const cornerBounds = authorMode === 'off' && selectedItem && !selectedItem.route && !selectedItem.seats && !selectedItem.volume &&
    selectedBounds && selectedBounds.min.distanceToSquared(selectedBounds.max) < 4 ? selectedBounds : undefined
  const isolate = !!selected && (isolated ?? isolateOnFocus(data, system, selected))
  const renderItems = useMemo(() => items.filter(it => it.batch !== null).map(it => it.batch ?? it), [items])
  const visibleItems = useMemo(() => renderItems.filter((it) =>
    (!it.partId || !hidden.has(it.partId)) &&
    // See-through compartments would tint the cabin for a pilot standing in it.
    !(inside && it.volume && it.partId !== selected) &&
    (!isolate || selected === it.partId || (it.partId && (members?.includes(it.partId) || memberMounts.has(it.partId) || nearby?.includes(it.partId)
      // Keep the short plumbing mounted on this same assembly with its
      // neighbouring fittings. Exclude the rest of the aircraft-wide runs.
      || (neighbors?.includes(it.partId) && (!it.route ||
        (it.contextPart && it.contextPart === selectedItem?.contextPart))))) ||
      selectedItem?.contextPart === it.partId || it.contextPart === selected ||
      (it.contextPart && members?.includes(it.contextPart)) || (assembly && it.illustration === assembly))
  ), [renderItems, hidden, isolate, selected, members, memberMounts, nearby, neighbors, selectedItem, assembly, inside])
  const requested = useMemo(() => new Set<THREE.Texture>(), [items])
  useLayoutEffect(() => {
    const lamps = visibleItems.filter(it => it.cabinLight)
    if (!lamps.length) return
    // Keep the comparison local to the four sample strips and out of all
    // other cabin materials. The control is illustrative, not photometric.
    const setLevel = (percent = 30) => {
      for (const lamp of lamps) {
        lamp.material.color.setScalar(0.035)
        lamp.material.emissive.set(lamp.color)
        lamp.material.emissiveIntensity = percent / 100
      }
      invalidate()
    }
    setLevel(useUi.getState().lessons.cabinBrightness)
    return useUi.subscribe((s, previous) => {
      if (s.lessons.cabinBrightness !== previous.lessons.cabinBrightness) setLevel(s.lessons.cabinBrightness)
    })
  }, [visibleItems, invalidate])
  useEffect(() => () => requested.clear(), [requested])
  useEffect(() => {
    const loader = new THREE.ImageLoader()
    for (const item of visibleItems) {
      const texture = item.illustration
      if (!texture || requested.has(texture)) continue
      requested.add(texture)
      loader.load(import.meta.env.BASE_URL + texture.name, (image) => {
        if (!requested.has(texture)) return
        texture.image = image
        texture.needsUpdate = true
        invalidate()
      }, undefined, () => requested.delete(texture))
    }
  }, [visibleItems, requested, invalidate])
  const meshRefs = useRef(new Map<string, THREE.Mesh>())
  const lineRefs = useRef(new Map<string, THREE.LineSegments>())
  const pickedSeat = useMemo(() => {
    if (!seatPoint) return null
    let bestKey = '', bestDistance = Infinity
    const bestMatrix = new THREE.Matrix4()
    const matrix = new THREE.Matrix4(), point = new THREE.Vector3()
    for (const item of items) {
      if (item.partId !== selected || !item.seats) continue
      const target = new THREE.Vector3(...seatPoint).sub(item.position)
        .applyQuaternion(new THREE.Quaternion().setFromEuler(item.rotation).invert())
      for (let i = 0; i < item.seats.count; i++) {
        item.seats.getMatrixAt(i, matrix)
        const distance = point.set(0, seatInspectionHeight, 0).applyMatrix4(matrix).distanceToSquared(target)
        if (distance < bestDistance) {
          bestDistance = distance
          bestKey = item.key
          bestMatrix.copy(matrix)
        }
      }
    }
    return bestKey ? { key: bestKey, matrix: bestMatrix } : null
  }, [items, selected, seatPoint])

  useEffect(() => {
    if (!inspectionBase || !inspectionImage || inspectionBase.name === inspectionImage) return
    const faces = items.filter((it) => it.illustration === inspectionBase)
    let current = true
    const texture = new THREE.TextureLoader().load(import.meta.env.BASE_URL + inspectionImage, (ready) => {
      if (!current) return
      ready.colorSpace = THREE.SRGBColorSpace
      ready.anisotropy = inspectionBase.anisotropy
      for (const face of faces) {
        face.material.map = ready
        face.material.emissiveMap = ready
      }
      invalidate()
    })
    return () => {
      current = false
      for (const face of faces) {
        face.material.map = inspectionBase
        face.material.emissiveMap = inspectionBase
      }
      texture.dispose()
    }
  }, [inspectionImage, inspectionBase, items, invalidate])

  // Bounds and anchors for camera focus and hotspot dots.
  useLayoutEffect(() => {
    const boxes = new Map<string, THREE.Box3>()
    const near = new Map<string, THREE.Box3 | null>()
    const transform = new THREE.Matrix4()
    const reflection = new THREE.Matrix4().makeScale(1, 1, -1)
    const rotation = new THREE.Quaternion()
    const unitScale = new THREE.Vector3(1, 1, 1)
    const center = new THREE.Vector3()
    for (const it of items) {
      if (!it.partId) continue
      if (!it.seats?.boundingBox && !it.geometry.boundingBox) it.geometry.computeBoundingBox()
      transform.compose(it.position, rotation.setFromEuler(it.rotation), unitScale)
      const box = (it.seats?.boundingBox ?? it.geometry.boundingBox)!.clone().applyMatrix4(transform)
      if (it.starboard) box.applyMatrix4(reflection)
      // Small units placed far apart (a left and right pair, detectors along the cabin): frame the first one.
      const small = !it.route && !it.seats && Math.max(box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z) < 3
      const seen = near.get(it.partId)
      if (!small) near.set(it.partId, null)
      else if (seen === undefined) near.set(it.partId, box.clone())
      else if (seen && seen.distanceToPoint(box.getCenter(center)) < 1.5) seen.union(box)
      if (it.mirror) box.union(box.clone().applyMatrix4(reflection))
      boxes.set(it.partId, (boxes.get(it.partId) ?? new THREE.Box3()).union(box))
    }
    sceneRegistry.sysBounds.clear()
    sceneRegistry.sysAnchors.clear()
    sceneRegistry.sysNear.clear()
    for (const [id, box] of near) {
      const whole = boxes.get(id)
      if (box && whole && whole.getSize(new THREE.Vector3()).length() > box.getSize(new THREE.Vector3()).length() + 3) sceneRegistry.sysNear.set(id, box)
    }
    for (const topicId of system.topics ?? []) {
      const topic = data.partsById.get(topicId)
      const own = boxes.get(topicId)
      if (own && !topic?.members?.length) continue
      const union = own?.clone() ?? new THREE.Box3()
      for (const target of topic?.members ?? topic?.related?.map((r) => r.partId) ?? []) {
        const b = boxes.get(target)
        if (b) union.union(b)
      }
      if (!union.isEmpty()) boxes.set(topicId, union)
    }
    for (const [id, box] of boxes) sceneRegistry.sysBounds.set(id, box)
    // The first item for a part (usually the component, not a pipe) places its dot.
    for (const it of [...items].reverse()) if (it.partId) {
      const anchor = it.anchor.clone()
      if (it.starboard) anchor.z *= -1
      sceneRegistry.sysAnchors.set(it.partId, anchor)
    }
    bumpScene()
  }, [items, bumpScene, system, data])

  useEffect(
    () => () => {
      // Release the old layer after the next one has drawn: its shaders are then still in use
      // and three.js reuses them instead of compiling them again during the switch.
      if (items.length) setTimeout(() => disposeItems(items), 2500)
    },
    [items],
  )

  // Pointer transitions affect only the old and new targets. Keep all the
  // pieces of a given target together, including mirrored meshes and routes.
  const visibleByPart = useMemo(() => {
    const index = new Map<string, BuiltItem[]>()
    for (const item of visibleItems) {
      if (!item.partId) continue
      const bucket = index.get(item.partId)
      if (bucket) bucket.push(item)
      else index.set(item.partId, [item])
    }
    return index
  }, [visibleItems])
  useLayoutEffect(() => {
    const paint = (it: BuiltItem, hoverId: string | null | undefined) => {
      // Standing on the cabin floor selects it: painting the whole aisle orange would hide the cabin.
      const direct = !!it.partId && selected === it.partId && !(inside && it.partId === 'int-cabin-floor')
      const member = !!it.partId && members?.includes(it.partId)
      const look = direct ? 'selected' : it.partId && hoverId === it.partId ? 'hover' : member ? 'selected' : 'base'
      // A see-through floor is right from outside; a pilot standing on it needs it solid.
      if (it.volume && it.partId === 'int-cabin-floor' && it.material.transparent === inside) {
        it.material.transparent = !inside
        it.material.opacity = inside ? 1 : 0.16
        it.material.depthWrite = inside
        it.material.needsUpdate = true
      }
      if (it.hardware) {
        // Whole pipes take the highlight. Units keep enough of their own finish to be recognised.
        const lit = look === 'base' ? 0 : it.route ? 0.85 : look === 'hover' ? 0.5 : isolate || (direct && cornerBounds) ? 0.2 : 0.55
        it.hardware.look(look, lit)
        return
      }
      // Coloured routes in an assembly retain their individual circuit identities.
      const highlight = !direct && it.route && it.preserveFinish ? it.color : '#ff9a1f'
      const lineColor = look === 'selected' ? highlight : look === 'hover' ? '#7db7ff' : it.color
      for (const copy of ['a','b']) {
        const key = it.key + copy
        const mesh = meshRefs.current.get(key)
        if (mesh) mesh.material = it.preserveFinish || it.illustration || (pickedSeat && it.seats && it.partId === selected) ? it.material : lookFor(it.material, look)
        const line = lineRefs.current.get(key)
        if (line) {
          line.visible = (!it.illustration && !it.preserveFinish) || (look !== 'base' && !(direct && cornerBounds))
          const material = line.material as THREE.LineBasicMaterial
          material.color.set(lineColor)
        }
      }
    }
    const current = useStore.getState().hovered?.partId
    for (const item of visibleItems) paint(item, current)
    return useStore.subscribe((s, prev) => {
      const before = prev.hovered?.partId, after = s.hovered?.partId
      if (before === after) return
      if (before) visibleByPart.get(before)?.forEach(item => paint(item, after))
      if (after) visibleByPart.get(after)?.forEach(item => paint(item, after))
      invalidate()
    })
  }, [visibleItems, visibleByPart, selected, isolate, pickedSeat, members, inside, cornerBounds, invalidate])

  const exercise = useUi(s => data.aircraft.id === 'b777' && system.id === 'fuel' && onRefuelTrace(selected)
    ? s.lessons.refuel : undefined)
  const lowPressure = useUi(s => data.aircraft.id === 'a330' && system.id === 'fuel' && onTrimTrace(selected)
    ? s.lessons.a330Service?.trim === 1 : undefined)
  const flowingRoutes = useMemo(() => visibleItems.flatMap(item => {
    const route = item.route
    if (!route?.map || !route.flow) return []
    const tank = exercise && valveTank(item.partId)
    const enabled = lowPressure !== undefined
      ? trimBranchOpen(route.id, lowPressure)
      : !exercise || !tank || pairOpen(exercise, tank)
    return [{ material: item.material, map: route.map, direction: route.flow, enabled }]
  }), [visibleItems, exercise, lowPressure])
  const moving = useMemo(() => flowingRoutes.filter(r => r.enabled), [flowingRoutes])
  useFrame((_, elapsed) => {
    if (!flow || !moving.length || useUi.getState().figure) return
    const dt = Math.min(elapsed, 0.1)
    for (const { map, direction } of moving) map.offset.x -= (dt * 1.2 * direction) / 0.9
    invalidate()
  })
  useLayoutEffect(() => {
    for (const { material, map, enabled } of flowingRoutes) {
      const next = flow && enabled ? map : null
      if (material.map === next) continue
      material.map = next
      material.needsUpdate = true
    }
    invalidate()
  }, [flowingRoutes, flow, invalidate])

  const passive = authorMode === 'route' || authorMode === 'volumes'
  const handlers = (it: BuiltItem) =>
    passive
      ? {}
      : {
          onPointerOver: (e: ThreeEvent<PointerEvent>) => {
            e.stopPropagation()
            const type = e.nativeEvent.pointerType
            if (type !== 'mouse' && type !== 'pen') return
            const label = it.partId ? data.partsById.get(it.partId)?.name[lang] : system.circuits?.find((c) => c.id === it.label)?.name[lang] ?? system.name[lang]
            setHovered({ partId: it.partId, label })
          },
          onPointerOut: () => setHovered(null),
          onClick: (e: ThreeEvent<MouseEvent>) => {
            e.stopPropagation()
            if (e.delta > 6 || !it.partId) return
            if (it.seats && e.instanceId !== undefined) {
              const matrix = new THREE.Matrix4()
              it.seats.getMatrixAt(e.instanceId, matrix)
              const point = new THREE.Vector3(0, seatInspectionHeight, 0).applyMatrix4(matrix)
              select(it.partId, { focus: true, seatPoint: it.seats.localToWorld(point).toArray() })
            } else {
              select(it.partId, { focus: true })
            }
          },
        }

  const register =
    <T extends THREE.Object3D>(store: Map<string, T>, key: string) =>
    (o: T | null) => {
      if (o) store.set(key, o)
      else store.delete(key)
    }

  const renderItem = (it: BuiltItem, copy: 'a' | 'b') => {
    const separatePick = !!it.pickGeometry || it.volume || it.paintedOnPart
    return (
      <group key={`${it.key}-${copy}`} scale={copy === 'b' ? [1, 1, -1] : 1} {...handlers(it)}>
        <group position={it.position} rotation={it.rotation}>
          {it.seats ? <primitive object={it.seats} ref={register(meshRefs.current, it.key + copy)} /> : <mesh
            ref={register(meshRefs.current, it.key + copy)}
            geometry={posed?.get(it.geometry) ?? it.geometry}
            material={it.material}
            renderOrder={it.volume ? 4 : 0}
            {...(separatePick ? { raycast: noRaycast } : {})}
          />}
          {it.seats && pickedSeat?.key === it.key && (
            <lineSegments matrix={pickedSeat.matrix} matrixAutoUpdate={false} raycast={noRaycast}>
              <edgesGeometry args={[it.geometry, 35]} />
              <lineBasicMaterial color="#ffbd63" toneMapped={false} />
            </lineSegments>
          )}
          {it.edges && (
            <lineSegments ref={register(lineRefs.current, it.key + copy)} geometry={it.edges} raycast={noRaycast}>
              <lineBasicMaterial color={it.color} toneMapped={false} />
            </lineSegments>
          )}
          {it.volume && <mesh geometry={it.geometry} material={volumePickMaterial} />}
          {it.pickGeometry && <mesh visible={false} geometry={it.pickGeometry} material={pickMaterial} />}
        </group>
      </group>
    )
  }

  return (
    <group name={`system-${system.id}`}>
      {visibleItems.flatMap((it) =>
        it.mirror ? [renderItem(it, 'a'), renderItem(it, 'b')] : [renderItem(it, it.starboard ? 'b' : 'a')])}
      {cornerBounds && <InspectionCorners bounds={cornerBounds} />}
    </group>
  )
}
