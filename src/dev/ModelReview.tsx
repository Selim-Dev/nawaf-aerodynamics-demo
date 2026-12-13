/**
 * Dev-only model review sheet (never in the build). Renders a model from four
 * angles on metre grids, through an optional aircraft frame, to choose between
 * candidate models and to line a new model up with the aircraft frame.
 *
 *   /?review=/assets-src/b737/source.glb
 *   &frame={"scale":0.1,"rotation":[0,90,0],"offset":[20,0,0]}   GLB-to-aircraft-frame transform (aircraft.json "frame")
 *   &frameFrom=b737         use the frame in src/data/aircraft/b737/aircraft.json
 *   &hl=wing|flap           paint nodes whose name (or an ancestor's) matches in orange
 *   &only=gear              show only matching nodes;  &hide=BL\|  hide matching nodes
 *                           (names as in the glTF file and mapping.json, e.g. ^1MainWing\.004_157$)
 *   &colors=1               paint each node its own colour (&colors=material: each material)
 *   &view=3q|side|top|front|bottom|rear   a single large view instead of the sheet
 *   &box=x0,y0,z0,x1,y1,z1  frame only this region (aircraft-frame metres), for close-ups
 *
 * Hover the 3/4 view to read node names and triangle counts.
 *
 *   /?review=equipment      every detailed equipment shape (src/scene/equipment.ts) in the Systems view lighting
 *   &only=pump              only the families whose name matches
 *   &turn=200  &tilt=15     look from another side;  &look=hover|selected  show a highlight
 *   &paint=%23c0392b        repaint the main body, as a documented colour does
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { Component as EquipmentComponent, V3 } from '../data/schema'
import { frameMatrix } from '../scene/classifyParts'
import { EQUIPMENT_MODELS, equipmentGeometry, HardwareMaterial, type HardwareLook } from '../scene/equipment'
import { MOODS } from '../scene/moods'

const params = new URLSearchParams(window.location.search)
const aircraftFiles = import.meta.glob<{ default: { frame: unknown } }>('../data/aircraft/*/aircraft.json', { eager: true })

function readFrame() {
  const from = params.get('frameFrom')
  if (from) return aircraftFiles[`../data/aircraft/${from}/aircraft.json`]?.default.frame as Parameters<typeof frameMatrix>[0]
  const f = params.get('frame')
  return f ? (JSON.parse(f) as Parameters<typeof frameMatrix>[0]) : null
}

async function loadModel(url: string): Promise<THREE.Object3D> {
  if (url.endsWith('.obj')) return new OBJLoader().loadAsync(url)
  const loader = new GLTFLoader()
  const draco = new DRACOLoader().setDecoderPath('/node_modules/three/examples/jsm/libs/draco/gltf/')
  loader.setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder)
  return (await loader.loadAsync(url)).scene
}

