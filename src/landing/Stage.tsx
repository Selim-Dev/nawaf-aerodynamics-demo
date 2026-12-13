/**
 * The fleet page's 3D stage, in the explorer's studio (same floor, lights and
 * reflections):
 *  - showroom: one aircraft on the stand. It materialises through the gold
 *    scan, the camera sways slowly around it, and it can be turned by hand.
 *    The light preview model shows at once; on larger screens the full model
 *    replaces it, which also makes "Explore" instant (same cached file).
 *  - compare: the whole fleet lined up at true scale under a long lens, so
 *    sizes compare honestly; hover for names, click to bring one to the stand.
 */
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { CameraControls, CameraControlsImpl } from '@react-three/drei'
import { useModel } from '../scene/gltf'
import { playSound } from '../audio/sound'
import { findAircraft, fleet } from '../data/aircraft'
import type { Aircraft } from '../data/schema'
import { prefersReducedMotion, useReducedMotion } from '../motion'
import { Backdrop, nominalBox } from '../scene/Backdrop'
import { fitDistance } from '../scene/CameraRig'
import { frameMatrix } from '../scene/classifyParts'
import { sceneToneMapping } from '../scene/environment'
import { GroundShadow } from '../scene/GroundShadow'
import { isLoaderDefault, refineMaterials, retainModelResources, sharpenTextures, unpaintedMaterial } from '../scene/materials'
import { useStore } from '../store'
import { useLanding } from './landingStore'
import { createScan, scanMaterial, scanRingMaterial, SHOWN, type Scan } from './scan'

const BASE = import.meta.env.BASE_URL
/** Full models are worth their download on desktops; phones keep the light preview until Explore. */
const loadFull = window.matchMedia?.('(min-width: 900px)').matches ?? true
const FOV_SHOWROOM = 32
const FOV_COMPARE = 20
const noRaycast = () => {}
/** Half-angle of the showroom camera's slow sway (radians). */
const SWAY = 0.42
const ease = (k: number) => k * k * (3 - 2 * k)

/** An aircraft model in the aircraft frame, flattened, with scan materials and any spinning rotors split out. */
function buildModel(scene: THREE.Object3D, aircraft: Aircraft, scan: Scan) {
  const holder = new THREE.Group()
  holder.matrixAutoUpdate = false
  holder.matrix.copy(frameMatrix(aircraft.frame))
  const clone = scene.clone(true)
  holder.add(clone)
  holder.updateMatrixWorld(true)
  const root = new THREE.Group()
  const spins = (aircraft.animations ?? []).map((a) => {
    const group = new THREE.Group()
    group.matrixAutoUpdate = false
    return { a, group, re: a.match ? new RegExp(a.match) : null, angle: 0 }
  })
  const meshes: THREE.Mesh[] = []
  clone.traverse((o) => {
    const src = o as THREE.Mesh
    if (!src.isMesh) return
    const base = Array.isArray(src.material) ? src.material[0] : src.material
    const material = scanMaterial(isLoaderDefault(base) ? unpaintedMaterial : base, scan)
    const mesh = new THREE.Mesh(src.geometry, material)
    meshes.push(mesh)
    mesh.matrixAutoUpdate = false
    mesh.matrix.copy(src.matrixWorld)
    mesh.raycast = noRaycast
    mesh.castShadow = mesh.receiveShadow = true
    const names: string[] = []
    for (let p: THREE.Object3D | null = o; p; p = p.parent) names.push(p.name)
    const spin = spins.find((s) => s.re && names.some((n) => s.re!.test(n)))
    ;(spin ? spin.group : root).add(mesh)
  })
  for (const s of spins) root.add(s.group)
  return { root, spins, meshes }
}

/**
 * Sampled vertices of each aircraft's model in the aircraft frame (plus the discs swept by its
 * rotors), so the showroom camera frames the real silhouette rather than the bounding box.
 */
const outlines = new Map<string, THREE.Vector3[]>()

