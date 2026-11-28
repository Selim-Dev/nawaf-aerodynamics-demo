/**
 * Minimal AC3D (.ac) reader for FlightGear models, producing three.js meshes.
 *
 * AC3D is Y-up with +X aft and +Z to the left of the aircraft in FlightGear
 * models, which is exactly the app's aircraft frame, so vertices are used as
 * they are (FlightGear XML offsets, which are x aft / y right / z up, are
 * converted by the caller).
 *
 * Handles: MATERIAL, OBJECT hierarchy with loc/rot, texture/texrep/texoff,
 * crease, polygon SURFs (lines are skipped), smooth (0x10) and two-sided
 * (0x20) flags. Each object becomes one mesh per material, named after the
 * object; smooth surfaces get creased normals, flat ones face normals.
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import * as THREE from 'three'
import { mergeGeometries, mergeVertices, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { ImageData } from './threeToGltf.ts'

interface AcMaterial {
  name: string
  rgb: number[]
  emis: number[]
  spec: number[]
  shi: number
  trans: number
}
interface AcSurf {
  flags: number
  mat: number
  refs: [number, number, number][]
}
interface AcObject {
  type: string
  name: string
  loc: number[] | null
  rot: number[] | null
  texture: string | null
  texrep: [number, number]
  texoff: [number, number]
  crease: number
  verts: number[][]
  surfs: AcSurf[]
  kids: AcObject[]
}

export interface AcOptions {
  /** Skip objects (and their children) whose name matches. */
  exclude?: RegExp
  /** Keep only objects whose name matches (their children are kept too). */
  keep?: RegExp
  /** Prefix for mesh names, e.g. "mainrotor/". */
  prefix?: string
  /** Rewrites a texture file before use (recolouring a livery, for example). */
  texture?: (file: string, data: Buffer) => Buffer
}

function parse(text: string): { materials: AcMaterial[]; root: AcObject } {
  const lines = text.split(/\r?\n/)
  let i = 0
  const materials: AcMaterial[] = []
  const num = (s: string) => Number(s)
  const quoted = (s: string) => {
    const m = s.match(/"([^"]*)"/)
    return m ? m[1] : s.split(/\s+/)[1] ?? ''
  }
  if (!lines[i++].startsWith('AC3D')) throw new Error('not an AC3D file')

  function readObject(header: string): AcObject {
    const obj: AcObject = {
      type: header.split(/\s+/)[1] ?? 'poly',
      name: '',
      loc: null,
      rot: null,
      texture: null,
      texrep: [1, 1],
      texoff: [0, 0],
      crease: 61,
      verts: [],
      surfs: [],
      kids: [],
    }
    while (i < lines.length) {
      const line = lines[i++].trim()
      if (!line) continue
      const [kw, ...rest] = line.split(/\s+/)
      switch (kw) {
        case 'name':
          obj.name = quoted(line)
          break
        case 'data': {
          // "data <n>" then n characters of text, possibly over several lines
          let n = num(rest[0])
          while (n > 0 && i < lines.length) n -= lines[i++].length + 1
          break
        }
        case 'texture':
          obj.texture = quoted(line)
          break
        case 'texrep':
          obj.texrep = [num(rest[0]), num(rest[1])]
          break
        case 'texoff':
          obj.texoff = [num(rest[0]), num(rest[1])]
          break
        case 'rot':
          obj.rot = rest.slice(0, 9).map(num)
          break
        case 'loc':
          obj.loc = rest.slice(0, 3).map(num)
          break
        case 'crease':
          obj.crease = num(rest[0])
          break
        case 'url':
        case 'subdiv':
        case 'hidden':
        case 'locked':
        case 'folded':
          break
        case 'numvert': {
          const n = num(rest[0])
          for (let k = 0; k < n; k++) obj.verts.push(lines[i++].trim().split(/\s+/).slice(0, 3).map(num))
          break
        }
        case 'numsurf': {
          const n = num(rest[0])
          for (let k = 0; k < n; k++) {
            const surf: AcSurf = { flags: 0, mat: 0, refs: [] }
            while (i < lines.length) {
              const l = lines[i++].trim()
              if (!l) continue
              const [k2, ...r2] = l.split(/\s+/)
              if (k2 === 'SURF') surf.flags = parseInt(r2[0], 16)
              else if (k2 === 'mat') surf.mat = num(r2[0])
              else if (k2 === 'refs') {
                const m = num(r2[0])
                for (let q = 0; q < m; q++) {
                  const [vi, u, v] = lines[i++].trim().split(/\s+/).map(num)
                  surf.refs.push([vi, u ?? 0, v ?? 0])
                }
                break
              }
            }
            obj.surfs.push(surf)
          }
          break
        }
        case 'kids': {
          const n = num(rest[0])
          for (let k = 0; k < n; k++) {
            while (i < lines.length && !lines[i].trim().startsWith('OBJECT')) i++
            obj.kids.push(readObject(lines[i++].trim()))
          }
          return obj
        }
        default:
          break
      }
    }
    return obj
  }

  let root: AcObject | null = null
  while (i < lines.length) {
    const line = lines[i++].trim()
    if (line.startsWith('MATERIAL')) {
      const name = quoted(line)
      const after = line.slice(line.indexOf('"', line.indexOf('"') + 1) + 1).trim().split(/\s+/)
      const get = (key: string, n: number) => {
        const k = after.indexOf(key)
        return k >= 0 ? after.slice(k + 1, k + 1 + n).map(num) : new Array(n).fill(0)
      }
      materials.push({ name, rgb: get('rgb', 3), emis: get('emis', 3), spec: get('spec', 3), shi: get('shi', 1)[0], trans: get('trans', 1)[0] })
    } else if (line.startsWith('OBJECT')) {
      root = readObject(line)
      break
    }
  }
  if (!root) throw new Error('no OBJECT in file')
  return { materials, root }
}

