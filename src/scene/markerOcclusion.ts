import { Box3, Vector3, type Intersection, type Mesh, type Raycaster } from 'three'

/** Refit world bounds once for all the markers in an occlusion pass. The
 * detailed raycast still runs on the original mesh, with its current material
 * and picking rules. Keep mesh order for equal-distance hits on shared edges.
 */
export class MarkerOcclusion {
  private meshes: Mesh[] = []
  private readonly bounds: Box3[] = []
  private readonly candidates: Mesh[] = []
  private readonly point = new Vector3()
  private readonly hits: Intersection[] = []

  prepare(meshes: Mesh[]) {
    this.meshes = meshes
    this.bounds.length = meshes.length
    for (let i = 0; i < meshes.length; i++) {
      const { geometry, matrixWorld } = meshes[i]
      if (!geometry.boundingBox) geometry.computeBoundingBox()
      const box = this.bounds[i] ??= new Box3()
      box.copy(geometry.boundingBox!).applyMatrix4(matrixWorld).expandByScalar(1e-5)
    }
  }

  first(raycaster: Raycaster) {
    const { ray, far } = raycaster
    const { candidates, bounds, meshes, point, hits } = this
    candidates.length = 0
    hits.length = 0
    for (let i = 0; i < meshes.length; i++) {
      const box = bounds[i]
      // For an origin inside a box, intersectBox returns the exit, which
      // could be beyond the marker even though a surface is closer.
      if (box.containsPoint(ray.origin) ||
          (ray.intersectBox(box, point) && point.distanceToSquared(ray.origin) <= far * far))
        candidates.push(meshes[i])
    }
    return raycaster.intersectObjects(candidates, false, hits)[0]?.object
  }
}