const hash = (s: string) => {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

function prepare(src: THREE.Object3D) {
  const re = (k: string) => (params.get(k) ? new RegExp(params.get(k)!, 'i') : null)
  const hl = re('hl')
  const only = re('only')
  const hide = re('hide')
  const colors = params.get('colors')
  const root = new THREE.Group()
  const frame = readFrame()
  if (frame) {
    root.matrixAutoUpdate = false
    root.matrix.copy(frameMatrix(frame))
  }
  const model = src.clone(true)
  const orange = new THREE.MeshStandardMaterial({ color: '#ff8a1f', emissive: '#ff6a00', emissiveIntensity: 0.35 })
  const grey = new THREE.MeshStandardMaterial({ color: '#c9cfd8', roughness: 0.45 })
  model.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    // Original glTF names (three.js strips dots and spaces from object names; mapping.json uses the originals).
    const names: string[] = []
    for (let p: THREE.Object3D | null = m; p; p = p.parent) names.push((p.userData?.name as string | undefined) ?? p.name)
    const label = names.filter(Boolean).join(' < ')
    m.userData.label = label
    // A filter matches when any one name in the chain matches, so "^Wing\.001_12$" works as written.
    const test = (r: RegExp) => names.some((n) => n && r.test(n)) || r.test(label)
    if ((only && !test(only)) || (hide && test(hide))) m.visible = false
    if (hl && test(hl)) m.material = orange
    else if (colors) m.material = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL((hash(colors === 'material' ? (m.material as THREE.Material).name : label) % 360) / 360, 0.65, 0.45) })
    else if (!m.material || (m.material as THREE.Material).name === '') m.material = m.material ?? grey
  })
  root.add(model)
  root.updateMatrixWorld(true)
  const box = new THREE.Box3()
  root.traverse((o) => {
    const m = o as THREE.Mesh
    if (m.isMesh && m.visible) box.expandByObject(m)
  })
  // &box=x0,y0,z0,x1,y1,z1: frame this region (aircraft-frame metres) instead, for close-ups.
  const region = params.get('box')?.split(',').map(Number)
  if (region?.length === 6) box.set(new THREE.Vector3(...region.slice(0, 3)), new THREE.Vector3(...region.slice(3)))
  let tris = 0
  let nodes = 0
  root.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    nodes++
    const g = m.geometry
    tris += (g.index ? g.index.count : g.attributes.position.count) / 3
  })
  return { root, box, tris: Math.round(tris), nodes }
}

type ViewName = '3q' | 'side' | 'top' | 'front' | 'bottom' | 'rear'

function Env({ intensity = 1 }: { intensity?: number }) {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  useEffect(() => {
    const pm = new THREE.PMREMGenerator(gl)
    const tex = pm.fromScene(new RoomEnvironment(), 0.04).texture
    scene.environment = tex
    scene.environmentIntensity = intensity
    return () => {
      tex.dispose()
      pm.dispose()
    }
  }, [gl, scene, intensity])
  return null
}

function Grids({ box }: { box: THREE.Box3 }) {
  const size = box.getSize(new THREE.Vector3())
  const n = Math.ceil(Math.max(size.x, size.z, 4) / 5) * 5 + 10
  const c = box.getCenter(new THREE.Vector3())
  return (
    <group>
      {/* Ground grid (y = 0), 1 m cells, centred on the origin so station numbers read directly. */}
      <gridHelper args={[n * 2, n * 2, '#3b4a63', '#1d2636']} position={[0, 0, 0]} />
      <gridHelper args={[n * 2, (n * 2) / 5, '#6b7d99', '#2c3a52']} position={[0, 0.002, 0]} />
      {/* Back wall for the side view (XY plane behind the model) */}
      <gridHelper args={[n * 2, n * 2, '#3b4a63', '#1d2636']} rotation={[Math.PI / 2, 0, 0]} position={[0, 0, box.min.z - 2]} />
      {/* Axes: X red (aft), Y green (up), Z blue (port) */}
      <axesHelper args={[Math.max(size.x, size.y, size.z) * 0.35]} position={[0, 0.01, 0]} />
      <mesh position={[0, 0, 0]}>
        <sphereGeometry args={[Math.max(size.x, 1) * 0.006, 12, 8]} />
        <meshBasicMaterial color="#ff3355" />
      </mesh>
      <mesh position={c}>
        <boxGeometry args={[size.x, size.y, size.z]} />
        <meshBasicMaterial color="#e7c98a" wireframe transparent opacity={0.08} />
      </mesh>
    </group>
  )
}