function sampleOutline(built: ReturnType<typeof buildModel>) {
  const meshes: THREE.Mesh[] = []
  built.root.traverse((o) => (o as THREE.Mesh).isMesh && meshes.push(o as THREE.Mesh))
  const total = meshes.reduce((n, m) => n + (m.geometry.getAttribute('position')?.count ?? 0), 0)
  const stride = Math.max(1, Math.floor(total / 6000))
  const pts: THREE.Vector3[] = []
  for (const m of meshes) {
    const pos = m.geometry.getAttribute('position')
    if (!pos) continue
    for (let i = 0; i < pos.count; i += stride) pts.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m.matrix))
  }
  for (const s of built.spins) {
    const pivot = new THREE.Vector3(...s.a.pivot)
    const axis = new THREE.Vector3(...s.a.axis).normalize()
    let r = 0
    s.group.traverse((o) => {
      const m = o as THREE.Mesh
      const pos = m.isMesh ? m.geometry.getAttribute('position') : null
      if (!pos) return
      const v = new THREE.Vector3()
      for (let i = 0; i < pos.count; i += 4) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m.matrix).sub(pivot)
        r = Math.max(r, v.sub(axis.clone().multiplyScalar(v.dot(axis))).length())
      }
    })
    const u = new THREE.Vector3(1, 0, 0).cross(axis)
    if (u.lengthSq() < 1e-6) u.set(0, 1, 0).cross(axis)
    u.normalize()
    const w = axis.clone().cross(u)
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2
      pts.push(pivot.clone().addScaledVector(u, Math.cos(a) * r).addScaledVector(w, Math.sin(a) * r))
    }
  }
  return pts
}

/**
 * A model on the stage. It stays hidden until its shaders are compiled off the main thread
 * (compileAsync), so a new aircraft never stalls the frame it first appears in.
 */
function ModelView({ aircraft, url, scan, speed, visible = true, onShown }: { aircraft: Aircraft; url: string; scan: Scan; speed: number; visible?: boolean; onShown?: () => void }) {
  const gltf = useModel(BASE + url)
  const gl = useThree((s) => s.gl)
  const camera = useThree((s) => s.camera)
  const scene = useThree((s) => s.scene)
  const maxAnisotropy = gl.capabilities.getMaxAnisotropy()
  const built = useMemo(() => {
    sharpenTextures(gltf.scene, Math.min(8, maxAnisotropy))
    refineMaterials(gltf.scene)
    return buildModel(gltf.scene, aircraft, scan)
  }, [gltf, aircraft, scan, maxAnisotropy])
  const [compiled, setCompiled] = useState(false)
  // The shader compile below keeps polling its programs until they are ready: free the materials only
  // after it settles, or it would query deleted programs (WebGL warnings when leaving the fleet page).
  const pending = useRef<Promise<unknown>>(Promise.resolve())
  useLayoutEffect(() => {
    const release = retainModelResources(built.meshes)
    return () => { void pending.current.finally(release) }
  }, [built])
  useLayoutEffect(() => {
    let alive = true
    setCompiled(false)
    if (!outlines.has(aircraft.id)) {
      outlines.set(aircraft.id, sampleOutline(built))
      useLanding.getState().outlined()
    }
    // compile() only visits visible objects: show the model for the synchronous collection step.
    built.root.visible = true
    const compiling = gl.compileAsync(built.root, camera, scene)
    pending.current = compiling.catch(() => undefined)
    built.root.visible = false
    compiling
      .catch(() => undefined)
      .then(() => {
        if (!alive) return
        setCompiled(true)
        onShown?.()
      })
    return () => {
      alive = false
    }
  }, [built, onShown, aircraft, gl, camera, scene])
  built.root.visible = compiled && visible
  const tmp = useMemo(() => ({ t: new THREE.Matrix4(), axis: new THREE.Vector3() }), [])
  useFrame((_, dt) => {
    if (!speed || !compiled || !visible || prefersReducedMotion()) return
    for (const s of built.spins) {
      s.angle += dt * speed * (s.a.rpm / 60) * Math.PI * 2
      const [px, py, pz] = s.a.pivot
      tmp.axis.set(...s.a.axis).normalize()
      s.group.matrix.makeTranslation(px, py, pz).multiply(tmp.t.makeRotationAxis(tmp.axis, s.angle)).multiply(tmp.t.makeTranslation(-px, -py, -pz))
      s.group.matrixWorldNeedsUpdate = true
    }
  })
  return <primitive object={built.root} />
}

/**
 * Preview first, then the full model (desktops). The full model loads and compiles hidden
 * beside the preview and takes its place only when it is ready, so the swap costs nothing;
 * the scan keeps running across it (both share the scan uniforms).
 */
