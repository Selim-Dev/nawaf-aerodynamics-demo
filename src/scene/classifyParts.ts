/**
 * Turns any model into one real mesh per part.
 *
 * For each object of the model, in this order:
 * 1. Volumes that name this object in their own `meshes` list cut a region out
 *    of it, such as the rudder out of a one-piece fin or the radome out of the
 *    fuselage. Box volumes cut the triangles exactly along the box faces, so
 *    the seam is straight however coarse the object's triangles are.
 * 2. If an entry lists the object (or an ancestor node) in its `meshes`, what
 *    is left of it belongs to that part.
 * 3. Otherwise each triangle's centre (in the aircraft frame) is tested
 *    against the general volumes in entry order; the first match wins,
 *    otherwise the triangle goes to `mapping.fallback`.
 *
 * Objects that are not cut keep sharing the source vertex buffers and only get
 * their own index buffer, so splitting costs little memory. Picking is exact
 * on the real surface and highlighting tints the real skin of that part.
 */
import * as THREE from 'three'
import type { Mapping, Volume } from '../data/schema'

export interface ClassifiedPart {
  partId: string
  meshes: THREE.Mesh[]
  box: THREE.Box3
}

interface PreparedVolume {
  partId: string
  inverse: THREE.Matrix4
  shape: Volume['shape']
  planes: THREE.Plane[]
  mirror: boolean
  /** If set, the volume only applies to these objects of the model. */
  only?: Set<string>
  materials?: Set<string>
  /** World-space bounds of the volume (and of its mirror image): a cheap first test before the exact one. */
  box: THREE.Box3
  mirrorBox: THREE.Box3 | null
}

const DEG = Math.PI / 180

export function volumeMatrix(v: Volume) {
  const r = v.rotation ?? [0, 0, 0]
  return new THREE.Matrix4().compose(
    new THREE.Vector3(...v.center),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0] * DEG, r[1] * DEG, r[2] * DEG)),
    new THREE.Vector3(...v.size),
  )
}

/** World bounds of a unit box (or the ellipsoid inside it) placed by a volume's matrix, slightly padded. */
function volumeBox(m: THREE.Matrix4, mirrored: boolean) {
  const box = new THREE.Box3()
  const p = new THREE.Vector3()
  for (let i = 0; i < 8; i++) {
    p.set(i & 1 ? 0.5 : -0.5, i & 2 ? 0.5 : -0.5, i & 4 ? 0.5 : -0.5).applyMatrix4(m)
    if (mirrored) p.z = -p.z
    box.expandByPoint(p)
  }
  return box.expandByScalar(1e-4)
}

const boxPlanes = [
  new THREE.Plane(new THREE.Vector3(1, 0, 0), -0.5), new THREE.Plane(new THREE.Vector3(-1, 0, 0), -0.5),
  new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.5), new THREE.Plane(new THREE.Vector3(0, -1, 0), -0.5),
  new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.5), new THREE.Plane(new THREE.Vector3(0, 0, -1), -0.5),
]

function clippingPlanes(outline: Volume['outline']) {
  if (!outline) return boxPlanes
  const sides = outline.map(([x, y], index) => {
    const [nextX, nextY] = outline[(index + 1) % outline.length]
    const normal = new THREE.Vector3(nextY - y, x - nextX, 0).normalize()
    return new THREE.Plane(normal, -(normal.x * x + normal.y * y))
  })
  return [...boxPlanes.slice(4), ...sides]
}

function prepareVolumes(mapping: Mapping): PreparedVolume[] {
  const out: PreparedVolume[] = []
  for (const e of mapping.entries)
    for (const v of e.volumes ?? []) {
      const m = volumeMatrix(v)
      out.push({
        partId: e.partId,
        inverse: m.clone().invert(),
        shape: v.shape,
        planes: clippingPlanes(v.outline),
        mirror: !!v.mirror,
        only: v.meshes ? new Set(v.meshes) : undefined,
        materials: v.materials ? new Set(v.materials) : undefined,
        box: volumeBox(m, false),
        mirrorBox: v.mirror ? volumeBox(m, true) : null,
      })
    }
  return out
}