function Camera({ view, box }: { view: ViewName; box: THREE.Box3 }) {
  const camera = useThree((s) => s.camera)
  const size = useThree((s) => s.size)
  const set = useThree((s) => s.set)
  const ortho = useMemo(() => new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 5000), [])
  const persp = useMemo(() => new THREE.PerspectiveCamera(30, 1, 0.05, 5000), [])
  useEffect(() => {
    const c = box.getCenter(new THREE.Vector3())
    const s = box.getSize(new THREE.Vector3())
    const L = Math.max(s.x, s.y, s.z)
    const aspect = size.width / size.height
    // Clip planes follow the model's size: sources come in metres, centimetres or inches.
    persp.near = ortho.near = L * 0.001
    persp.far = ortho.far = L * 20
    if (view === '3q') {
      persp.aspect = aspect
      persp.position.copy(c).add(new THREE.Vector3(-0.85, 0.42, 0.95).multiplyScalar(L * 1.25))
      persp.lookAt(c)
      persp.updateProjectionMatrix()
      set({ camera: persp })
      return
    }
    // Orthographic views: fit the two visible extents with a margin.
    const dirs: Record<Exclude<ViewName, '3q'>, [THREE.Vector3, THREE.Vector3, number, number]> = {
      side: [new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), s.x, s.y],
      top: [new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1), s.x, s.z],
      bottom: [new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1), s.x, s.z],
      front: [new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0), s.z, s.y],
      rear: [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), s.z, s.y],
    }
    const [dir, up, w, h] = dirs[view]
    const half = Math.max(w / aspect, h) * 0.56
    ortho.left = -half * aspect
    ortho.right = half * aspect
    ortho.top = half
    ortho.bottom = -half
    ortho.up.copy(up)
    ortho.position.copy(c).addScaledVector(dir, L * 3)
    ortho.lookAt(c)
    ortho.updateProjectionMatrix()
    set({ camera: ortho })
  }, [view, box, size, ortho, persp, set])
  return view === '3q' ? <OrbitControls camera={camera} target={box.getCenter(new THREE.Vector3())} makeDefault /> : null
}

function ViewCanvas({ src, view, onHover }: { src: THREE.Object3D; view: ViewName; onHover?: (s: string) => void }) {
  const prepared = useMemo(() => prepare(src), [src])
  return (
    <Canvas gl={{ antialias: true, preserveDrawingBuffer: true }} dpr={[1, 2]} style={{ background: '#0b111c' }}>
      <Env />
      <hemisphereLight args={['#dfe9ff', '#273246', 0.8]} />
      <directionalLight position={[-12, 40, 14]} intensity={1.6} />
      <directionalLight position={[34, 14, -26]} intensity={0.7} />
      <Camera view={view} box={prepared.box} />
      <Grids box={prepared.box} />
      <primitive
        object={prepared.root}
        onPointerMove={
          onHover
            ? (e: ThreeEvent<PointerEvent>) => {
                e.stopPropagation()
                const m = e.object as THREE.Mesh
                const g = m.geometry
                onHover(`${m.userData.label}  (${Math.round((g.index ? g.index.count : g.attributes.position.count) / 3)} tris)  @ ${e.point.toArray().map((v) => v.toFixed(2)).join(', ')}`)
              }
            : undefined
        }
      />
      <Spin />
    </Canvas>
  )
}

/** Keeps the page painting while models stream in (cheap: four small canvases). */
function Spin() {
  const t = useRef(0)
  useFrame((_, dt) => (t.current += dt))
  return null
}

export default function ModelReview() {
  return params.get('review') === 'equipment' ? <EquipmentReview /> : <FileReview />
}