function Progressive({ aircraft, scan, speed, onReady }: { aircraft: Aircraft; scan: Scan; speed: number; onReady: () => void }) {
  const preview = aircraft.preview ?? aircraft.model
  const [fullReady, setFullReady] = useState(false)
  const [upgrade, setUpgrade] = useState(false)
  const onStand = useLanding(s => s.selected === aircraft.id && !s.leaving && s.mode === 'showroom')
  useEffect(() => {
    if (!loadFull || !onStand || preview === aircraft.model || upgrade) return
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection
    if (connection?.saveData || ['slow-2g', '2g', '3g'].includes(connection?.effectiveType ?? '')) return
    // Let the preview complete its entrance. Browsing past a tile should
    // never start decoding its full teaching model during the next entrance.
    const timer = window.setTimeout(() => setUpgrade(true), 1400)
    return () => window.clearTimeout(timer)
  }, [aircraft.model, onStand, preview, upgrade])
  const onFull = useMemo(
    () => () => {
      setFullReady(true)
      onReady()
    },
    [onReady],
  )
  if (!upgrade) return <ModelView aircraft={aircraft} url={preview} scan={scan} speed={speed} onShown={onReady} />
  return (
    <>
      {!fullReady && <ModelView aircraft={aircraft} url={preview} scan={scan} speed={speed} onShown={onReady} />}
      <Suspense fallback={null}>
        <ModelView aircraft={aircraft} url={aircraft.model} scan={scan} speed={speed} visible={fullReady} onShown={onFull} />
      </Suspense>
    </>
  )
}

function ScanRing({ aircraft, scan }: { aircraft: Aircraft; scan: Scan }) {
  const material = useMemo(() => scanRingMaterial(scan), [scan])
  useEffect(() => () => material.dispose(), [material])
  const ref = useRef<THREE.Mesh>(null)
  const { length, span, height } = aircraft.dimensions
  useFrame(() => {
    const m = ref.current
    if (!m) return
    m.visible = scan.uScanGlow.value > 0.01
    m.position.y = THREE.MathUtils.clamp(scan.uScanY.value, 0.03, height + 0.6)
  })
  return (
    <mesh ref={ref} position={[length / 2, 0, 0]} rotation={[-Math.PI / 2, 0, 0]} material={material} renderOrder={6} raycast={noRaycast}>
      <circleGeometry args={[Math.max(length, span) * 0.56, 128]} />
    </mesh>
  )
}

/** Dev only: the state of each aircraft on the stand, for the screenshot tool (window.__standDebug). */
const standDebug = new Map<string, { phase: string; y: number; leaving: boolean }>()
if (import.meta.env.DEV) Object.assign(window, { __standDebug: standDebug })

/** One aircraft on the stand: waits for its model, scans in, and scans out when another is chosen. */
let standCount = 0
function StandAircraft({ aircraft, leaving, delay, onShown, onGone }: { aircraft: Aircraft; leaving: boolean; delay: number; onShown: () => void; onGone: () => void }) {
  const scan = useMemo(createScan, [])
  const debugKey = useMemo(() => ++standCount, [])
  useEffect(() => () => void standDebug.delete(`${aircraft.id}#${debugKey}`), [aircraft, debugKey])
  const st = useRef({ phase: 'wait' as 'wait' | 'in' | 'shown' | 'out', t: 0 })
  const top = aircraft.dimensions.height + 0.6
  useEffect(() => {
    if (!leaving) return
    st.current = { phase: 'out', t: 0 }
    if (scan.uScanY.value > top) scan.uScanY.value = top
  }, [leaving, scan, top])
  useFrame((_, dt) => {
    const s = st.current
    if (import.meta.env.DEV) standDebug.set(`${aircraft.id}#${debugKey}`, { phase: s.phase, y: scan.uScanY.value, leaving })
    if (s.phase === 'wait') {
      scan.uScanY.value = -1
      return
    }
    if (s.phase === 'shown') return
    s.t += Math.min(dt, 0.05)
    if (s.phase === 'in') {
      const k = prefersReducedMotion() ? 1 : THREE.MathUtils.clamp((s.t - delay) / 1.3, 0, 1)
      scan.uScanY.value = k <= 0 ? -1 : ease(k) * top
      scan.uScanGlow.value = k <= 0 || k >= 1 ? 0 : Math.min(1, k * 6) * (1 - THREE.MathUtils.smoothstep(k, 0.78, 1))
      if (k >= 1) {
        st.current = { phase: 'shown', t: 0 }
        scan.uScanY.value = SHOWN
        onShown()
      }
    } else {
      const k = prefersReducedMotion() ? 1 : Math.min(1, s.t / 0.55)
      scan.uScanY.value = (1 - k * k) * top
      scan.uScanGlow.value = 1 - k * 0.4
      if (k >= 1) onGone()
    }
  })
  const ready = useMemo(
    () => () => {
      if (st.current.phase !== 'wait') return
      st.current = { phase: 'in', t: 0 }
      playSound('whoosh')
    },
    [],
  )
  return (
    <group>
      <Suspense fallback={null}>
        <Progressive aircraft={aircraft} scan={scan} speed={0.55} onReady={ready} />
      </Suspense>
      <ScanRing aircraft={aircraft} scan={scan} />
    </group>
  )
}

