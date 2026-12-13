import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { CameraControls } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import type { Aircraft } from '../data/schema'
import type { AircraftData } from '../data/aircraft'
import { prefersReducedMotion } from '../motion'
import { useStore } from '../store'
import { useUi } from '../ui/uiStore'
import { nearestSkin, planFlight, skinHit, solidSkin, type Flight, type Pose } from './flight'
import { boundsFor, focusBoundsFor, sceneRegistry, skinBox } from './registry'


/** The closest the picture ever starts, in metres. */
const NEAR = 0.025
/** How far the camera keeps from the skin, in metres: in general, and while inspecting a small fitting. */
const CLEARANCE = 0.22
const CLOSE_CLEARANCE = 0.05

/**
 * Distance along `dir` (target to camera) at which every given point fits the
 * view: each point must lie inside the frustum, so its sideways and vertical
 * offsets limit how close the camera may come.
 */
export function fitDistance(points: THREE.Vector3[], center: THREE.Vector3, dir: THREE.Vector3, fov: number, aspect: number) {
  const forward = dir.clone().negate()
  const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0))
  if (right.lengthSq() < 1e-12) right.set(1, 0, 0)
  else right.normalize()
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

function appendCorners(box: THREE.Box3, points: THREE.Vector3[]) {
  for (let i = 0; i < 8; i++) points.push(new THREE.Vector3(
    i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z,
  ))
}

