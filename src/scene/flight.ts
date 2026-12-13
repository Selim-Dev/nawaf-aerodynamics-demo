/**
 * Camera moves that go around the aircraft instead of through it.
 *
 * A move orbits a target that travels from the old part to the new one, so the aircraft stays in
 * the picture. Before it starts, the path is tested against the skin. If it would cut through a
 * wing or the fuselage, wider and higher arcs are tried until one is clear.
 */
import * as THREE from 'three'
import { acceleratedRaycast, type HitPointInfo, type MeshBVH } from 'three-mesh-bvh'

export interface Pose { position: THREE.Vector3; target: THREE.Vector3 }

const ray = new THREE.Raycaster()
const inverse = new THREE.Matrix4()
const local = new THREE.Vector3()
const hits: THREE.Intersection[] = []
const size = new THREE.Vector3()

type Solid = THREE.Mesh & { geometry: THREE.BufferGeometry & { boundsTree?: MeshBVH } }

export interface Skin { mesh: Solid; box: THREE.Box3 }

/** The solid skin with its boxes, measured now: parts can be shown, hidden or opened at any time. */
export function solidSkin(meshes: THREE.Mesh[]): Skin[] {
  const list: Skin[] = []
  for (const mesh of meshes as Solid[]) {
    if (!mesh.visible || !mesh.geometry.boundsTree || mesh.userData.exteriorFitting) continue
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
    mesh.updateWorldMatrix(true, false)
    list.push({ mesh, box: mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrixWorld) })
  }
  return list
}

/** The first point where a straight camera step meets the skin. */
export function skinHit(from: THREE.Vector3, to: THREE.Vector3, skin: Skin[], margin = 0) {
  ray.ray.origin.copy(from)
  ray.ray.direction.subVectors(to, from)
  const length = ray.ray.direction.length()
  if (length < 1e-6) return null
  ray.ray.direction.divideScalar(length)
  ray.near = 0
  ray.far = length + margin
  ray.firstHitOnly = true
  let best: THREE.Intersection | null = null
  for (const { mesh, box } of skin) {
    if (box.distanceToPoint(from) > ray.far || !ray.ray.intersectsBox(box)) continue
    hits.length = 0
    acceleratedRaycast.call(mesh, ray, hits)
    for (const hit of hits) if (!best || hit.distance < best.distance) best = hit
  }
  return best
}

/** The closest point of the skin within `reach` of a point. */
export function nearestSkin(point: THREE.Vector3, skin: Skin[], reach: number) {
  let distance = reach
  let found: THREE.Vector3 | null = null
  const info = { point: new THREE.Vector3(), distance: 0, faceIndex: 0 } as HitPointInfo
  for (const { mesh, box } of skin) {
    if (box.distanceToPoint(point) > distance) continue
    const scale = mesh.matrixWorld.getMaxScaleOnAxis()
    inverse.copy(mesh.matrixWorld).invert()
    const hit = mesh.geometry.boundsTree!.closestPointToPoint(local.copy(point).applyMatrix4(inverse), info, 0, distance / scale)
    if (!hit) continue
    const world = hit.point.clone().applyMatrix4(mesh.matrixWorld)
    const d = world.distanceTo(point)
    if (d < distance) { distance = d; found = world }
  }
  return found
}

const spherical = (v: THREE.Vector3) => new THREE.Spherical().setFromVector3(v)
const smooth = (t: number) => t * t * t * (t * (6 * t - 15) + 10)

export interface Flight { duration: number; to: Pose; at: (t: number, pose: Pose) => void }

/**
 * Plans a move between two poses. `clear` tells whether a straight step is free of the skin.
 * Returns null when every way is blocked (from between the wheels of a bogie, for instance).
 */