function Showroom({ onSettled }: { onSettled: (shown: boolean) => void }) {
  const selected = useLanding((s) => s.selected)
  const counter = useRef(0)
  const [items, setItems] = useState(() => [{ id: selected, key: 0, leaving: false }])
  const [settled, setSettled] = useState<string | null>(null)
  useEffect(() => {
    setItems((list) => {
      if (list.some((it) => it.id === selected && !it.leaving)) return list
      counter.current += 1
      return [...list.map((it) => ({ ...it, leaving: true })), { id: selected, key: counter.current, leaving: false }]
    })
  }, [selected])
  const current = items.find((it) => !it.leaving)
  const standing = !!settled && !!current && settled === current.id && items.length === 1
  useLayoutEffect(() => onSettled(standing), [standing, onSettled])
  return (
    <>
      {items.map((it) => (
        <StandAircraft
          key={it.key}
          aircraft={findAircraft(it.id)!}
          leaving={it.leaving}
          delay={items.length > 1 ? 0.3 : 0}
          onShown={() => {
            setSettled(it.id)
            document.documentElement.dataset.ready = '1'
          }}
          onGone={() => setItems((list) => list.filter((x) => x.key !== it.key))}
        />
      ))}
      {/* The soft shadow is drawn once the aircraft is fully in (it is a picture of what is on the stand). */}
      {standing && <GroundShadow key={settled} bounds={nominalBox(findAircraft(settled!)!)} />}
    </>
  )
}

// ---------- The fleet to scale ----------

const YAW = THREE.MathUtils.degToRad(52)
/**
 * A "family photo": two rows facing the camera, the smaller half of the fleet
 * in front, every aircraft turned to the same three-quarter pose, smallest
 * first in the reading direction. Positions are the aircraft centres.
 */
/** Rows of the line-up for a screen shape: two on landscape screens, more on tall ones. */
export function lineupRows(aspect: number) {
  return aspect < 0.8 ? 4 : aspect < 1.3 ? 3 : 2
}

export function lineupLayout(rtl: boolean, rowCount = 2) {
  const sorted = [...fleet].sort((a, b) => a.dimensions.length - b.dimensions.length)
  const yaw = rtl ? YAW : -YAW
  const extent = (a: Aircraft) => {
    // Half-size of the turned footprint along the row (z) and across it (x).
    const { length: L, span: S } = a.dimensions
    return { z: (L / 2) * Math.sin(YAW) + (S / 2) * Math.cos(YAW), x: (L / 2) * Math.cos(YAW) + (S / 2) * Math.sin(YAW) }
  }
  const n = sorted.length > 4 ? Math.max(1, rowCount) : 1
  const per = Math.ceil(sorted.length / n)
  const rows = Array.from({ length: n }, (_, i) => sorted.slice(i * per, (i + 1) * per)).filter((r) => r.length)
  const items: { aircraft: Aircraft; center: THREE.Vector3; yaw: number }[] = []
  let x = 0
  rows.forEach((row, ri) => {
    // Turned aircraft nest into each other's empty corners, so neighbours can share some of their footprint.
    const widths = row.map((a) => extent(a).z * 1.55)
    const total = widths.reduce((s, w) => s + w, 0) + (row.length - 1) * 4
    let z = -total / 2
    const depth = Math.max(...row.map((a) => extent(a).x))
    if (ri > 0) x += depth + 6
    row.forEach((a, i) => {
      const cz = z + widths[i] / 2
      z += widths[i] + 4
      items.push({ aircraft: a, center: new THREE.Vector3(x, 0, rtl ? -cz : cz), yaw })
    })
    x += depth
  })
  const box = new THREE.Box3()
  for (const it of items) {
    const { length, span, height } = it.aircraft.dimensions
    const e = extent(it.aircraft)
    box.union(new THREE.Box3(new THREE.Vector3(it.center.x - e.x, 0, it.center.z - e.z), new THREE.Vector3(it.center.x + e.x, height, it.center.z + e.z)))
    void length
    void span
  }
  return { items, box }
}