const _local = new THREE.Vector3()
function inside(v: PreparedVolume, p: THREE.Vector3) {
  if (!v.box.containsPoint(p)) return false
  // Volumes are unit shapes scaled by `size`, so in local space a box is |x|<=0.5.
  _local.copy(p).applyMatrix4(v.inverse)
  if (v.shape === 'box') return v.planes.every((plane) => plane.distanceToPoint(_local) <= 1e-6)
  return _local.lengthSq() <= 0.25
}

const _mirror = new THREE.Vector3()
export function classifyPoint<T extends string | undefined>(volumes: PreparedVolume[], p: THREE.Vector3, fallback: T): string | T {
  for (const v of volumes) {
    if (inside(v, p)) return v.partId
    // inside() tests the mirrored point against the volume's own bounds.
    if (v.mirror && v.mirrorBox!.containsPoint(p) && inside(v, _mirror.set(p.x, p.y, -p.z))) return v.partId
  }
  return fallback
}

// ---------------------------------------------------------------------------
// Exact cutting of one object by box volumes
// ---------------------------------------------------------------------------

type Attribute = THREE.BufferAttribute | THREE.InterleavedBufferAttribute

/**
 * Reads one component of a vertex attribute with the same result as getComponent() and getX(): interleaved or not,
 * with normalised integers scaled as three.js's denormalize() does. The compressed models store positions as
 * interleaved, normalised integers, and these reads run for every vertex of the model.
 */
function componentReader(attr: Attribute): (index: number, component: number) => number {
  const interleaved = (attr as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute === true
  const array = interleaved ? (attr as THREE.InterleavedBufferAttribute).data.array : (attr as THREE.BufferAttribute).array
  const stride = interleaved ? (attr as THREE.InterleavedBufferAttribute).data.stride : attr.itemSize
  const offset = interleaved ? (attr as THREE.InterleavedBufferAttribute).offset : 0
  if (!attr.normalized || array instanceof Float32Array) return (i, c) => array[i * stride + offset + c]
  if (array instanceof Int16Array) return (i, c) => Math.max(array[i * stride + offset + c] / 32767.0, -1.0)
  if (array instanceof Uint16Array) return (i, c) => array[i * stride + offset + c] / 65535.0
  if (array instanceof Int8Array) return (i, c) => Math.max(array[i * stride + offset + c] / 127.0, -1.0)
  if (array instanceof Uint8Array || array instanceof Uint8ClampedArray) return (i, c) => array[i * stride + offset + c] / 255.0
  return (i, c) => attr.getComponent(i, c)
}

/** The vertex numbers of a geometry's triangles, read straight from its index (or 0, 1, 2… without one). */
function indexReader(geo: THREE.BufferGeometry): (k: number) => number {
  const index = geo.index
  if (!index) return (k) => k
  if (index.normalized) return (k) => index.getX(k)
  const array = index.array
  return (k) => array[k]
}

/** A vertex while cutting: its position in the aircraft frame, and all its attributes in the object's own space. */
interface CutVertex {
  w: THREE.Vector3
  d: Float32Array
  /** Its position in the space of the volume of cut number `cut`, worked out once for all the volume's planes. */
  local?: THREE.Vector3
  cut?: number
}
type Polygon = CutVertex[]
interface AttributeSlot {
  name: string
  size: number
  offset: number
}

const EPS = 1e-6

function between(inner: CutVertex, outer: CutVertex, t: number): CutVertex {
  const d = new Float32Array(inner.d.length)
  for (let i = 0; i < d.length; i++) d[i] = inner.d[i] + (outer.d[i] - inner.d[i]) * t
  return { w: inner.w.clone().lerp(outer.w, t), d }
}

/** The two sides of the last splitPolygon call: hundreds of thousands of tests make no object each. */
let splitInner: Polygon | null = null
let splitOuter: Polygon | null = null

/**
 * Splits a convex polygon by a plane, given each vertex's signed distance to it (negative = inside).
 * The sides are left in splitInner and splitOuter.
 */
function splitPolygon(poly: Polygon, dist: Float64Array) {
  let anyInner = false
  let anyOuter = false
  for (let i = 0; i < poly.length; i++) {
    const s = dist[i]
    if (s < -EPS) anyInner = true
    else if (s > EPS) anyOuter = true
  }
  if (!anyOuter) {
    splitInner = poly
    splitOuter = null
    return
  }
  if (!anyInner) {
    splitInner = null
    splitOuter = poly
    return
  }

  const inner: Polygon = []
  const outer: Polygon = []
  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length
    const a = poly[i]
    const b = poly[j]
    const da = dist[i]
    const db = dist[j]
    if (da <= EPS) inner.push(a)
    if (da >= -EPS) outer.push(a)
    if ((da < -EPS && db > EPS) || (da > EPS && db < -EPS)) {
      // Always interpolate from the inside vertex towards the outside one. Two triangles that
      // share this edge then compute exactly the same point, so no crack opens between them.
      const v = da < 0 ? between(a, b, da / (da - db)) : between(b, a, db / (db - da))
      inner.push(v)
      outer.push(v)
    }
  }
  splitInner = inner.length >= 3 ? inner : null
  splitOuter = outer.length >= 3 ? outer : null
}