/** Sizes taken from the aircraft data, so each shape is judged at the proportions it is really used at. */
const SAMPLES: Partial<Record<string, { shape: EquipmentComponent['shape']; size: V3 }>> = {
  'engine-driven-pump': { shape: 'cylinder', size: [0.3, 0.5, 0.3] },
  'electric-motor-pump': { shape: 'cylinder', size: [0.26, 0.42, 0.26] },
  'hydraulic-reservoir': { shape: 'capsule', size: [0.38, 0.85, 0.38] },
  accumulator: { shape: 'capsule', size: [0.26, 0.6, 0.26] },
  'filter-manifold': { shape: 'box', size: [0.21, 0.14, 0.22] },
  'power-transfer-unit': { shape: 'cylinder', size: [0.26, 0.55, 0.26] },
  'linear-actuator': { shape: 'cylinder', size: [0.16, 1.1, 0.16] },
  'servo-actuator': { shape: 'cylinder', size: [0.12, 0.55, 0.12] },
  'rotary-actuator': { shape: 'cylinder', size: [0.24, 0.4, 0.24] },
  'ball-screw-actuator': { shape: 'cylinder', size: [0.2, 0.9, 0.2] },
  'power-drive-unit': { shape: 'box', size: [0.5, 0.3, 0.5] },
  gearbox: { shape: 'cylinder', size: [0.26, 0.34, 0.26] },
  generator: { shape: 'cylinder', size: [0.36, 0.48, 0.36] },
  'starter-generator': { shape: 'cylinder', size: [0.38, 0.5, 0.38] },
  battery: { shape: 'box', size: [0.3, 0.3, 0.42] },
  'transformer-rectifier': { shape: 'box', size: [0.38, 0.3, 0.3] },
  'power-panel': { shape: 'box', size: [0.6, 1.3, 0.95] },
  computer: { shape: 'box', size: [0.45, 0.25, 0.25] },
  'equipment-rack': { shape: 'box', size: [0.5, 1.4, 1.1] },
  'external-power-receptacle': { shape: 'box', size: [0.12, 0.2, 0.3] },
  'fuel-pump': { shape: 'cylinder', size: [0.24, 0.42, 0.24] },
  'butterfly-valve': { shape: 'ellipsoid', size: [0.3, 0.3, 0.3] },
  'motor-valve': { shape: 'ellipsoid', size: [0.26, 0.26, 0.26] },
  'pressure-valve': { shape: 'cylinder', size: [0.16, 0.26, 0.16] },
  'non-return-valve': { shape: 'cylinder', size: [0.13, 0.21, 0.13] },
  'outflow-valve': { shape: 'box', size: [0.3, 0.4, 0.4] },
  'safety-valve': { shape: 'cylinder', size: [0.25, 0.22, 0.25] },
  'air-cycle-pack': { shape: 'box', size: [2.2, 0.6, 1.0] },
  'heat-exchanger': { shape: 'box', size: [0.55, 0.3, 0.36] },
  'mixer-unit': { shape: 'cylinder', size: [0.75, 1.4, 0.75] },
  fan: { shape: 'cylinder', size: [0.4, 0.5, 0.4] },
  'ram-air-turbine': { shape: 'ellipsoid', size: [0.9, 0.42, 0.42] },
  'fire-bottle': { shape: 'ellipsoid', size: [0.24, 0.24, 0.24] },
  'portable-extinguisher': { shape: 'cylinder', size: [0.13, 0.42, 0.13] },
  'oxygen-cylinder': { shape: 'cylinder', size: [0.24, 0.85, 0.24] },
  'water-tank': { shape: 'cylinder', size: [0.55, 1.2, 0.55] },
  'waste-tank': { shape: 'cylinder', size: [0.6, 1.1, 0.6] },
  'wheel-brake': { shape: 'cylinder', size: [0.6, 0.3, 0.6] },
  'smoke-detector': { shape: 'box', size: [0.15, 0.06, 0.15] },
  'fire-loop': { shape: 'cylinder', size: [0.035, 0.8, 0.035] },
  'drain-mast': { shape: 'box', size: [0.2, 0.22, 0.1] },
  'service-coupling': { shape: 'box', size: [0.3, 0.14, 0.3] },
  probe: { shape: 'box', size: [0.26, 0.12, 0.14] },
  'antenna-blade': { shape: 'box', size: [0.3, 0.28, 0.1] },
  handset: { shape: 'box', size: [0.06, 0.24, 0.09] },
  galley: { shape: 'box', size: [0.75, 2.0, 1.6] },
  lavatory: { shape: 'box', size: [0.95, 2.0, 0.95] },
  'overhead-bin': { shape: 'box', size: [3.2, 0.45, 0.6] },
  'attendant-seat': { shape: 'box', size: [0.4, 1.15, 0.46] },
  'crew-rest-module': { shape: 'box', size: [0.8, 1.1, 4.0] },
  'cargo-container': { shape: 'box', size: [1.53, 1.6, 2.0] },
  'slide-pack': { shape: 'box', size: [0.25, 0.5, 0.85] },
  'life-vest': { shape: 'box', size: [0.1, 0.5, 0.35] },
  'screen-bezel': { shape: 'box', size: [0.18, 0.2, 0.2] },
  sidestick: { shape: 'box', size: [0.12, 0.3, 0.12] },
  'control-column': { shape: 'box', size: [0.2, 0.7, 0.36] },
  'rudder-pedals': { shape: 'box', size: [0.25, 0.22, 0.34] },
  'throttle-quadrant': { shape: 'box', size: [0.45, 0.5, 0.34] },
}

