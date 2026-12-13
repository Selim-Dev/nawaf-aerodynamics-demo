import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'

const noRaycast = () => {}

/** Bracket a small fitting without painting over the lens, placard or finish. */
export function InspectionCorners({ bounds }: { bounds: THREE.Box3 }) {
  const marker = useMemo(() => {
    const corners: THREE.Vector3[] = []
    for (const x of [bounds.min.x, bounds.max.x]) {
      for (const y of [bounds.min.y, bounds.max.y]) {
        for (const z of [bounds.min.z, bounds.max.z]) corners.push(new THREE.Vector3(x, y, z))
      }
    }
    const positions = new Float32Array(8 * 6)
    const geometry = new LineSegmentsGeometry().setPositions(positions)
    const vertices = geometry.getAttribute('instanceStart') as THREE.InterleavedBufferAttribute
    vertices.data.setUsage(THREE.DynamicDrawUsage)
    const group = new THREE.Group()
    const strokes = [
      new LineMaterial({ color: '#36291c', linewidth: 3.4, depthWrite: false, toneMapped: false }),
      new LineMaterial({ color: '#ffcb74', linewidth: 1.5, depthWrite: false, toneMapped: false }),
    ]
    strokes.forEach((material, i) => {
      const line = new LineSegments2(geometry, material)
      line.renderOrder = i + 1
      line.raycast = noRaycast
      line.frustumCulled = false
      group.add(line)
    })
    return {
      group, geometry, strokes, corners, positions, vertices, point: new THREE.Vector3(),
      viewProjection: new THREE.Matrix4(), previousView: new THREE.Matrix4(),
      inverseView: new THREE.Matrix4(), viewport: new THREE.Vector2(),
    }
  }, [bounds])
  useFrame(({ camera, size }) => {
    if (!size.width || !size.height) return
    const { group, corners, point, positions, vertices, viewProjection, previousView, inverseView, viewport } = marker
    camera.updateMatrixWorld()
    viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    if (viewport.x === size.width && viewport.y === size.height && previousView.equals(viewProjection)) return
    viewport.set(size.width, size.height)
    previousView.copy(viewProjection)
    let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity, front = Infinity
    for (const corner of corners) {
      point.copy(corner).applyMatrix4(viewProjection)
      if (point.z < -1 || point.z > 1) {
        group.visible = false
        return
      }
      left = Math.min(left, point.x)
      right = Math.max(right, point.x)
      bottom = Math.min(bottom, point.y)
      top = Math.max(top, point.y)
      front = Math.min(front, point.z)
    }
    // Project the bounds before drawing the brackets. Rear corners of a 3D box
    // can otherwise land over the fitting when seen from an oblique angle.
    left -= 10 / size.width
    right += 10 / size.width
    bottom -= 10 / size.height
    top += 10 / size.height
    const tickX = Math.min(25 / size.width, (right - left) * 0.27)
    const tickY = Math.min(25 / size.height, (top - bottom) * 0.27)
    inverseView.copy(viewProjection).invert()
    let offset = 0
    for (const x of [left, right]) for (const y of [bottom, top]) {
      point.set(x, y, front).applyMatrix4(inverseView).toArray(positions, offset)
      point.set(x === left ? x + tickX : x - tickX, y, front).applyMatrix4(inverseView).toArray(positions, offset + 3)
      point.set(x, y, front).applyMatrix4(inverseView).toArray(positions, offset + 6)
      point.set(x, y === bottom ? y + tickY : y - tickY, front).applyMatrix4(inverseView).toArray(positions, offset + 9)
      offset += 12
    }
    vertices.data.needsUpdate = true
    group.visible = true
  })
  useEffect(() => () => {
    marker.geometry.dispose()
    for (const material of marker.strokes) material.dispose()
  }, [marker])
  return <primitive object={marker.group} dispose={null} />
}