let cuts = 0
let distances = new Float64Array(16)

/** Clip in the volume's own coordinates, preserving the original geometry on both sides of its perimeter. */
function cutByPlanes(polys: Polygon[], planes: THREE.Plane[], toLocal: (w: THREE.Vector3, out: THREE.Vector3) => THREE.Vector3) {
  let inner = polys
  const outer: Polygon[] = []
  // Neighbouring polygons share vertices, and every plane needs them: each is placed in the volume once per cut.
  const cut = ++cuts
  for (const plane of planes) {
    if (!inner.length) break
    const next: Polygon[] = []
    for (const poly of inner) {
      if (poly.length > distances.length) distances = new Float64Array(poly.length * 2)
      for (let i = 0; i < poly.length; i++) {
        const vertex = poly[i]
        if (vertex.cut !== cut) {
          vertex.local = toLocal(vertex.w, vertex.local ?? new THREE.Vector3())
          vertex.cut = cut
        }
        distances[i] = plane.distanceToPoint(vertex.local!)
      }
      splitPolygon(poly, distances)
      if (splitInner) next.push(splitInner)
      if (splitOuter) outer.push(splitOuter)
    }
    inner = next
  }
  return { inner, outer }
}

function polygonCentre(poly: Polygon, out: THREE.Vector3) {
  out.set(0, 0, 0)
  for (const v of poly) out.add(v.w)
  return out.divideScalar(poly.length)
}

/** Grid cell of a coordinate along one axis, kept inside the grid (NaN goes to the first cell). */
function cellOf(value: number, min: number, scale: number, cells: number) {
  const c = Math.floor((value - min) * scale)
  return c > 0 ? (c < cells ? c : cells - 1) : 0
}

/** Polygons spanning more grid cells than this are looked at by every volume instead of being filed in each cell. */
const WIDE = 64

/**
 * The polygons of one object that are still to be placed, in order. A volume takes the polygons near it, which marks
 * them gone; the pieces it does not claim go back at the end. That is exactly the order of a list rebuilt for every
 * volume (first the polygons it does not touch, then what is left of the others), so the cut comes out the same.
 * A grid over the object files each polygon under the cells its bounds cover, so a volume looks only at the polygons
 * around it: big skins are cut by a hundred volumes, and testing every triangle against each of them froze the page.
 */
class PolygonQueue {
  readonly polys: Polygon[] = []
  private gone = new Uint8Array(0)
  /** Bounds of each polygon in the aircraft frame: x0 y0 z0 x1 y1 z1. */
  private bounds = new Float64Array(0)
  private seen = new Uint32Array(0)
  private visit = 0
  private readonly cells: (number[] | undefined)[]
  private readonly wide: number[] = []
  private readonly n: [number, number, number]
  private readonly min: [number, number, number]
  private readonly scale: [number, number, number]

  constructor(polys: Polygon[]) {
    this.grow(Math.max(64, polys.length * 2))
    for (const poly of polys) this.measure(this.polys.push(poly) - 1)
    // The object's bounds, from its polygons'.
    const b = this.bounds
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
    for (let o = 0; o < polys.length * 6; o += 6)
      for (let k = 0; k < 3; k++) {
        if (b[o + k] < lo[k]) lo[k] = b[o + k]
        if (b[o + 3 + k] > hi[k]) hi[k] = b[o + 3 + k]
      }
    const extent = lo.map((l, i) => (hi[i] > l ? hi[i] - l : 0))
    // About two cells per polygon along a cube's edge, at most 64 along the longest side of the object.
    const along = Math.min(64, Math.max(1, Math.ceil(2 * Math.cbrt(polys.length))))
    const size = Math.max(...extent) / along
    this.n = extent.map((e) => (size > 0 ? Math.min(along, Math.max(1, Math.ceil(e / size))) : 1)) as [number, number, number]
    this.min = lo.map((l) => (Number.isFinite(l) ? l : 0)) as [number, number, number]
    this.scale = extent.map((e, i) => (e > 0 ? this.n[i] / e : 0)) as [number, number, number]
    this.cells = new Array(this.n[0] * this.n[1] * this.n[2])
    for (let id = 0; id < polys.length; id++) this.file(id)
  }