/** DOM labels of the line-up, by aircraft id; drawn by Landing, moved here every frame. */
export const lineupTags = new Map<string, HTMLElement>()
const tagAnchors = new Map<string, THREE.Vector3>()

const pickMaterial = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, transparent: true, opacity: 0 })

function LineupAircraft({ aircraft, center, yaw, onIn }: { aircraft: Aircraft; center: THREE.Vector3; yaw: number; onIn: () => void }) {
  const scan = useMemo(() => {
    const s = createScan()
    s.uScanY.value = SHOWN
    return s
  }, [])
  const hovered = useLanding((s) => s.hovered === aircraft.id)
  const setHovered = useLanding((s) => s.setHovered)
  const select = useLanding((s) => s.select)
  const { length, span, height } = aircraft.dimensions
  useLayoutEffect(() => {
    tagAnchors.set(aircraft.id, new THREE.Vector3(center.x, height + Math.max(2.2, height * 0.22), center.z))
    return () => void tagAnchors.delete(aircraft.id)
  }, [aircraft, center, height])
  const over = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    if (useLanding.getState().hovered !== aircraft.id) playSound('hover')
    setHovered(aircraft.id)
  }
  return (
    <group position={center} rotation={[0, yaw, 0]}>
      <group position={[-length / 2, 0, 0]}>
        <Suspense fallback={null}>
          <ModelView aircraft={aircraft} url={aircraft.preview ?? aircraft.model} scan={scan} speed={0.45} onShown={onIn} />
        </Suspense>
        <mesh
          position={[length / 2, height / 2, 0]}
          material={pickMaterial}
          onPointerOver={over}
          onPointerOut={() => setHovered(null)}
          onClick={(e) => {
            e.stopPropagation()
            if (e.delta > 6) return
            playSound('select')
            select(aircraft.id)
          }}
        >
          <boxGeometry args={[length, height, span]} />
        </mesh>
      </group>
      {/* Gold stand marking under the hovered aircraft */}
      <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]} visible={hovered} raycast={noRaycast}>
        <ringGeometry args={[Math.max(length, span) * 0.53, Math.max(length, span) * 0.55, 96]} />
        <meshBasicMaterial color="#e7c98a" transparent opacity={0.9} toneMapped={false} />
      </mesh>
    </group>
  )
}

function Lineup({ onSettled }: { onSettled: (shown: boolean) => void }) {
  const rtl = useStore((s) => s.lang === 'ar')
  const rows = useThree((s) => lineupRows(s.size.width / Math.max(1, s.size.height)))
  const { items } = useMemo(() => lineupLayout(rtl, rows), [rtl, rows])
  const shown = useRef(0)
  useLayoutEffect(() => () => onSettled(false), [onSettled])
  return (
    <group>
      {items.map((it) => (
        <LineupAircraft
          key={it.aircraft.id}
          aircraft={it.aircraft}
          center={it.center}
          yaw={it.yaw}
          onIn={() => {
            if (++shown.current < items.length) return
            onSettled(true)
            document.documentElement.dataset.ready = '1'
          }}
        />
      ))}
      <TagProjector />
    </group>
  )
}

/** Moves the DOM labels over their aircraft every frame (cheaper and calmer than one React root per label). */
function TagProjector() {
  const camera = useThree((s) => s.camera)
  const size = useThree((s) => s.size)
  const v = useMemo(() => new THREE.Vector3(), [])
  useFrame(() => {
    for (const [id, el] of lineupTags) {
      const at = tagAnchors.get(id)
      if (!at) {
        el.style.visibility = 'hidden'
        continue
      }
      v.copy(at).project(camera)
      const visible = v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05
      el.style.visibility = visible ? 'visible' : 'hidden'
      el.style.transform = `translate(${((v.x * 0.5 + 0.5) * size.width).toFixed(1)}px, ${((-v.y * 0.5 + 0.5) * size.height).toFixed(1)}px) translate(-50%, -100%)`
    }
  })
  return null
}

// ---------- Camera ----------

function corners(box: THREE.Box3) {
  const pts: THREE.Vector3[] = []
  for (let i = 0; i < 8; i++) pts.push(new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z))
  return pts
}

