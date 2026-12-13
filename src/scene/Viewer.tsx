import { lazy, Suspense, useEffect, useLayoutEffect, useRef } from 'react'
import { PCFShadowMap, Quaternion, Vector3 } from 'three'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import type { AircraftData } from '../data/aircraft'
import { useStore } from '../store'
import { AircraftModel } from './AircraftModel'
import { Backdrop } from './Backdrop'
import { CameraRig } from './CameraRig'
import { sceneToneMapping } from './environment'
import { GroundShadow } from './GroundShadow'
import { HotspotProjector } from './Hotspots'
import { ContactShading } from './ContactShading'
import { CUT_PLANES, setCutHeight, setCutSide } from './cutaway'
import { endWait } from './modelLoad'
import { liteGraphics } from './quality'
import { StructureContext } from './StructureContext'
import { SystemsLayer } from './SystemsLayer'
import { useUi } from '../ui/uiStore'

// Dev-only: the branch is a literal `false` in production builds, so the
// authoring tools are dropped from the bundle entirely.
const AuthoringScene = import.meta.env.DEV ? lazy(() => import('../authoring/AuthoringScene')) : null

/**
 * The top cutaway clips the whole scene, components included, so the cabin opens up from above.
 * The sky and floor are drawn by their own shaders, which ignore clipping, so they stay whole.
 */
function TopCut() {
  const gl = useThree((s) => s.gl)
  const invalidate = useThree((s) => s.invalidate)
  const on = useStore((s) => s.level === 'systems' && s.cutaway === 'top')
  useEffect(() => {
    gl.clippingPlanes = on ? CUT_PLANES.top : []
    invalidate()
    return () => {
      gl.clippingPlanes = []
    }
  }, [gl, on, invalidate])
  return null
}

/**
 * Phones and tablets draw without contact shading, whose own pacing lowers the resolution on a
 * slow computer. Here a slow phone does the same: while the camera moves, frames that keep
 * arriving at 30 a second or slower step the pixel ratio down one notch at a time, never
 * below 1. Pictures drawn one at a time, as when a finger passes over parts, are ignored.
 */
function PhonePace() {
  const setDpr = useThree((s) => s.setDpr)
  const pace = useRef({ slow: 0, moving: false, position: new Vector3(), turn: new Quaternion() })
  useFrame(({ camera, viewport, invalidate }, dt) => {
    const p = pace.current
    const moving = p.position.distanceToSquared(camera.position) > 1e-10 || p.turn.angleTo(camera.quaternion) > 1e-5
    const together = moving && p.moving
    p.moving = moving
    p.position.copy(camera.position)
    p.turn.copy(camera.quaternion)
    if (!together || dt >= 0.25 || viewport.dpr <= 1) return
    p.slow = dt > 0.03 ? p.slow + 1 : Math.max(0, p.slow - 2)
    if (p.slow < 45) return
    p.slow = 0
    setDpr(Math.max(1, Math.round((viewport.dpr - 0.35) * 100) / 100))
    invalidate()
  })
  return null
}

/**
 * Ends the loading screens' wait for the model (modelLoad.ts) once its first frame is drawn, so they
 * also cover the scene being built and its first, slowest frame. Mounted with the model.
 */
function ModelDrawn({ url }: { url: string }) {
  const done = useRef(false)
  useFrame(() => {
    if (done.current) return
    done.current = true
    // Frame callbacks run just before the frame is drawn: the wait ends straight after it.
    queueMicrotask(() => endWait(url))
  })
  return null
}

/** Store changes also drive imperative material updates, outside R3F's prop diff. */
function RedrawOnChange() {
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => {
    const scene = useStore.subscribe(() => invalidate())
    const ui = useUi.subscribe((s, prev) => {
      if (s.phase !== prev.phase || s.backdrop !== prev.backdrop || !!s.figure !== !!prev.figure) invalidate()
    })
    return () => { scene(); ui() }
  }, [invalidate])
  return null
}

export function Viewer({ data }: { data: AircraftData }) {
  const select = useStore((s) => s.select)
  const authorMode = useStore((s) => s.authorMode)
  const { fov, position } = data.aircraft.camera
  const { cutaway, fuselage } = data.aircraft
  // The top cut opens the cabin just above head height, wherever this aircraft's floor is.
  useLayoutEffect(() => setCutHeight(cutaway?.top ?? (fuselage ? fuselage.floor + 1.2 : 4.7)), [cutaway, fuselage])
  // The side cut opens the fuselage only (its half-width plus a margin for fairings), not the wing.
  useLayoutEffect(() => setCutSide(fuselage ? fuselage.r * 1.12 + 0.35 : Math.max(2, data.aircraft.dimensions.length * 0.05)), [fuselage, data])

  return (
    <Canvas
      className="canvas"
      frameloop={authorMode === 'off' ? 'demand' : 'always'}
      dpr={[1, 1.75]}
      camera={{ fov, position, near: 0.025, far: 2600 }}
      shadows={{ type: PCFShadowMap }}
      gl={{ antialias: true, alpha: true, preserveDrawingBuffer: false, toneMapping: sceneToneMapping }}
      onCreated={({ gl }) => {
        gl.localClippingEnabled = true
        // Reading each shader's error log after compiling stalls the first frame of a new
        // layer. The shaders are fixed at build time, so only development checks them.
        gl.debug.checkShaderErrors = import.meta.env.DEV
      }}
      onPointerMissed={(e) => {
        if (e.type === 'click' && authorMode !== 'route') select(null)
      }}
    >
      {/* Sky, floor and lights are outside Suspense, so the studio is there while the aircraft downloads. */}
      <Backdrop aircraft={data.aircraft} />
      <Suspense fallback={null}>
        <AircraftModel data={data} />
        {data.aircraft.model !== 'placeholder' && <ModelDrawn url={import.meta.env.BASE_URL + data.aircraft.model} />}
        <StructureContext data={data} />
        <SystemsLayer data={data} />
        <HotspotProjector data={data} />
        {AuthoringScene && authorMode !== 'off' && <AuthoringScene data={data} />}
        <GroundShadow />
      </Suspense>
      <CameraRig data={data} />
      <TopCut />
      {liteGraphics ? <PhonePace /> : <ContactShading />}
      <RedrawOnChange />
    </Canvas>
  )
}