  private grow(size: number) {
    const gone = new Uint8Array(size), bounds = new Float64Array(size * 6), seen = new Uint32Array(size)
    gone.set(this.gone.subarray(0, Math.min(size, this.gone.length)))
    bounds.set(this.bounds.subarray(0, Math.min(size * 6, this.bounds.length)))
    seen.set(this.seen.subarray(0, Math.min(size, this.seen.length)))
    this.gone = gone; this.bounds = bounds; this.seen = seen
  }

  /** The same test, in the same order, as the bounds check this replaces: a NaN coordinate never widens them. */
  private measure(id: number) {
    const poly = this.polys[id]
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity
    for (let i = 0; i < poly.length; i++) {
      const w = poly[i].w
      if (w.x < x0) x0 = w.x
      if (w.x > x1) x1 = w.x
      if (w.y < y0) y0 = w.y
      if (w.y > y1) y1 = w.y
      if (w.z < z0) z0 = w.z
      if (w.z > z1) z1 = w.z
    }
    const b = this.bounds, o = id * 6
    b[o] = x0; b[o + 1] = y0; b[o + 2] = z0; b[o + 3] = x1; b[o + 4] = y1; b[o + 5] = z1
  }

  /** Files a polygon under the grid cells its bounds cover. */
  private file(id: number) {
    const { n, min, scale, bounds: b } = this
    const o = id * 6
    const cx0 = cellOf(b[o], min[0], scale[0], n[0]), cx1 = cellOf(b[o + 3], min[0], scale[0], n[0])
    const cy0 = cellOf(b[o + 1], min[1], scale[1], n[1]), cy1 = cellOf(b[o + 4], min[1], scale[1], n[1])
    const cz0 = cellOf(b[o + 2], min[2], scale[2], n[2]), cz1 = cellOf(b[o + 5], min[2], scale[2], n[2])
    if (cx1 < cx0 || cy1 < cy0 || cz1 < cz0 || (cx1 - cx0 + 1) * (cy1 - cy0 + 1) * (cz1 - cz0 + 1) > WIDE) {
      this.wide.push(id)
      return
    }
    for (let cz = cz0; cz <= cz1; cz++)
      for (let cy = cy0; cy <= cy1; cy++)
        for (let cx = cx0; cx <= cx1; cx++) {
          const k = (cz * n[1] + cy) * n[0] + cx
          const list = this.cells[k]
          if (list) list.push(id)
          else this.cells[k] = [id]
        }
  }

  /** Puts a polygon at the end. */
  add(poly: Polygon) {
    const id = this.polys.push(poly) - 1
    if (id >= this.gone.length) this.grow(Math.max(64, this.gone.length * 2))
    this.measure(id)
    this.file(id)
  }

  /** Takes out, in order, every polygon whose bounds touch the box. */
  take(box: THREE.Box3): Polygon[] {
    const { n, min, scale, bounds: b, gone, seen } = this
    const visit = ++this.visit
    const found: number[] = []
    const { x: bx0, y: by0, z: bz0 } = box.min
    const { x: bx1, y: by1, z: bz1 } = box.max
    const look = (id: number) => {
      if (seen[id] === visit) return
      seen[id] = visit
      const o = id * 6
      if (!gone[id] && b[o + 3] >= bx0 && b[o] <= bx1 && b[o + 4] >= by0 && b[o + 1] <= by1 && b[o + 5] >= bz0 && b[o + 2] <= bz1) found.push(id)
    }
    const cx0 = cellOf(bx0, min[0], scale[0], n[0]), cx1 = cellOf(bx1, min[0], scale[0], n[0])
    const cy0 = cellOf(by0, min[1], scale[1], n[1]), cy1 = cellOf(by1, min[1], scale[1], n[1])
    const cz0 = cellOf(bz0, min[2], scale[2], n[2]), cz1 = cellOf(bz1, min[2], scale[2], n[2])
    for (let cz = cz0; cz <= cz1; cz++)
      for (let cy = cy0; cy <= cy1; cy++)
        for (let cx = cx0; cx <= cx1; cx++) {
          const list = this.cells[(cz * n[1] + cy) * n[0] + cx]
          if (list) for (const id of list) look(id)
        }
    for (const id of this.wide) look(id)
    found.sort((p, q) => p - q)
    for (const id of found) gone[id] = 1
    return found.map((id) => this.polys[id])
  }