/** A part of the screen, as fractions (x to the right, y down), that the aircraft should fill. */
interface Region {
  x0: number
  x1: number
  y0: number
  y1: number
}

/**
 * Distance and focal offset that fit the points into a region of the screen,
 * leaving the rest to the interface (text column, top bar, fleet rail).
 * `tighten` < 1 comes closer than the points allow (for box corners, which are
 * mostly empty air); with real outline points (`tighten` >= 1) the result is
 * checked with the shifted camera's true projection, since the focal offset
 * adds parallax that pushes near points (a wingtip) further out.
 */
function frameIn(points: THREE.Vector3[], center: THREE.Vector3, dir: THREE.Vector3, fov: number, aspect: number, r: Region, tighten = 1) {
  const tanV = Math.tan(THREE.MathUtils.degToRad(fov) / 2)
  const tanH = tanV * aspect
  const w = r.x1 - r.x0
  const h = r.y1 - r.y0
  const fovIn = THREE.MathUtils.radToDeg(2 * Math.atan(tanV * h))
  let d = fitDistance(points, center, dir, fovIn, (aspect * w) / h) * tighten
  // camera-controls' focal offset moves the camera along its own axes, with y pointing down the screen.
  const offsets = (dist: number) => {
    const frameH = 2 * dist * tanV
    return { offsetX: -((r.x0 + r.x1) / 2 - 0.5) * frameH * aspect, offsetY: -((r.y0 + r.y1) / 2 - 0.5) * frameH }
  }
  if (tighten >= 1) {
    const forward = dir.clone().negate()
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize()
    const up = new THREE.Vector3().crossVectors(right, forward).normalize()
    const cam = new THREE.Vector3()
    const rel = new THREE.Vector3()
    for (let i = 0; i < 8; i++) {
      const o = offsets(d)
      cam.copy(center).addScaledVector(dir, d).addScaledVector(right, o.offsetX).addScaledVector(up, -o.offsetY)
      let over = 0
      for (const p of points) {
        rel.copy(p).sub(cam)
        const depth = Math.max(1e-3, rel.dot(forward))
        const x = (rel.dot(right) / (depth * tanH) + 1) / 2
        const y = (1 - rel.dot(up) / (depth * tanV)) / 2
        over = Math.max(over, (r.x0 - x) / w, (x - r.x1) / w, (r.y0 - y) / h, (y - r.y1) / h)
      }
      if (over <= 0.004) break
      d *= 1 + over * 1.15
    }
  }
  return { d, ...offsets(d) }
}

