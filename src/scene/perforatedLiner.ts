import * as THREE from 'three'
import type { Component } from '../data/schema'

type Opening = NonNullable<Component['openings']>[number]
type Point = [number, number, number]

/** Build the two faces and the thickness of a curved cabin lining. A rounded
 * aperture has real edges on both faces, so model picking passes through it. */
export function perforatedLiner(component: Component) {
  const profile = component.profile!
  const halfWidth = component.size![0] / 2
  const holes = [...component.openings!].sort((a, b) => a.center[0] - b.center[0])
  const heights = new Set(profile.map(([, y]) => y))
  const positions: number[] = []
  const triangle = (a: Point, b: Point, c: Point) => positions.push(...a, ...b, ...c)
  function quad(a: Point, b: Point, c: Point, d: Point) {
    triangle(a, b, c)
    triangle(a, c, d)
  }

  // Intersect the cross-section with a horizontal line. The near and far
  // crossings give the two surfaces even at a change of curvature.
  function depths(y: number) {
    const crossings: number[] = []
    for (let i = 0; i < profile.length; i++) {
      const [za, ya] = profile[i]
      const [zb, yb] = profile[(i + 1) % profile.length]
      if (y < Math.min(ya, yb) || y > Math.max(ya, yb)) continue
      if (ya === yb) crossings.push(za, zb)
      else crossings.push(THREE.MathUtils.lerp(za, zb, (y - ya) / (yb - ya)))
    }
    return [Math.min(...crossings), Math.max(...crossings)] as const
  }

  function halfOpening(hole: Opening, y: number) {
    const dy = Math.max(0, Math.abs(y - hole.center[1]) - hole.size[1] / 2 + hole.radius)
    return hole.size[0] / 2 - hole.radius + Math.sqrt(Math.max(0, hole.radius ** 2 - dy ** 2))
  }

  function cap(left: number, right: number, y: number, up: boolean) {
    const [near, far] = depths(y)
    const a: Point = [left, y, near], b: Point = [left, y, far]
    const c: Point = [right, y, far], d: Point = [right, y, near]
    if (up) quad(a, b, c, d)
    else quad(d, c, b, a)
  }

  for (const hole of holes) {
    const [cx, cy] = hole.center
    for (const direction of [-1, 1]) {
      const end = cy + direction * hole.size[1] / 2
      heights.add(end)
      for (let i = 0; i <= 8; i++) {
        const inset = hole.radius * (1 - Math.cos(i * Math.PI / 16))
        heights.add(end - direction * inset)
      }
      const flat = hole.size[0] / 2 - hole.radius
      if (flat > 0) cap(cx - flat, cx + flat, end, direction === -1)
    }
  }

  const levels = [...heights].sort((a, b) => a - b)
  cap(-halfWidth, halfWidth, levels[0], false)
  cap(-halfWidth, halfWidth, levels[levels.length - 1], true)
  for (let i = 1; i < levels.length; i++) {
    const low = levels[i - 1], high = levels[i]
    if (high - low < 1e-7) continue
    const mid = (low + high) / 2
    const active = holes.filter(hole => Math.abs(mid - hole.center[1]) < hole.size[1] / 2)
    const spans = (y: number) => [
      -halfWidth,
      ...active.flatMap(hole => {
        const extent = halfOpening(hole, y)
        return [hole.center[0] - extent, hole.center[0] + extent]
      }),
      halfWidth,
    ]
    const lower = spans(low), upper = spans(high)
    const [lowNear, lowFar] = depths(low), [highNear, highFar] = depths(high)
    for (let j = 0; j < lower.length; j += 2) {
      const a: Point = [lower[j], low, lowNear], b: Point = [lower[j + 1], low, lowNear]
      const c: Point = [upper[j + 1], high, highNear], d: Point = [upper[j], high, highNear]
      const e: Point = [lower[j], low, lowFar], f: Point = [lower[j + 1], low, lowFar]
      const g: Point = [upper[j + 1], high, highFar], h: Point = [upper[j], high, highFar]
      quad(d, c, b, a)
      quad(e, f, g, h)
      quad(a, e, h, d)
      quad(b, c, g, f)
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.computeVertexNormals()
  return geometry
}