  /** The polygons not taken, in order. */
  *left() {
    for (let id = 0; id < this.polys.length; id++) if (!this.gone[id]) yield this.polys[id]
  }
}

/**
 * Cuts one object by the volumes that target it.
 * @returns per part id, the vertices of its triangles (not indexed, three per triangle) and its bounds.
 */
function cutObject(
  geo: THREE.BufferGeometry,
  world: THREE.Matrix4,
  targeted: PreparedVolume[],
  rest: (centre: THREE.Vector3) => string,
) {
  // All attributes of a vertex side by side, as real floats. Compressed models store
  // positions as normalised integers; getComponent() returns the real value.
  const slots: AttributeSlot[] = []
  let stride = 0
  for (const [name, attr] of Object.entries(geo.attributes)) {
    slots.push({ name, size: attr.itemSize, offset: stride })
    stride += attr.itemSize
  }
  const pos = geo.getAttribute('position')
  const posOffset = slots.find((s) => s.name === 'position')!.offset
  // Vertices are never modified while cutting (splits make new ones), so triangles can share them.
  const cache: (CutVertex | undefined)[] = new Array(pos.count)
  const sources = slots.map((s) => ({ ...s, read: componentReader(geo.attributes[s.name]) }))
  const vertexAt = (i: number): CutVertex => {
    const hit = cache[i]
    if (hit) return hit
    const d = new Float32Array(stride)
    for (const { read, size, offset } of sources) for (let c = 0; c < size; c++) d[offset + c] = read(i, c)
    return (cache[i] = { w: new THREE.Vector3(d[posOffset], d[posOffset + 1], d[posOffset + 2]).applyMatrix4(world), d })
  }

  const triangles: Polygon[] = []
  const count = geo.index ? geo.index.count : pos.count
  const at = indexReader(geo)
  for (let k = 0; k + 2 < count; k += 3) triangles.push([vertexAt(at(k)), vertexAt(at(k + 1)), vertexAt(at(k + 2))])
  const remaining = new PolygonQueue(triangles)

  const out = new Map<string, { vertices: CutVertex[]; box: THREE.Box3 }>()
  const emit = (partId: string, polys: Iterable<Polygon>) => {
    let o = out.get(partId)
    if (!o) out.set(partId, (o = { vertices: [], box: new THREE.Box3() }))
    const { vertices, box } = o
    for (const poly of polys)
      for (let i = 1; i + 1 < poly.length; i++) {
        vertices.push(poly[0], poly[i], poly[i + 1])
        box.expandByPoint(poly[0].w).expandByPoint(poly[i].w).expandByPoint(poly[i + 1].w)
      }
  }

  const centre = new THREE.Vector3()
  for (const v of targeted)
    for (const mirrored of v.mirror ? [false, true] : [false]) {
      const toLocal = (w: THREE.Vector3, o: THREE.Vector3) => o.set(w.x, w.y, mirrored ? -w.z : w.z).applyMatrix4(v.inverse)
      // Only polygons whose bounds touch the volume's can be cut or claimed by it; the rest pass straight on.
      const near = remaining.take(mirrored ? v.mirrorBox! : v.box)
      if (!near.length) continue
      if (v.shape === 'box') {
        const r = cutByPlanes(near, v.planes, toLocal)
        emit(v.partId, r.inner)
        for (const poly of r.outer) remaining.add(poly)
      } else {
        // Ellipsoids are not cut: whole triangles go by their centre.
        for (const poly of near) {
          if (toLocal(polygonCentre(poly, centre), _local).lengthSq() <= 0.25) emit(v.partId, [poly])
          else remaining.add(poly)
        }
      }
    }
  for (const poly of remaining.left()) emit(rest(polygonCentre(poly, centre)), [poly])

  return { slots, parts: out }
}