function StageCamera() {
  const reducedMotion = useReducedMotion()
  const invalidate = useThree((s) => s.invalidate)
  const ref = useRef<CameraControlsImpl>(null)
  const selected = useLanding((s) => s.selected)
  const mode = useLanding((s) => s.mode)
  const welcomed = useLanding((s) => s.welcomed)
  const leaving = useLanding((s) => s.leaving)
  const outlineTick = useLanding((s) => s.outlineTick)
  // The framing depends on the size of the text blocks around the stage: re-frame when they change.
  const [layoutTick, setLayoutTick] = useState(0)
  useEffect(() => {
    const ro = new ResizeObserver(() => setLayoutTick((t) => t + 1))
    const raf = requestAnimationFrame(() => {
      for (const sel of ['.lp-info', '.lp-compare', '.lp-rail', '.lp-gate-body']) {
        const el = document.querySelector(sel)
        if (el) ro.observe(el)
      }
    })
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [mode, selected, welcomed])
  const rtl = useStore((s) => s.lang === 'ar')
  const size = useThree((s) => s.size)
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera
  const sway = useRef({ t: 0, base: 0, amp: 0, fov: FOV_SHOWROOM })
  const aspect = size.width / Math.max(1, size.height)
  const wide = size.width > 900 && aspect > 1.15
  const phone = size.width <= 860

  useEffect(() => {
    const c = ref.current
    if (!c) return
    if (mode === 'compare') {
      const { box } = lineupLayout(rtl, lineupRows(aspect))
      const center = box.getCenter(new THREE.Vector3())
      center.y = 2
      const dir = new THREE.Vector3(-1, 0.52, 0).normalize()
      // Between the heading block (plus room for the name tags) and the fleet rail, measured from
      // the page's layout (offsets ignore the entrance animation's transforms).
      const frame = () => {
        const head = document.querySelector<HTMLElement>('.lp-compare')
        const rail = document.querySelector<HTMLElement>('.lp-rail')
        const H = Math.max(1, size.height)
        const top = head ? (head.offsetTop + head.offsetHeight + 58) / H : 0.3
        const bottom = rail ? (rail.offsetTop - 14) / H : 0.79
        const region: Region = { x0: phone ? 0.03 : 0.04, x1: phone ? 0.97 : 0.96, y0: THREE.MathUtils.clamp(top, 0.2, 0.5), y1: THREE.MathUtils.clamp(bottom, 0.6, 0.9) }
        const f = frameIn(corners(box), center, dir, FOV_COMPARE, aspect, region, 0.9)
        sway.current.fov = FOV_COMPARE
        c.smoothTime = 1.1
        c.minDistance = f.d * 0.55
        c.maxDistance = f.d * 1.25
        void c.setLookAt(center.x + dir.x * f.d, center.y + dir.y * f.d, center.z + dir.z * f.d, center.x, center.y, center.z, !reducedMotion)
        void c.setFocalOffset(f.offsetX, f.offsetY, 0, !reducedMotion)
        invalidate()
        if (import.meta.env.DEV) Object.assign(window, { __stage: { c, region, f, box, center } })
      }
      // The heading mounts in the same update as this effect: measure on the next frame.
      const raf = requestAnimationFrame(frame)
      return () => cancelAnimationFrame(raf)
    }
    const aircraft = findAircraft(selected)!
    const box = nominalBox(aircraft)
    const center = box.getCenter(new THREE.Vector3())
    center.y = aircraft.dimensions.height * 0.42
    // The model's real outline once it has loaded; until then the box, pulled in for the air around swept wings.
    const outline = outlines.get(aircraft.id)
    // Front-left and low, like a photograph on the ramp; mirrored for Arabic so the nose faces the text.
    // Behind the welcome screen (which hides the stage): the same shot, turned and pulled back, so that
    // the camera glides into place as the hangar opens.
    const showroomDir = new THREE.Vector3(-0.64, 0.2, rtl ? -0.74 : 0.74).normalize()
    const dir = welcomed ? showroomDir : showroomDir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), rtl ? 0.42 : -0.42)
    // The free part of the screen: beside the text column on wide screens; on phones and narrow
    // windows, between the top bar (and filters) and the text block, measured from the layout.
    let region: Region = wide
      ? rtl
        ? { x0: 0.03, x1: 0.58, y0: 0.13, y1: 0.78 }
        : { x0: 0.42, x1: 0.97, y0: 0.13, y1: 0.78 }
      : phone
        ? { x0: 0.03, x1: 0.97, y0: 0.15, y1: 0.36 }
        : { x0: 0.05, x1: 0.95, y0: 0.12, y1: 0.5 }
    if (!wide) {
      const H = Math.max(1, size.height)
      const bar = document.querySelector<HTMLElement>('.lp-filters') ?? document.querySelector<HTMLElement>('.lp-top')
      const info = document.querySelector<HTMLElement>('.lp-info')
      const top = bar ? bar.getBoundingClientRect().bottom + 10 : region.y0 * H
      const bottom = info ? info.offsetTop - 6 : region.y1 * H
      if (bottom - top > H * 0.18) region = { ...region, y0: top / H, y1: bottom / H }
    }
    // Fit over the whole slow sway, so a wingtip never leaves the screen at either end of it.
    const fit = (d: THREE.Vector3) => (outline ? frameIn(outline, center, d, FOV_SHOWROOM, aspect, region, 1.02) : frameIn(corners(box), center, d, FOV_SHOWROOM, aspect, region, 0.7))
    let f = fit(dir)
    if (!reducedMotion)
      for (const a of [-SWAY, -SWAY / 2, SWAY / 2, SWAY]) {
        const g = fit(dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), a))
        if (g.d > f.d) f = g
      }
    if (!welcomed) f = { ...f, d: f.d * 1.22 }
    sway.current.fov = FOV_SHOWROOM
    c.smoothTime = welcomed ? 1.25 : 0.01
    c.minDistance = f.d * 0.5
    c.maxDistance = f.d * 1.45
    void c.setLookAt(center.x + dir.x * f.d, center.y + dir.y * f.d, center.z + dir.z * f.d, center.x, center.y, center.z, !reducedMotion)
    void c.setFocalOffset(f.offsetX, f.offsetY, 0, !reducedMotion)
    sway.current = { ...sway.current, t: 0, base: Math.atan2(dir.x, dir.z), amp: 0 }
    invalidate()
  }, [selected, mode, welcomed, rtl, size, aspect, wide, phone, outlineTick, layoutTick, reducedMotion, invalidate])

  // Explore: a short dolly towards the aircraft while the page fades.
  useEffect(() => {
    const c = ref.current
    if (!c || !leaving || reducedMotion) return
    c.smoothTime = 0.55
    void c.dolly(c.distance * 0.32, true)
  }, [leaving, reducedMotion])

  // A slow sway around the aircraft when nobody is turning it; the field of view eases between modes.
  useFrame((_, dt) => {
    const c = ref.current
    if (!c) return
    const s = sway.current
    // Near plane in step with the distance: the line-up is seen from ~600 m, where a fixed 0.5 m
    // near plane would leave too little depth precision for windows and door outlines on the skin.
    const near = THREE.MathUtils.clamp(c.distance * 0.04, 0.5, 40)
    const nearOff = Math.abs(camera.near - near) > camera.near * 0.15
    if (nearOff) camera.near = near
    const changingFov = Math.abs(camera.fov - s.fov) > 0.01
    if (changingFov) camera.fov = reducedMotion ? s.fov : camera.fov + (s.fov - camera.fov) * Math.min(1, dt * 3)
    if (nearOff || changingFov) camera.updateProjectionMatrix()
    const { touchedAt, mode: m } = useLanding.getState()
    if (reducedMotion || m !== 'showroom' || performance.now() - touchedAt < 4000) {
      s.amp = 0
      s.t = 0
      s.base = c.azimuthAngle
      return
    }
    s.t += Math.min(dt, 0.05)
    s.amp = Math.min(SWAY, s.amp + dt * 0.08)
    void c.rotateAzimuthTo(s.base + s.amp * Math.sin(s.t * 0.16), false)
  })

  return (
    <CameraControls
      ref={ref}
      makeDefault
      smoothTime={1}
      minPolarAngle={Math.PI * 0.18}
      maxPolarAngle={Math.PI * 0.49}
      dollyToCursor={false}
      mouseButtons={{ left: CameraControlsImpl.ACTION.ROTATE, middle: CameraControlsImpl.ACTION.NONE, right: CameraControlsImpl.ACTION.NONE, wheel: CameraControlsImpl.ACTION.DOLLY }}
      touches={{ one: CameraControlsImpl.ACTION.TOUCH_ROTATE, two: CameraControlsImpl.ACTION.TOUCH_DOLLY, three: CameraControlsImpl.ACTION.NONE }}
      onControlStart={() => useLanding.getState().touch()}
    />
  )
}