export function planFlight(from: Pose, to: Pose, extent: number, clear: ((a: THREE.Vector3, b: THREE.Vector3, margin: number) => boolean) | null): Flight | null {
  const a = spherical(size.subVectors(from.position, from.target))
  const b = spherical(size.subVectors(to.position, to.target))
  let turn = b.theta - a.theta
  turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI
  const travel = from.target.distanceTo(to.target)
  // `lag` backs the camera off before it travels, and travels before it comes close.
  const path = (wide: number, high: number, lag: number) => (t: number, pose: Pose) => {
    const k = smooth(THREE.MathUtils.clamp(t, 0, 1))
    const arc = Math.sin(Math.PI * k)
    const early = smooth(THREE.MathUtils.clamp(t / (1 - lag), 0, 1)), late = smooth(THREE.MathUtils.clamp((t - lag) / (1 - lag), 0, 1))
    const outward = b.radius > a.radius
    pose.target.lerpVectors(from.target, to.target, outward ? late : early)
    const radius = Math.exp(THREE.MathUtils.lerp(Math.log(a.radius), Math.log(b.radius), outward ? early : late)) + wide * arc * arc
    const phi = THREE.MathUtils.clamp(THREE.MathUtils.lerp(a.phi, b.phi, k) - high * arc, 0.12, Math.PI - 0.12)
    const theta = a.theta + turn * k
    pose.position.setFromSphericalCoords(radius, phi, theta).add(pose.target)
    if (k >= 1) { pose.position.copy(to.position); pose.target.copy(to.target) }
    else if (k <= 0) { pose.position.copy(from.position); pose.target.copy(from.target) }
  }
  let chosen = path(0, 0, 0)
  let boost = 0
  if (clear) {
    const probe: Pose = { position: new THREE.Vector3(), target: new THREE.Vector3() }
    const last = new THREE.Vector3()
    const free = (p: ReturnType<typeof path>) => {
      last.copy(from.position)
      for (let i = 1; i <= 36; i++) {
        p(i / 36, probe)
        // Above the floor, unless the move starts or ends below it.
        if (probe.position.y < 0.15 && from.position.y > 0.15 && to.position.y > 0.15) return false
        // Both ends may be close to the skin: the margin grows with the distance from them.
        const open = Math.min(last.distanceTo(from.position), probe.position.distanceTo(to.position))
        if (!clear(last, probe.position, Math.min(0.15, open * 0.08))) return false
        last.copy(probe.position)
      }
      return true
    }
    const measure = (p: ReturnType<typeof path>) => {
      let length = 0
      last.copy(from.position)
      for (let i = 1; i <= 28; i++) {
        p(i / 28, probe)
        length += last.distanceTo(probe.position)
        last.copy(probe.position)
      }
      return length
    }
    const below = b.phi > Math.PI * 0.56 ? -1 : 1
    type Shape = [wide: number, high: number, lag: number]
    const plain: Shape = [0, 0, 0]
    let pick: Shape | null = free(path(...plain)) ? plain : null
    if (!pick) {
      // Otherwise the shortest way that is clear.
      let shortest = Infinity
      for (const wide of [0, 0.03, 0.08, 0.16, 0.28, 0.45]) for (const high of [0, 0.3, -0.3, 0.7, -0.7, 1.1]) for (const lag of [0, 0.35, 0.6]) {
        const shape: Shape = [wide * extent, high * below, lag]
        const way = path(...shape)
        const length = measure(way)
        if (length < shortest && free(way)) { shortest = length; pick = shape }
      }
    }
    if (!pick) return null
    chosen = path(...pick)
    boost = pick[0]
  }
  const zoom = Math.abs(Math.log(b.radius / a.radius))
  const distance = (travel + boost) / Math.max(Math.min(a.radius, b.radius), 1)
  const duration = THREE.MathUtils.clamp(0.55 + 0.16 * zoom + 0.22 * Math.log2(1 + distance) + 0.22 * Math.abs(turn), 0.55, 2.1)
  return { duration, to, at: chosen }
}
