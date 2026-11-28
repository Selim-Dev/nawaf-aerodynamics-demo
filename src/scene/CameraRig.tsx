import { useCallback, useEffect, useRef } from 'react'
import * as THREE from 'three'
import { CameraControls } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import type { Aircraft } from '../data/schema'
import { useStore } from '../store'
import { useUi } from '../ui/uiStore'
import { boundsFor, sceneRegistry } from './registry'

const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

/**
 * Distance along `dir` (target to camera) at which every given point fits the
 * view: each point must lie inside the frustum, so its sideways and vertical
 * offsets limit how close the camera may come.
 */
export function fitDistance(points: THREE.Vector3[], center: THREE.Vector3, dir: THREE.Vector3, fov: number, aspect: number) {
  const forward = dir.clone().negate()
  const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize()
  const up = new THREE.Vector3().crossVectors(right, forward).normalize()
  const tanV = Math.tan(THREE.MathUtils.degToRad(fov) / 2)
  const tanH = tanV * aspect
  const p = new THREE.Vector3()
  let d = 0
  for (const q of points) {
    p.copy(q).sub(center)
    const z = p.dot(dir)
    d = Math.max(d, z + Math.abs(p.dot(right)) / tanH, z + Math.abs(p.dot(up)) / tanV)
  }
  return d
}

/** Corners of every exterior part's box: a much tighter outline of an aircraft than one overall box or sphere. */
function partCorners() {
  const pts: THREE.Vector3[] = []
  for (const id of sceneRegistry.skin.keys()) {
    const b = sceneRegistry.bounds.get(id)
    if (!b || b.isEmpty()) continue
    for (let i = 0; i < 8; i++) pts.push(new THREE.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z))
  }
  return pts
}

/**
 * Orbit / zoom / pan, plus "fly to part" and "reset view" driven by the store.
 * The default view keeps the direction from aircraft.json but sets the
 * distance so the whole aircraft fits the canvas, whatever its shape.
 *
 * On the opening screen the camera sits lower and closer and sways slowly from
 * side to side; pressing Start glides it out to the default view.
 */