export function LandingStage() {
  const reducedMotion = useReducedMotion()
  const selected = useLanding((s) => s.selected)
  const mode = useLanding((s) => s.mode)
  const welcomed = useLanding((s) => s.welcomed)
  const rtl = useStore((s) => s.lang === 'ar')
  const aircraft = findAircraft(selected)!
  // The aircraft shades itself once it stands complete: the shadow is drawn from what is on the stand.
  const [settled, setSettled] = useState(false)
  const bounds = useMemo(() => (mode === 'showroom' ? nominalBox(aircraft) : lineupLayout(rtl, lineupRows(window.innerWidth / Math.max(1, window.innerHeight))).box), [mode, aircraft, rtl])
  return (
    <Canvas
      className="lp-canvas"
      frameloop={reducedMotion ? 'demand' : 'always'}
      dpr={[1, 1.75]}
      camera={{ fov: FOV_SHOWROOM, near: 0.5, far: 3000, position: [-140, 60, 140] }}
      shadows={{ type: THREE.PCFShadowMap }}
      gl={{ antialias: true, alpha: false, preserveDrawingBuffer: false, toneMapping: sceneToneMapping }}
      onCreated={({ gl }) => {
        gl.localClippingEnabled = true
      }}
    >
      <Backdrop aircraft={aircraft} bounds={bounds} mood="studio" lettering={welcomed && mode === 'showroom'} ring={mode === 'showroom'} shadows={settled ? 1 : 0} />
      {mode === 'showroom' ? (
        <Showroom onSettled={setSettled} />
      ) : (
        <Suspense fallback={null}>
          <Lineup onSettled={setSettled} />
        </Suspense>
      )}
      <StageCamera />
    </Canvas>
  )
}