const SWATCHES = ['#22b04f', '#2f7cf6', '#f2c230', '#ef4444', '#38bdf8', '#a855f7']

/** One cell per family: the shape, fitted to the cell, with its name, its triangles and any misfit. */
function EquipmentReview() {
  const only = params.get('only')
  const names = EQUIPMENT_MODELS.filter((m) => !only || new RegExp(only, 'i').test(m))
  const cols = Number(params.get('cols') ?? Math.ceil(Math.sqrt(names.length * 1.6))), rows = Math.ceil(names.length / cols)
  const items = useMemo(() => names.map((model, i) => {
    const c = { model, ...(SAMPLES[model] ?? { shape: 'box' as const, size: [0.4, 0.4, 0.4] as V3 }) }
    const t0 = performance.now()
    const geometry = equipmentGeometry(c)!
    const size = geometry.boundingBox!.getSize(new THREE.Vector3()).toArray()
    const misfit = Math.max(...size.map((v, k) => Math.abs(v - c.size[k])))
    const material = new HardwareMaterial(SWATCHES[i % SWATCHES.length], params.get('paint') ?? undefined)
    material.look((params.get('look') ?? 'base') as HardwareLook)
    const fit = geometry.userData.fit as number[]
    return { model, geometry, material, detail: geometry.userData.detail as number, stretch: Math.max(...fit) / Math.min(...fit), size: c.size, tris: geometry.index!.count / 3, misfit, ms: performance.now() - t0 }
  }), [])
  const turn = Number(params.get('turn') ?? -56) * Math.PI / 180, tilt = Number(params.get('tilt') ?? 24) * Math.PI / 180
  const total = items.reduce((sum, it) => sum + it.tris, 0)
  const bad = items.filter((it) => it.misfit > 1e-4 || it.tris > 2500 || it.tris < 300 || it.stretch > 1.2 || it.detail < 0.6).map((it) => `${it.model} ${Math.round(it.tris)} tris stretch ${it.stretch.toFixed(2)} detail ${it.detail}${it.misfit > 1e-4 ? ' MISFIT' : ''}`)
  const mood = MOODS.xray
  return (
    <div style={{ position: 'fixed', inset: 0, background: '#0a1424', color: '#dbe5f5', font: '11px/1.3 ui-monospace, Menlo, monospace' }}>
      <Canvas orthographic camera={{ position: [0, 0, 2000], zoom: 1, near: 0.1, far: 4000 }} gl={{ antialias: true, preserveDrawingBuffer: true }} dpr={[1, 2]}>
        <Env intensity={mood.env} />
        <hemisphereLight args={[mood.hemiSky, mood.hemiGround, mood.hemi]} />
        <directionalLight position={[-12, 40, 34]} intensity={mood.keyStrength} color={mood.key} />
        <directionalLight position={[34, 14, -26]} intensity={mood.rimStrength} color={mood.rim} />
        <EquipmentCells items={items} cols={cols} rows={rows} turn={turn} tilt={tilt} />
      </Canvas>
      {items.map((it, i) => (
        <div key={it.model} style={{ position: 'absolute', left: `${((i % cols) / cols) * 100}%`, top: `${(Math.floor(i / cols) / rows) * 100}%`, padding: 4, opacity: 0.85 }}>
          {it.model} <span style={{ opacity: 0.6 }}>{Math.round(it.tris)}</span>
        </div>
      ))}
      <div id="review-stats" style={{ position: 'absolute', right: 8, bottom: 6, background: 'rgba(5,8,15,0.8)', padding: '3px 8px', borderRadius: 6 }}>
        {items.length} families, {Math.round(total).toLocaleString()} triangles, {Math.max(...items.map((it) => it.ms)).toFixed(0)} ms slowest{bad.length ? ` · CHECK: ${bad.join('; ')}` : ''}
      </div>
    </div>
  )
}