// ---------------------------------------------------------------------------

/** Every source name on the way up from an object: its own and its ancestors'. */
function sourceNames(obj: THREE.Object3D, root: THREE.Object3D) {
  const names = new Set<string>()
  for (let o: THREE.Object3D | null = obj; o && o !== root.parent; o = o.parent) {
    names.add(o.name)
    names.add(sourceName(o))
  }
  return names
}

/**
 * The name the model file gave an object. three.js strips characters such as
 * "." from object names ("Cylinder.027" becomes "Cylinder027") but keeps the
 * original in userData.name; mapping.json uses the original.
 */
export function sourceName(o: THREE.Object3D): string {
  return (o.userData?.name as string | undefined) ?? o.name
}

/** Finds the mapping entry that claims this mesh by its own or an ancestor's name. */
function nameMatch(obj: THREE.Object3D, byName: Map<string, string>, root: THREE.Object3D) {
  for (let o: THREE.Object3D | null = obj; o && o !== root.parent; o = o.parent) {
    const hit = byName.get(sourceName(o)) ?? byName.get(o.name)
    if (hit) return hit
  }
  return undefined
}

/** Name of the nearest named object: the mesh itself, or the node that owns a multi-material mesh. */
function nearestSourceName(obj: THREE.Object3D, root: THREE.Object3D) {
  for (let o: THREE.Object3D | null = obj; o && o !== root; o = o.parent) if (o.userData?.name) return o.userData.name as string
  return obj.name
}

/**
 * @param root A model whose matrixWorld places it in the aircraft frame
 *             (call root.updateMatrixWorld(true) first).
 */
