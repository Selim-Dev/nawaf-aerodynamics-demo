/**
 * Suggests the "frame" block of aircraft.json for a model: the uniform scale
 * that gives the published overall length, the nose tip at x = 0, the lowest
 * point (tyres) at y = 0 and the span centred on z = 0.
 *
 *   npm run fit-frame -- public/aircraft/b787/model.glb --length 56.72 [--rotation '[0,-90,0]'] [--exclude-below 0.2]
 *
 * --rotation is applied first (degrees, XYZ), so the nose points to -X and the
 * fin up. The printed sizes are worth comparing with the published span and
 * height: a large mismatch means the length is off, or something stray is in the model.
 */
import * as THREE from 'three'
import { frameMatrix, meshBox, readDoc } from './lib/gltf.ts'

const argv = process.argv.slice(2)
const opt = (name: string) => {
  const i = argv.indexOf(name)
  return i >= 0 ? argv[i + 1] : undefined
}
const file = argv[0]
const length = Number(opt('--length'))
if (!file || !length) {
  console.error("usage: npm run fit-frame -- <model.glb> --length <metres> [--rotation '[x,y,z]']")
  process.exit(1)
}
const rotation = JSON.parse(opt('--rotation') ?? '[0,0,0]') as [number, number, number]
const doc = await readDoc(file)
const rot = frameMatrix({ scale: 1, rotation, offset: [0, 0, 0] })
const box = new THREE.Box3()
for (const n of doc.getRoot().listNodes()) if (n.getMesh()) box.union(meshBox(n, rot))
const size = box.getSize(new THREE.Vector3())
const scale = length / size.x
const offset = [-box.min.x * scale, -box.min.y * scale, -((box.min.z + box.max.z) / 2) * scale].map((v) => +v.toFixed(4)) as [number, number, number]
console.log(JSON.stringify({ scale: +scale.toFixed(6), rotation, offset }))
console.log(`in the aircraft frame: length ${(size.x * scale).toFixed(2)} m, height ${(size.y * scale).toFixed(2)} m, span ${(size.z * scale).toFixed(2)} m`)