/** Corners of every exterior part's box: a much tighter outline of an aircraft than one overall box or sphere. */
function partCorners() {
  const pts: THREE.Vector3[] = []
  for (const id of sceneRegistry.skin.keys()) {
    const b = sceneRegistry.bounds.get(id)
    if (!b || b.isEmpty()) continue
    appendCorners(b, pts)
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
export function CameraRig({ data }: { data: AircraftData }) {
  const aircraft: Aircraft = data.aircraft
  const ref = useRef<CameraControls>(null)
  const input = useThree((s) => s.gl.domElement.closest<HTMLElement>('.scene-input') ?? s.gl.domElement)
  const focus = useStore((s) => s.focus)
  const station = useStore((s) => s.level === 'systems' && s.activeSystem === 'cabin' &&
    s.selected === s.focus.partId ? s.focus.station : undefined)
  const overModel = useStore((s) => !!s.hovered)
  const version = useStore((s) => s.sceneVersion)
  const phase = useUi((s) => s.phase)
  const rtl = useStore((s) => s.lang === 'ar')
  const size = useThree((s) => s.size)
  const camera = useThree((s) => s.camera as THREE.PerspectiveCamera)
  const invalidate = useThree((s) => s.invalidate)
  const fitted = useRef(false)
  /** True while the camera is where "Reset view" would put it, so a resize can re-fit without fighting the learner. */
  const atHome = useRef(false)
  const lastFocus = useRef(0)
  const inspectedAspect = useRef<number | null>(null)
  const intro = useRef({ time: 0, azimuth: 0, polar: 0 })
  /** A planned move in progress (see flight.ts). Any touch of the mouse, wheel or screen ends it. */
  const flight = useRef<{ plan: Flight; elapsed: number; duration: number } | null>(null)
  /** Whether the last camera position is known to be a place the camera moved away from step by step. */
  const tracked = useRef(false)

  // Zoom limits and the closest focus follow the aircraft's size (16.7 m AW139 to 73.9 m 777).
  const extent = Math.max(aircraft.dimensions.length, aircraft.dimensions.span)

  // At seat height the narrow exterior lens crops away the adjacent panel
  // and pedestal. Reset and component close-ups use the aircraft's normal lens.
  useLayoutEffect(() => {
    camera.fov = station === 'cockpit' ? 78 : aircraft.camera.fov
    camera.updateProjectionMatrix()
    invalidate()
  }, [camera, station, aircraft.camera.fov, invalidate])

  const fly = useCallback((position: THREE.Vector3, target: THREE.Vector3, animate: boolean, duration?: number) => {
    const c = ref.current
    if (!c) return
    const jump = () => {
      flight.current = null
      tracked.current = false
      void c.setLookAt(...position.toArray(), ...target.toArray(), false)
    }
    if (!animate || prefersReducedMotion()) return jump()
    const from: Pose = { position: c.getPosition(new THREE.Vector3(), false), target: c.getTarget(new THREE.Vector3(), false) }
    const skin = useStore.getState().level === 'exterior' ? solidSkin(sceneRegistry.skinMeshes) : null
    const plan = planFlight(from, { position: position.clone(), target: target.clone() }, extent, skin && ((a, b, margin) => !skinHit(a, b, skin, margin)))
    // Boxed in on every side: a plain cut is better than a sweep through metal.
    if (!plan) return jump()
    flight.current = { plan, elapsed: 0, duration: duration ?? plan.duration }
    invalidate()
  }, [extent, invalidate])

  /** Into a seat or an aisle: the move begins a step behind, so it never passes through a wall. */
  const enter = useCallback((position: THREE.Vector3, target: THREE.Vector3, animate: boolean) => {
    const back = position.clone().sub(target).setY(0).setLength(0.35)
    fly(position.clone().add(back), target.clone().add(back), false)
    fly(position, target, animate, 0.9)
  }, [fly])

  const homeView = useCallback(() => {
    const cam = ref.current?.camera as THREE.PerspectiveCamera | undefined
    const { position, target } = aircraft.camera
    const corners = aircraft.camera.outline?.map((p) => new THREE.Vector3(...p)) ?? partCorners()
    if (!cam || !corners.length) return { pos: new THREE.Vector3(...position), target: new THREE.Vector3(...target) }
    const box = new THREE.Box3().setFromPoints(corners)
    const center = box.getCenter(new THREE.Vector3())
    const dir = new THREE.Vector3(...position).sub(new THREE.Vector3(...target)).normalize()
    if (aircraft.camera.outline) {
      // Solve both pairs of frustum planes, including perspective depth. The
      // plane that just touches each silhouette edge also tells us its centre.
      const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize()
      const up = new THREE.Vector3().crossVectors(dir, right)
      const tan = 0.84 * Math.tan(THREE.MathUtils.degToRad(cam.fov * 0.5))
      const target = new THREE.Vector3()
      let distance = -Infinity
      for (const [axis, slope] of [[right, tan * cam.aspect], [up, tan]] as const) {
        let plus = -Infinity, minus = -Infinity
        for (const p of corners) {
          const depth = p.dot(dir), offset = p.dot(axis) / slope
          plus = Math.max(plus, depth + offset)
          minus = Math.max(minus, depth - offset)
        }
        target.addScaledVector(axis, (plus - minus) * slope / 2)
        distance = Math.max(distance, (plus + minus) / 2)
      }
      const pos = target.clone().addScaledVector(dir, distance)
      target.addScaledVector(dir, center.dot(dir))
      return { pos, target }
    }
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
    (animate: boolean, duration?: number) => {
      const c = ref.current
      if (!c) return
      const { pos, target } = homeView()
      // Far enough to see the whole aircraft with room to spare, never a speck on the horizon.
      c.maxDistance = Math.max(30, pos.distanceTo(target) * 2)
      fly(pos, target, animate, duration)
      void c.setFocalOffset(0, 0, 0, animate && !prefersReducedMotion())
      atHome.current = true
    },
    [homeView, fly],
  )

  // First fit once the model is in the registry, and again whenever the canvas changes shape
  // while the learner has not moved the camera (window resize, folding a side column).
  useEffect(() => {
    const c = ref.current
    if (!c || version === 0) return
    if (useUi.getState().phase === 'intro') {
      const { pos, target, shift } = introView()
      c.maxDistance = Math.max(c.maxDistance, pos.distanceTo(target) * 2)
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
    goHome(true, 2.4)
  }, [phase, goHome])

  useEffect(() => {
    const c = ref.current
    if (!c) return
    sceneRegistry.readPose = () => {
      // A figure can open before a long fly-to settles. Back should return
      // to the fitted component. A pilot-controlled orbit owns its current pose.
      const fittedInspection = inspectedAspect.current !== null
      const ahead = fittedInspection && flight.current?.plan.to
      return {
        position: (ahead ? ahead.position : c.getPosition(new THREE.Vector3(), fittedInspection)).toArray(),
        target: (ahead ? ahead.target : c.getTarget(new THREE.Vector3(), fittedInspection)).toArray(),
        offset: c.getFocalOffset(new THREE.Vector3(), fittedInspection).toArray(),
      }
    }
    // Authoring only: place the camera for a close photograph (left out of the production build).
    if (import.meta.env.DEV) Object.assign(window, { __look: (eye: [number, number, number], target: [number, number, number]) => {
      useUi.setState({ phase: 'explore' })
      flight.current = null
      tracked.current = false
      c.minDistance = 0.02
      void c.setLookAt(...eye, ...target, false)
      c.update(1)
      invalidate()
    }, __pose: () => ({ position: c.getPosition(new THREE.Vector3(), false).toArray(), target: c.getTarget(new THREE.Vector3(), false).toArray(), flying: !!flight.current, near: (c.camera as THREE.PerspectiveCamera).near }),
    // Whether a straight step is free of the skin, for checking recorded camera paths by hand.
    __clear: (a: [number, number, number], b: [number, number, number]) => !skinHit(new THREE.Vector3(...a), new THREE.Vector3(...b), solidSkin(sceneRegistry.skinMeshes)) })
    return () => { sceneRegistry.readPose = null }
  }, [invalidate])

  // Limit the pan target to the occupied space while walking an interior station.
  // The pilot can still orbit or dolly away to see how the station fits the aircraft.
  useEffect(() => {
    const c = ref.current
    if (!c || !version || phase === 'intro') return
    if (station !== 'cockpit' && station !== 'cabin') {
      // Outside, the point the camera turns around stays near the aircraft, so it cannot be lost.
      const around = skinBox(new THREE.Box3())
      if (around.isEmpty()) return
      c.setBoundary(around.expandByScalar(extent * 0.15))
      return () => c.setBoundary()
    }
    const bounds = focus.partId ? boundsFor(focus.partId, true)?.clone() : undefined
    if (!bounds || bounds.isEmpty()) return
    if (station === 'cockpit') {
      for (const id of ['int-cockpit-seats', 'pilot-seat-left', 'pilot-seat-right', 'int-crew-seats']) {
        const seat = sceneRegistry.sysBounds.get(id)
        if (seat) bounds.union(seat)
      }
      bounds.expandByScalar(.18)
    } else {
      const bins = sceneRegistry.sysBounds.get('int-overhead-bins')
      bounds.max.y = bins && bins.max.y > bounds.max.y ? bins.max.y : bounds.max.y + 2
    }
    c.setBoundary(bounds)
    return () => c.setBoundary()
  }, [station, version, phase, extent, focus.partId])

  useEffect(() => {
    const c = ref.current
    if (!c || !version || !size.height || !size.width) return
    const aspect = size.width / size.height
    const newRequest = focus.nonce !== lastFocus.current
    // Resize a fitted inspection as the sheet opens or the device rotates.
    // A deliberate orbit, saved pose or walk into an aisle owns its own view.
    if (!newRequest && (inspectedAspect.current === null || inspectedAspect.current === aspect ||
      focus.partId !== useStore.getState().selected)) return
    const animate = !prefersReducedMotion()
    if (focus.pose) {
      inspectedAspect.current = null
      lastFocus.current = focus.nonce
      atHome.current = false
      flight.current = null
      tracked.current = false
      void c.setLookAt(...focus.pose.position, ...focus.pose.target, false)
      void c.setFocalOffset(...focus.pose.offset, false)
      return
    }
    if (!focus.partId) {
      inspectedAspect.current = null
      lastFocus.current = focus.nonce
      goHome(true)
      return
    }
    const state = useStore.getState()
    const part = data.partsById.get(focus.partId)
    let box = focusBoundsFor(focus.partId, state.level === 'systems')
    if (state.level === 'systems' && part?.inspectionLandmarks) {
      box = new THREE.Box3()
      for (const id of part.inspectionLandmarks) {
        const skin = sceneRegistry.bounds.get(id)
        if (skin) box.union(skin)
      }
    }
    if (!box || box.isEmpty()) return
    const roofCut = aircraft.cutaway?.top ?? (aircraft.fuselage ? aircraft.fuselage.floor + 1.2 : 4.7)
    if (state.level === 'systems' && state.cutaway === 'top' && box.min.y > roofCut) state.setCutaway('none')
    lastFocus.current = focus.nonce
    atHome.current = false
    if (focus.station === 'cockpit' || focus.station === 'cabin') {
      inspectedAspect.current = null
      const cockpit = aircraft.camera.cockpit
      if (focus.station === 'cockpit' && cockpit) {
        enter(new THREE.Vector3(...cockpit.eye), new THREE.Vector3(...cockpit.target), animate)
        return
      }
      const cabin = data.systemsById.get('cabin')
      const seat = cabin?.components.find((p) => ['pilot-seat-left', 'int-cockpit-seats', 'int-crew-seats'].includes(p.partId))
      const front = cabin?.components.find((p) => p.shape === 'seats')
      if (focus.station === 'cockpit' && seat?.position) {
        const [x, y, seatZ] = seat.position
        const z = seat.partId === 'int-crew-seats' ? -Math.abs(seatZ) : seatZ
        const panel = cabin?.components.find((part) =>
          part.position && ['deck-forward-station', 'deck-forward', focus.partId].includes(part.partId))
        const panelX = panel?.position?.[0] ?? x - 0.8
        const reach = Math.max(0.2, x - panelX)
        enter(new THREE.Vector3(x, y + 0.55, z), new THREE.Vector3(x - reach, y + 0.55 - reach * 0.23, z * 0.5), animate)
        return
      }
      if (front?.position) {
        const [x,y] = front.position
        const blocks = front.blocks
        // Stand on the port aisle of a twin-aisle installation.
        const z = blocks && blocks.length === 3 ? (blocks[1] * (front.seatWidth ?? 0.46) + (front.aisle ?? 0.5)) / 2 : 0
        enter(new THREE.Vector3(x - 0.45, y + 1.58, z), new THREE.Vector3(x + 3.2, y + 1.35, z), animate)
        return
      }
    }
    inspectedAspect.current = aspect
    const sphere = box.getBoundingSphere(new THREE.Sphere())
    const inspection = part?.inspectionView
    if (inspection && (!inspection.level || inspection.level === state.level) && !focus.detail && !focus.seatPoint) {
      const { eye, target, minimumWidth } = inspection
      const position = new THREE.Vector3(...eye)
      if (minimumWidth) {
        const centre = new THREE.Vector3(...target)
        const offset = position.clone().sub(centre)
        const cam = c.camera as THREE.PerspectiveCamera
        const distance = minimumWidth / (2 * aspect * Math.tan(THREE.MathUtils.degToRad(cam.getEffectiveFOV()) / 2))
        if (offset.length() < distance) position.copy(centre).add(offset.setLength(distance))
      }
      fly(position, new THREE.Vector3(...target), animate)
      return
    }
    let direction = part?.viewDirection
    if (focus.detail && !focus.seatPoint) {
      // Frame the visible width and height. A long, thin panel wastes most of
      // the stage when a bounding sphere supplies its inspection distance.
      const cam = c.camera as THREE.PerspectiveCamera
      const dir = direction ? new THREE.Vector3(...direction) :
        c.getPosition(new THREE.Vector3(), true).sub(c.getTarget(new THREE.Vector3(), true))
      dir.normalize()
      const corners: THREE.Vector3[] = []
      appendCorners(box, corners)
      const nearestFace = Math.max(...corners.map((point) => point.dot(dir))) - sphere.center.dot(dir)
      const distance = Math.max(c.minDistance, nearestFace + NEAR * 1.2,
        fitDistance(corners, sphere.center, dir, cam.fov, aspect) * 1.22)
      const eye = sphere.center.clone().addScaledVector(dir, distance)
      fly(eye, sphere.center, animate)
      return
    }
    if (focus.seatPoint) {
      sphere.center.set(...focus.seatPoint)
      sphere.radius = 1.12
      // View the actual pan and seat back from the aisle with the adjacent bank in context.
      direction = [-0.72, 0.95, focus.seatPoint[2] > 0 ? -0.6 : 0.6]
    } else {
      // Outside, a lamp or probe needs the skin around it to be recognised. “Zoom to part” goes closer.
      sphere.radius = Math.max(part?.locatorRadius ?? (state.level === 'exterior' ? 0.24 : 0.04), sphere.radius * 1.48)
    }
    if (direction) {
      const cam = c.camera as THREE.PerspectiveCamera
      const tan = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * Math.min(1, cam.aspect)
      const eye = sphere.center.clone().addScaledVector(new THREE.Vector3(...direction).normalize(), sphere.radius * Math.hypot(1, 1 / tan))
      // A large part seen from below would put the camera under the floor.
      if (state.level === 'exterior' && sphere.center.y > 0.4) eye.y = Math.max(eye.y, 0.2)
      fly(eye, sphere.center, animate)
      return
    }
    // A part clearly on one side (a starboard exit, the right engine) is looked at from its own side;
    // otherwise the fuselage would stand between it and the camera.
    const side = Math.abs(sphere.center.z) > 0.35 ? Math.sign(sphere.center.z) : 0
    const towards = c.getPosition(new THREE.Vector3(), false).sub(c.getTarget(new THREE.Vector3(), false)).normalize()
    if (side && Math.sign(towards.z) !== side) towards.z *= -1
    const eye = sphere.center.clone().addScaledVector(towards, Math.max(c.minDistance, c.getDistanceToFitSphere(sphere.radius)))
    // Coming from a low view, a part above the floor is not looked at from below the floor.
    if (state.level === 'exterior' && sphere.center.y > 0.4) eye.y = Math.max(eye.y, 0.2)
    fly(eye, sphere.center, animate)
  }, [focus, goHome, fly, enter, data, version, size.width, size.height])

  // One notch of a mouse wheel is a step, not a leap; two fingers on a screen follow the hand.
  useEffect(() => {
    const wheel = (e: WheelEvent) => {
      if (ref.current) ref.current.dollySpeed = 0.3
      guard.reach = Infinity
      // A pinch on a trackpad arrives as a wheel with Ctrl. The controls would change the lens, which
      // Reset view cannot undo: make it an ordinary zoom towards the cursor.
      if (!e.ctrlKey || !e.isTrusted) return
      e.preventDefault()
      e.stopImmediatePropagation()
      e.target?.dispatchEvent(new WheelEvent('wheel', { deltaY: e.deltaY * 8, clientX: e.clientX, clientY: e.clientY, bubbles: true, cancelable: true }))
    }
    const touch = (e: PointerEvent) => { if (ref.current && e.pointerType === 'touch') ref.current.dollySpeed = 1 }
    input.addEventListener('wheel', wheel, { capture: true, passive: false })
    input.addEventListener('pointerdown', touch, { capture: true })
    return () => {
      input.removeEventListener('wheel', wheel, { capture: true })
      input.removeEventListener('pointerdown', touch, { capture: true })
    }
  }, [input])

  // Planned moves. This runs before the controls update themselves (priority -1).
  const step = useMemo<Pose>(() => ({ position: new THREE.Vector3(), target: new THREE.Vector3() }), [])
  useFrame(({ invalidate }, dt) => {
    const c = ref.current
    const f = flight.current
    if (!c || !f) return
    f.elapsed += Math.min(dt, 0.1)
    const t = Math.min(1, f.elapsed / f.duration)
    f.plan.at(t, step)
    void c.setLookAt(...step.position.toArray(), ...step.target.toArray(), false)
    if (t < 1) invalidate()
    else {
      flight.current = null
      markCameraRest()
    }
  }, -2)

  // Outside, the skin is solid: turning, panning and zooming stop in front of it and slide along it.
  const guard = useMemo(() => ({ last: new THREE.Vector3(), now: new THREE.Vector3(), start: new THREE.Vector3(), target: new THREE.Vector3(), normal: new THREE.Vector3(), at: new THREE.Spherical(), end: new THREE.Spherical(), reach: Infinity }), [])
  useFrame(({ invalidate }) => {
    const c = ref.current
    if (!c) return
    const g = guard
    c.getPosition(g.now, false)
    const free = flight.current || useStore.getState().level !== 'exterior' || useUi.getState().phase === 'intro' || useStore.getState().authorMode !== 'off'
    if (free || !tracked.current) {
      // A planned move or a jump (Back, reduced motion) may end anywhere; watch the steps from there.
      g.last.copy(g.now)
      g.reach = Infinity
      tracked.current = !free
      return
    }
    if (g.now.distanceToSquared(g.last) < 1e-8) return
    const picked = useStore.getState().selected
    const fitting = picked ? sceneRegistry.bounds.get(picked) : undefined
    const wanted = fitting && fitting.min.distanceToSquared(fitting.max) < 12 ? CLOSE_CLEARANCE : CLEARANCE
    const skin = solidSkin(sceneRegistry.skinMeshes)
    // A move that ended nearer than that keeps its distance: the first touch must not push the camera away.
    const before = nearestSkin(g.last, skin, wanted)
    const clearance = before ? Math.max(0.03, before.distanceTo(g.last)) : wanted
    g.start.copy(g.now)
    const hit = skinHit(g.last, g.now, skin, clearance * 0.5)
    if (hit) {
      g.normal.copy(hit.face!.normal).transformDirection(hit.object.matrixWorld)
      if (g.normal.dot(g.target.subVectors(g.last, hit.point)) < 0) g.normal.negate()
      g.now.copy(hit.point).addScaledVector(g.normal, clearance)
      // A step along the surface must not enter a second surface.
      if (skinHit(g.last, g.now, skin)) g.now.copy(g.last)
    }
    for (let i = 0; i < 2; i++) {
      const close = nearestSkin(g.now, skin, clearance)
      if (!close) break
      g.normal.subVectors(g.now, close)
      const d = g.normal.length()
      if (d < 1e-4) { g.now.copy(g.last); break }
      g.now.addScaledVector(g.normal, (clearance - d) / d)
    }
    if (g.now.distanceToSquared(g.start) > 1e-8) {
      c.getTarget(g.target, false)
      const distance = g.now.distanceTo(g.target)
      // Turning goes on along the skin, but not so far that the aircraft shrinks away from the viewer.
      const held = distance < c.minDistance || distance > Math.max(g.reach * 1.6, g.reach + 0.3)
      if (held) g.now.copy(g.last)
      c.getSpherical(g.at, false)
      c.getSpherical(g.end, true)
      const turn = g.end.theta - g.at.theta, tilt = g.end.phi - g.at.phi
      void c.setLookAt(...g.now.toArray(), ...g.target.toArray(), false)
      if (!held && (turn || tilt)) {
        c.getSpherical(g.at, false)
        void c.rotateTo(g.at.theta + turn, g.at.phi + tilt, true)
      }
      c.camera.position.copy(g.now)
      c.camera.lookAt(g.target)
      invalidate()
    } else g.reach = Math.min(g.reach, c.distance)
    g.last.copy(g.now)
  })

  // The nearest thing the camera can see decides where the picture starts. A near plane that is
  // further away gives the depth buffer more steps, so thin strips on the skin do not flicker
  // when the whole aircraft is in view.
  useFrame(({ camera: view }) => {
    const c = ref.current
    if (!c) return
    let clear = Infinity
    if (useStore.getState().level === 'exterior') {
      for (const id of sceneRegistry.skin.keys()) {
        const box = sceneRegistry.bounds.get(id)
        if (box && !box.isEmpty()) clear = Math.min(clear, box.distanceToPoint(view.position))
      }
    } else clear = 0
    const near = Number.isFinite(clear) ? THREE.MathUtils.clamp(clear * 0.5, Math.min(CLEARANCE * 0.4, Math.max(NEAR, c.distance * 0.02)), 4) : NEAR
    const lens = view as THREE.PerspectiveCamera
    if (Math.abs(near / lens.near - 1) < 0.02) return
    lens.near = near
    lens.updateProjectionMatrix()
  })

  // The slow sway on the opening screen.
  useFrame(({ invalidate }, dt) => {
    const c = ref.current
    if (!c || !fitted.current || prefersReducedMotion() || useUi.getState().phase !== 'intro') return
    const s = intro.current
    s.time += Math.min(dt, 0.1)
    void c.rotateTo(s.azimuth + 0.3 * Math.sin(s.time * 0.17), s.polar, false)
    invalidate()
  })

  /**
   * Close to the aircraft, the point to turn around moves onto the skin in the middle of the picture.
   * It stays on the same line of sight, so nothing jumps. A point deep inside the fuselage would swing
   * the camera straight into the wall.
   */
  const pivotOnSkin = () => {
    const c = ref.current
    if (!c || useStore.getState().level !== 'exterior' || useUi.getState().phase === 'intro') return
    guard.reach = Infinity
    c.getPosition(guard.now, false)
    c.getTarget(guard.target, false)
    // While a small part is selected, the view keeps turning around that part.
    const picked = useStore.getState().selected
    const part = picked ? sceneRegistry.bounds.get(picked) : undefined
    if (part && part.min.distanceToSquared(part.max) < 12 && part.distanceToPoint(guard.target) < 0.05) return
    const hit = skinHit(guard.now, guard.target, solidSkin(sceneRegistry.skinMeshes))
    if (!hit || hit.distance > guard.now.distanceTo(guard.target) * 0.75) return
    guard.target.sub(guard.now).setLength(Math.max(hit.distance, c.minDistance * 1.1)).add(guard.now)
    void c.setLookAt(...guard.now.toArray(), ...guard.target.toArray(), false)
  }

  const moved = () => {
    flight.current = null
    atHome.current = false
    inspectedAspect.current = null
  }

  return (
    <CameraControls
      ref={ref}
      domElement={input}
      makeDefault
      minDistance={0.09}
      maxDistance={extent * 4}
      maxPolarAngle={Math.PI * 0.97}
      smoothTime={0.35}
      // Zoom towards the cursor only when it is on the aircraft; over empty sky or floor it would
      // drag the view away from the aircraft, so the wheel then zooms on the current target.
      dollyToCursor={overModel}
      onControlStart={() => {
        ref.current?.stop()
        moved()
        pivotOnSkin()
        useStore.getState().setHovered(null)
      }}
      onControl={moved}
      onRest={() => { if (!flight.current) markCameraRest() }}
    />
  )
}

/** Keep the last settled camera transition identifiable in a manual DevTools recording. */
function markCameraRest() {
  performance.clearMarks('aircraft-camera-rest')
  performance.mark('aircraft-camera-rest')
}