export function classifyParts(root: THREE.Object3D, mapping: Mapping): Map<string, ClassifiedPart> {
  const byName = new Map<string, string>()
  for (const e of mapping.entries) for (const n of e.meshes ?? []) byName.set(n, e.partId)
  const volumes = prepareVolumes(mapping)
  const general = volumes.filter((v) => !v.only)
  const result = new Map<string, ClassifiedPart>()

  const bucket = (partId: string) => {
    let p = result.get(partId)
    if (!p) result.set(partId, (p = { partId, meshes: [], box: new THREE.Box3() }))
    return p
  }
  const addMesh = (partId: string, geometry: THREE.BufferGeometry, material: THREE.Material, src: THREE.Mesh) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.name = `${src.name || 'mesh'}:${partId}`
    mesh.matrixAutoUpdate = false
    mesh.matrix.copy(src.matrixWorld)
    mesh.userData = { partId, sourceName: nearestSourceName(src, root), sourceMesh: src }
    bucket(partId).meshes.push(mesh)
  }

  const sources: THREE.Mesh[] = []
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && !(o as THREE.SkinnedMesh).isSkinnedMesh) sources.push(o as THREE.Mesh)
  })

  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const c = new THREE.Vector3()
  const centroid = new THREE.Vector3()

  for (const src of sources) {
    const geo = src.geometry as THREE.BufferGeometry
    const pos = geo.getAttribute('position') as THREE.BufferAttribute | undefined
    if (!pos) continue
    const world = src.matrixWorld
    const named = nameMatch(src, byName, root)
    const names = sourceNames(src, root)
    const materials = Array.isArray(src.material) ? src.material : [src.material]
    const targeted = volumes.filter(({ only, materials: finishes }) => only && [...only].some((n) => names.has(n)) &&
      (!finishes || materials.some((m) => finishes.has(m.name))))

    // A named single-material object without cuts already belongs to one part.
    // Keep its vertex attributes shared and give picking its own index. Measure
    // only vertices used by its triangles so small-part bounds remain exact.
    if (!targeted.length && !Array.isArray(src.material) && (named || !general.length)) {
      const partId = named ?? mapping.fallback
      const g = new THREE.BufferGeometry()
      for (const [name, attr] of Object.entries(geo.attributes)) g.setAttribute(name, attr)
      if (geo.index) g.setIndex(geo.index.clone())
      g.boundingSphere = geo.boundingSphere
      g.boundingBox = geo.boundingBox
      const box = bucket(partId).box
      const seen = geo.index && new Uint8Array(pos.count)
      const count = geo.index?.count ?? pos.count
      const vertexOf = indexReader(geo)
      const read = componentReader(pos)
      for (let i = 0; i < count; i++) {
        const vertex = vertexOf(i)
        if (seen?.[vertex]) continue
        if (seen) seen[vertex] = 1
        box.expandByPoint(a.set(read(vertex, 0), read(vertex, 1), read(vertex, 2)).applyMatrix4(world))
      }
      addMesh(partId, g, src.material, src)
      continue
    }

    // 1. Objects that volumes cut into parts get new, exactly cut geometry.
    if (targeted.length && !Array.isArray(src.material)) {
      const cut = cutObject(geo, world, targeted, (centre) => named ?? classifyPoint(general, centre, mapping.fallback))
      for (const [partId, piece] of cut.parts) {
        const g = new THREE.BufferGeometry()
        const { vertices } = piece
        for (const { name, size, offset } of cut.slots) {
          const array = new Float32Array(vertices.length * size)
          for (let i = 0; i < vertices.length; i++) {
            const d = vertices[i].d
            for (let k = 0; k < size; k++) array[i * size + k] = d[offset + k]
          }
          g.setAttribute(name, new THREE.BufferAttribute(array, size))
        }
        g.computeBoundingBox()
        g.computeBoundingSphere()
        addMesh(partId, g, src.material, src)
        bucket(partId).box.union(piece.box)
      }
      continue
    }

    // 2 and 3. Everything else is split by triangle and keeps sharing the source vertex buffers.
    const targetsByMaterial = materials.map((m) => targeted.filter((v) => !v.materials || v.materials.has(m.name)))
    const triCount = geo.index ? geo.index.count / 3 : pos.count / 3
    const idx = indexReader(geo)
    const read = componentReader(pos)

    // Material index per triangle, from geometry groups when the material is an array.
    const matOf = new Uint16Array(triCount)
    if (Array.isArray(src.material) && geo.groups.length)
      for (const g of geo.groups) {
        const end = Math.min(triCount, (g.start + g.count) / 3)
        for (let t = g.start / 3; t < end; t++) matOf[t] = g.materialIndex ?? 0
      }

    // partId|materialIndex -> triangle vertex indices
    const out = new Map<string, number[]>()
    for (let t = 0; t < triCount; t++) {
      const i0 = idx(t * 3)
      const i1 = idx(t * 3 + 1)
      const i2 = idx(t * 3 + 2)
      let partId: string | undefined
      if (targeted.length || !named) {
        a.set(read(i0, 0), read(i0, 1), read(i0, 2))
        b.set(read(i1, 0), read(i1, 1), read(i1, 2))
        c.set(read(i2, 0), read(i2, 1), read(i2, 2))
        centroid.copy(a).add(b).add(c).divideScalar(3).applyMatrix4(world)
        if (targeted.length) partId = classifyPoint(targetsByMaterial[matOf[t]] ?? [], centroid, undefined)
        if (!partId && !named) partId = classifyPoint(general, centroid, mapping.fallback)
      }
      partId ??= named ?? mapping.fallback
      const key = `${partId}|${matOf[t]}`
      let list = out.get(key)
      if (!list) out.set(key, (list = []))
      list.push(i0, i1, i2)
    }

    for (const [key, indices] of out) {
      const [partId, mi] = key.split('|')
      const g = new THREE.BufferGeometry()
      for (const [name, attr] of Object.entries(geo.attributes)) g.setAttribute(name, attr)
      g.setIndex(indices)
      g.boundingSphere = geo.boundingSphere ?? (geo.computeBoundingSphere(), geo.boundingSphere)
      g.boundingBox = geo.boundingBox ?? (geo.computeBoundingBox(), geo.boundingBox)
      addMesh(partId, g, materials[Number(mi)] ?? materials[0], src)
      const box = bucket(partId).box
      for (const k of indices) box.expandByPoint(a.set(read(k, 0), read(k, 1), read(k, 2)).applyMatrix4(world))
    }
  }
  return result
}

/** Builds a 4x4 transform for the GLB-to-aircraft-frame settings in aircraft.json. */
export function frameMatrix(frame: { scale: number; rotation: [number, number, number]; offset: [number, number, number] }) {
  const r = frame.rotation
  return new THREE.Matrix4().compose(
    new THREE.Vector3(...frame.offset),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0] * DEG, r[1] * DEG, r[2] * DEG)),
    new THREE.Vector3(frame.scale, frame.scale, frame.scale),
  )
}