function EquipmentCells({ items, cols, rows, turn, tilt }: { items: { model: string; geometry: THREE.BufferGeometry; material: THREE.Material; size: V3 }[]; cols: number; rows: number; turn: number; tilt: number }) {
  const { width, height } = useThree((s) => s.size)
  const w = width / cols, h = height / rows
  return items.map((it, i) => {
    // Fit the turned box, seen from the front, into the cell.
    const euler = new THREE.Euler(tilt, turn, 0)
    const m = new THREE.Matrix4().makeRotationFromEuler(euler)
    const seen = it.geometry.boundingBox!.clone().applyMatrix4(m).getSize(new THREE.Vector3())
    const scale = Math.min((w * 0.86) / seen.x, (h * 0.8) / seen.y)
    return <mesh key={it.model} geometry={it.geometry} material={it.material} rotation={euler} scale={scale}
      position={[((i % cols) + 0.5) * w - width / 2, height / 2 - (Math.floor(i / cols) + 0.54) * h, 0]} />
  })
}

function FileReview() {
  const url = params.get('review')!
  const [src, setSrc] = useState<THREE.Object3D | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [hover, setHover] = useState('')
  useEffect(() => {
    loadModel(url).then(setSrc, (e: Error) => setErr(String(e?.message ?? e)))
  }, [url])
  const stats = useMemo(() => (src ? prepare(src) : null), [src])
  const single = params.get('view') as ViewName | null
  const views: ViewName[] = single ? [single] : ['3q', 'side', 'top', 'front']
  const s = stats?.box.getSize(new THREE.Vector3())
  return (
    <div style={{ position: 'fixed', inset: 0, background: '#05080f', color: '#dbe5f5', font: '12px/1.4 ui-monospace, Menlo, monospace' }}>
      <div style={{ position: 'absolute', inset: 0, display: 'grid', gridTemplateColumns: single ? '1fr' : '1fr 1fr', gridTemplateRows: single ? '1fr' : '1fr 1fr', gap: 2 }}>
        {src && views.map((v) => (
          <div key={v} style={{ position: 'relative' }}>
            <ViewCanvas src={src} view={v} onHover={v === '3q' ? setHover : undefined} />
            <div style={{ position: 'absolute', left: 8, top: 6, opacity: 0.8 }}>{v}</div>
          </div>
        ))}
      </div>
      <div id="review-stats" style={{ position: 'absolute', left: 8, bottom: 6, background: 'rgba(5,8,15,0.8)', padding: '4px 8px', borderRadius: 6 }}>
        {err ? `error: ${err}` : stats && s
          ? `${url}  ·  ${stats.nodes} meshes  ·  ${stats.tris.toLocaleString()} tris  ·  min ${stats.box.min.toArray().map((v) => v.toFixed(2)).join(',')}  max ${stats.box.max.toArray().map((v) => v.toFixed(2)).join(',')}  size ${s.toArray().map((v) => v.toFixed(2)).join(' × ')}`
          : 'loading…'}
        {hover && <div style={{ color: '#ffb35c' }}>{hover}</div>}
      </div>
    </div>
  )
}