export function CameraRig({ aircraft }: { aircraft: Aircraft }) {
  const ref = useRef<CameraControls>(null)
  const focus = useStore((s) => s.focus)
  const overModel = useStore((s) => !!s.hovered)
  const inspecting = useStore((s) => s.debugColors || s.debugMeshes || s.authorMode !== 'off')
  const version = useStore((s) => s.sceneVersion)
  const phase = useUi((s) => s.phase)
  const rtl = useStore((s) => s.lang === 'ar')
  const size = useThree((s) => s.size)
  const fitted = useRef(false)
  /** True while the camera is where "Reset view" would put it, so a resize can re-fit without fighting the learner. */
  const atHome = useRef(false)
  const intro = useRef({ time: 0, azimuth: 0, polar: 0 })
  const settle = useRef(0)

  // Zoom limits and the closest focus follow the aircraft's size (16.7 m AW139 to 73.9 m 777).
  const extent = Math.max(aircraft.dimensions.length, aircraft.dimensions.span)

  const homeView = useCallback(() => {
    const cam = ref.current?.camera as THREE.PerspectiveCamera | undefined
    const corners = partCorners()
    const { position, target } = aircraft.camera
    if (!cam || !corners.length) return { pos: new THREE.Vector3(...position), target: new THREE.Vector3(...target) }
    const box = new THREE.Box3().setFromPoints(corners)
    const center = box.getCenter(new THREE.Vector3())
    const dir = new THREE.Vector3(...position).sub(new THREE.Vector3(...target)).normalize()
    // A little breathing room around the outline.
    const dist = fitDistance(corners, center, dir, cam.fov, cam.aspect) * 1.05
    return { pos: center.clone().addScaledVector(dir, dist), target: center }
  }, [aircraft])

  /**
   * Opening view: near floor level, with the aircraft moved out of the way of the title.
   * Wide screens put the text on the reading side and the aircraft beside it; tall
   * screens put the aircraft above the text. "shift" slides the picture sideways.
   */
  const introView = useCallback(() => {
    const home = homeView()
    const cam = ref.current?.camera as THREE.PerspectiveCamera | undefined
    const s = new THREE.Spherical().setFromVector3(home.pos.clone().sub(home.target))
    s.phi = THREE.MathUtils.degToRad(81)
    const target = home.target.clone()
    let shift = 0
    if (size.width > 860 && size.width / size.height >= 1.25 && cam) {
      // The nose points to the left of the picture, so the aircraft needs a little more room on that side.
      s.radius *= rtl ? 1.12 : 1.04
      target.y -= s.radius * 0.03
      const frameWidth = 2 * s.radius * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) * cam.aspect
      shift = frameWidth * (rtl ? 0.17 : -0.2)
    } else {
      // Portrait phones are fitted by width already; squarer windows have room to come closer.
      const portrait = size.width / size.height < 0.9
      s.radius *= portrait ? 1 : 0.85
      target.y -= s.radius * (portrait ? 0.09 : 0.19)
    }
    return { pos: target.clone().add(new THREE.Vector3().setFromSpherical(s)), target, shift }
  }, [homeView, size, rtl])

  const goHome = useCallback(
    (animate: boolean) => {
      const c = ref.current
      if (!c) return
      const { pos, target } = homeView()
      void c.setLookAt(pos.x, pos.y, pos.z, target.x, target.y, target.z, animate)
      void c.setFocalOffset(0, 0, 0, animate)
      atHome.current = true
    },
    [homeView],
  )

  // First fit once the model is in the registry, and again whenever the canvas changes shape
  // while the learner has not moved the camera (window resize, folding a side column).
  useEffect(() => {
    const c = ref.current
    if (!c || version === 0) return
    if (useUi.getState().phase === 'intro') {
      const { pos, target, shift } = introView()
      void c.setLookAt(pos.x, pos.y, pos.z, target.x, target.y, target.z, false)
      void c.setFocalOffset(shift, 0, 0, false)
      intro.current.azimuth = c.azimuthAngle
      intro.current.polar = c.polarAngle
      fitted.current = true
      return
    }
    if (!fitted.current) {
      goHome(false)
      fitted.current = true
    } else if (atHome.current) goHome(true)
  }, [version, introView, goHome, size])

  // Start pressed: glide out from the opening view to the default one.
  useEffect(() => {
    const c = ref.current
    if (!c || phase !== 'explore' || !fitted.current || atHome.current) return
    c.smoothTime = reducedMotion ? 0.35 : 1.15
    goHome(true)
    window.clearTimeout(settle.current)
    settle.current = window.setTimeout(() => {
      if (ref.current) ref.current.smoothTime = 0.35
    }, 2600)
    return () => window.clearTimeout(settle.current)
  }, [phase, goHome])

  useEffect(() => {
    const c = ref.current
    if (!c || focus.nonce === 0) return
    if (!focus.partId) {
      goHome(true)
      return
    }
    const box = boundsFor(focus.partId, useStore.getState().level === 'systems')
    if (!box || box.isEmpty()) return
    const sphere = box.getBoundingSphere(new THREE.Sphere())
    sphere.radius = Math.max(sphere.radius * 1.7, 1.6 + extent * 0.05)
    atHome.current = false
    // A part clearly on one side (a starboard exit, the right engine) is looked at from its own side;
    // otherwise the fuselage would stand between it and the camera.
    const side = Math.abs(sphere.center.z) > 0.35 ? Math.sign(sphere.center.z) : 0
    const target = c.getTarget(new THREE.Vector3())
    if (side && Math.sign(c.camera.position.z - target.z) !== side) void c.rotateAzimuthTo(Math.PI - c.azimuthAngle, true)
    void c.fitToSphere(sphere, true)
  }, [focus, goHome, extent])

  // The slow sway on the opening screen.
  useFrame((_, dt) => {
    const c = ref.current
    if (!c || !fitted.current || reducedMotion || useUi.getState().phase !== 'intro') return
    const s = intro.current
    s.time += Math.min(dt, 0.1)
    void c.rotateTo(s.azimuth + 0.3 * Math.sin(s.time * 0.17), s.polar, false)
  })

  const moved = () => {
    atHome.current = false
  }

  return (
    <CameraControls
      ref={ref}
      makeDefault
      minDistance={Math.max(1.2, extent * 0.05)}
      maxDistance={Math.max(110, extent * 3.2)}
      // Learners stay above the floor; the debug and authoring views may look at the belly from below.
      maxPolarAngle={inspecting ? Math.PI : Math.PI * 0.54}
      smoothTime={0.35}
      // Zoom towards the cursor only when it is on the aircraft; over empty sky or floor it would
      // drag the view away from the aircraft, so the wheel then zooms on the current target.
      dollyToCursor={overModel}
      onControlStart={moved}
      onControl={moved}
    />
  )
}