/** Reads an .ac file into a Group of named meshes, in the file's own coordinates. */
export function readAc(file: string, opts: AcOptions = {}): THREE.Group {
  const { materials, root } = parse(readFileSync(file, 'utf8'))
  const dir = dirname(file)
  const group = new THREE.Group()
  const matCache = new Map<string, THREE.MeshStandardMaterial>()
  const imgCache = new Map<string, ImageData>()

  const materialFor = (mi: number, texture: string | null, twoSided: boolean) => {
    const key = `${mi}|${texture}|${twoSided}`
    const hit = matCache.get(key)
    if (hit) return hit
    const a = materials[mi] ?? { name: 'default', rgb: [1, 1, 1], emis: [0, 0, 0], spec: [0, 0, 0], shi: 32, trans: 0 }
    const m = new THREE.MeshStandardMaterial({
      name: a.name,
      color: new THREE.Color(a.rgb[0], a.rgb[1], a.rgb[2]),
      emissive: new THREE.Color(a.emis[0], a.emis[1], a.emis[2]),
      metalness: 0,
      // AC3D shininess runs 0-128; glossier surfaces get a lower roughness.
      roughness: THREE.MathUtils.clamp(0.85 - (a.shi / 128) * 0.55, 0.25, 0.9),
      transparent: a.trans > 0.01,
      opacity: 1 - a.trans,
      side: twoSided ? THREE.DoubleSide : THREE.FrontSide,
    })
    if (texture) {
      let img = imgCache.get(texture)
      if (!img) {
        const path = join(dir, texture)
        let data: Buffer = readFileSync(path)
        if (opts.texture) data = opts.texture(texture, data)
        img = { data: new Uint8Array(data), mimeType: texture.toLowerCase().endsWith('.jpg') ? 'image/jpeg' : 'image/png' }
        imgCache.set(texture, img)
      }
      m.userData.image = img
    }
    matCache.set(key, m)
    return m
  }

  const visit = (obj: AcObject, parent: THREE.Matrix4, kept: boolean) => {
    if (opts.exclude?.test(obj.name)) return
    const isKept = kept || !opts.keep || opts.keep.test(obj.name)
    const local = new THREE.Matrix4()
    if (obj.rot) {
      const r = obj.rot
      local.set(r[0], r[1], r[2], 0, r[3], r[4], r[5], 0, r[6], r[7], r[8], 0, 0, 0, 0, 1)
    }
    if (obj.loc) local.setPosition(obj.loc[0], obj.loc[1], obj.loc[2])
    const world = parent.clone().multiply(local)

    if (isKept && obj.surfs.length) {
      // Bucket triangles by material + two-sided flag, and smooth vs flat.
      const buckets = new Map<string, { mi: number; twoSided: boolean; smooth: number[]; smoothUv: number[]; flat: number[]; flatUv: number[] }>()
      const p = new THREE.Vector3()
      const vert = (vi: number) => p.set(obj.verts[vi][0], obj.verts[vi][1], obj.verts[vi][2]).applyMatrix4(world).toArray()
      for (const s of obj.surfs) {
        if ((s.flags & 0x0f) !== 0 || s.refs.length < 3) continue // lines and degenerate faces
        const twoSided = (s.flags & 0x20) !== 0
        const key = `${s.mat}|${twoSided}`
        let b = buckets.get(key)
        if (!b) buckets.set(key, (b = { mi: s.mat, twoSided, smooth: [], smoothUv: [], flat: [], flatUv: [] }))
        const pos = (s.flags & 0x10) !== 0 ? b.smooth : b.flat
        const uvs = (s.flags & 0x10) !== 0 ? b.smoothUv : b.flatUv
        for (let k = 1; k < s.refs.length - 1; k++)
          for (const ref of [s.refs[0], s.refs[k], s.refs[k + 1]]) {
            pos.push(...vert(ref[0]))
            // AC3D's v runs up from the bottom of the image; glTF's runs down from the top.
            uvs.push(ref[1] * obj.texrep[0] + obj.texoff[0], 1 - (ref[2] * obj.texrep[1] + obj.texoff[1]))
          }
      }
      for (const b of buckets.values()) {
        const parts: THREE.BufferGeometry[] = []
        for (const [pos, uv, smooth] of [
          [b.smooth, b.smoothUv, true],
          [b.flat, b.flatUv, false],
        ] as const) {
          if (!pos.length) continue
          let g = new THREE.BufferGeometry()
          g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
          if (smooth) g = toCreasedNormals(g, THREE.MathUtils.degToRad(obj.crease || 61))
          else g.computeVertexNormals()
          g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
          parts.push(g)
        }
        const merged = mergeVertices(parts.length > 1 ? mergeGeometries(parts)! : parts[0], 1e-5)
        const mesh = new THREE.Mesh(merged, materialFor(b.mi, obj.texture, b.twoSided))
        mesh.name = (opts.prefix ?? '') + (obj.name || 'object')
        if (!obj.texture) merged.deleteAttribute('uv')
        group.add(mesh)
      }
    }
    for (const kid of obj.kids) visit(kid, world, isKept)
  }
  visit(root, new THREE.Matrix4(), false)
  return group
}

/** FlightGear XML offsets (x aft, y right, z up; degrees) as a matrix in the aircraft frame (x aft, y up, z left). */
export function fgOffset(o: { x?: number; y?: number; z?: number; roll?: number; pitch?: number; heading?: number }) {
  const d = Math.PI / 180
  const m = new THREE.Matrix4().makeTranslation(o.x ?? 0, o.z ?? 0, -(o.y ?? 0))
  // FG roll is about its x axis (= ours), pitch about its y (= our -z), heading about its z (= our y).
  const r = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler((o.roll ?? 0) * d, (o.heading ?? 0) * d, -(o.pitch ?? 0) * d, 'YZX'))
  return m.multiply(r)
}
