import * as THREE from 'three'
import { liteGraphics } from './quality'

export type PartLook = 'base' | 'hover' | 'selected'

const HOVER = new THREE.Color('#2f8cff')
const SELECTED = new THREE.Color('#ff9a1f')

const cache = new WeakMap<THREE.Material, Partial<Record<PartLook, THREE.Material>>>()

export function disposeLooks(base: THREE.Material) {
  for (const m of Object.values(cache.get(base) ?? {})) m.dispose()
  cache.delete(base)
}

type ModelResource = THREE.BufferGeometry | THREE.Material | THREE.Texture
const resourceUsers = new WeakMap<ModelResource, number>()

/** Keep decoded GLB data reusable while releasing each renderer's GPU objects on last use.
 * Preview, full model and comparison views can briefly share geometries and textures. */
export function retainModelResources(meshes: Iterable<THREE.Mesh>) {
  const resources = new Set<ModelResource>()
  for (const mesh of meshes) {
    resources.add(mesh.geometry)
    const material = mesh.userData.baseMaterial ?? mesh.material
    for (const m of Array.isArray(material) ? material : [material]) {
      if (resources.has(m)) continue
      resources.add(m)
      for (const value of Object.values(m)) {
        if (value instanceof THREE.Texture) resources.add(value)
      }
    }
  }
  for (const resource of resources) resourceUsers.set(resource, (resourceUsers.get(resource) ?? 0) + 1)
  return () => {
    for (const resource of resources) {
      const remaining = (resourceUsers.get(resource) ?? 1) - 1
      if (remaining) resourceUsers.set(resource, remaining)
      else {
        resourceUsers.delete(resource)
        if (resource instanceof THREE.Material) disposeLooks(resource)
        resource.dispose()
      }
    }
  }
}

/** Returns the material to use for a part in a given state, cloning and tinting once per base material. */
export function lookFor(base: THREE.Material, look: PartLook): THREE.Material {
  if (look === 'base') return base
  let entry = cache.get(base)
  if (!entry) cache.set(base, (entry = {}))
  const hit = entry[look]
  if (hit) return hit

  const m = base.clone()
  const tint = look === 'hover' ? HOVER : SELECTED
  const std = m as THREE.MeshStandardMaterial
  // Shift the surface colour towards the tint and add a little glow. Glow alone
  // is invisible on white paint, which is already as bright as the screen gets.
  // Enough of the finish stays for a tyre, a hub and a strut to look different.
  if ('color' in std && std.color) std.color = std.color.clone().lerp(tint, look === 'hover' ? 0.5 : 0.68)
  if ('emissive' in std && std.emissive) {
    std.emissive = tint.clone()
    std.emissiveIntensity = look === 'hover' ? 0.1 : 0.13
  }
  entry[look] = m
  return m
}

/**
 * X-ray skin. Unlit, rim-weighted alpha with ADDITIVE blending: additive
 * blending is order-independent, so a merged, concave mesh cannot produce
 * sorting flicker. Depth writing is off so the systems inside stay visible.
 */
export function createGhostMaterial() {
  // Only the nearest layer of skin is drawn (see createVeilMaterial), so the wing seen through the
  // fuselage seen through the engine does not add up to a bright haze over the equipment.
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color('#7fb4ff') },
      uBase: { value: 0.04 },
      uRim: { value: 0.72 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <clipping_planes_pars_vertex>
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        #include <begin_vertex>
        #include <project_vertex>
        #include <clipping_planes_vertex>
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mvPosition.xyz);
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <clipping_planes_pars_fragment>
      uniform vec3 uColor;
      uniform float uBase;
      uniform float uRim;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        #include <clipping_planes_fragment>
        float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
        float a = uBase + uRim * pow(f, 2.2);
        gl_FragColor = vec4(uColor, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    // Additive light without depth writes looks the same in one pass. Without this, three.js
    // draws back then front faces of every skin part and rebuilds the program twice a frame.
    forceSinglePass: true,
    blending: THREE.AdditiveBlending,
    clipping: true,
  })
}

/**
 * Marks the nearest layer of the see-through skin in the depth buffer. It is drawn after the
 * equipment and before the skin, so it hides nothing but the skin behind it.
 */
export function createVeilMaterial() {
  // One pass leaves the same nearest depth as two, without a program rebuild per part per frame.
  return new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4 })
}

/**
 * Stands in for objects the model file gives no material. three.js would
 * otherwise draw them one-sided and fully metallic, which looks see-through
 * and near black; modelling tools show them as plain, two-sided light grey.
 */
export const unpaintedMaterial = new THREE.MeshStandardMaterial({ name: 'unpainted', color: '#e4e7ec', roughness: 0.55, metalness: 0.1, side: THREE.DoubleSide })

const TEXTURE_SLOTS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap'] as const
/**
 * Anisotropic filtering for a model's textures (the glTF loader leaves it at 1): liveries,
 * panel lines and markings stay sharp on surfaces seen at a glancing angle, such as a
 * fuselage side running away from the camera. Runs once per texture.
 */
export function sharpenTextures(root: THREE.Object3D, anisotropy: number) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      const rec = m as unknown as Record<string, THREE.Texture | null | undefined>
      for (const slot of TEXTURE_SLOTS) {
        const t = rec[slot]
        if (t && t.anisotropy < anisotropy) {
          t.anisotropy = anisotropy
          t.needsUpdate = true
        }
      }
    }
  })
}

/** True for the material three.js's glTF loader gives a mesh that has none. */
export function isLoaderDefault(m: THREE.Material) {
  const s = m as THREE.MeshStandardMaterial
  return !m.name && s.isMeshStandardMaterial && s.metalness === 1 && s.roughness === 1 && !s.map
}

/** Flat colour per part id, for checking how a model was split (?debug=parts). */
export function debugMaterial(partId: string, debugCache: Map<string, THREE.Material>) {
  let m = debugCache.get(partId)
  if (!m) {
    // Golden-angle hues in order of first use, alternating light and dark, so that parts listed
    // next to each other (flaps and spoilers, the two engines) never come out the same colour.
    const i = debugCache.size
    const color = new THREE.Color().setHSL(((i * 137.508) % 360) / 360, i % 3 === 2 ? 0.45 : 0.72, i % 2 ? 0.42 : 0.6)
    debugCache.set(partId, (m = new THREE.MeshLambertMaterial({ color })))
  }
  return m
}

/** The cabin wall, seen from inside: a plain lining on the model's own skin. */
export function createLiningMaterial() {
  return new THREE.MeshStandardMaterial({ name: 'lining', color: '#d3d1c9', emissive: '#e8e4da', emissiveIntensity: 0.36, roughness: 0.92, side: THREE.DoubleSide })
}

/**
 * Daylight in the windows, seen from inside. The colour follows the view direction, so every
 * window shows the same sky. Window panes sit on the outside of the skin in most models: each
 * pane is drawn a few centimetres nearer, so the lining behind it does not cover it.
 */
export function createDaylightMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      #include <common>
      #include <clipping_planes_pars_vertex>
      varying vec3 vDir;
      void main() {
        #include <begin_vertex>
        #include <project_vertex>
        #include <clipping_planes_vertex>
        vDir = (modelMatrix * vec4(position, 1.0)).xyz - cameraPosition;
        vec4 nearer = projectionMatrix * vec4(mvPosition.xyz * (1.0 - 0.16 / max(0.4, length(mvPosition.xyz))), 1.0);
        gl_Position.z = nearer.z / nearer.w * gl_Position.w;
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <clipping_planes_pars_fragment>
      varying vec3 vDir;
      void main() {
        #include <clipping_planes_fragment>
        float y = normalize(vDir).y;
        vec3 sky = mix(vec3(0.93, 0.96, 0.99), vec3(0.36, 0.60, 0.88), smoothstep(-0.02, 0.5, y));
        vec3 ground = mix(vec3(0.93, 0.96, 0.99), vec3(0.62, 0.68, 0.74), smoothstep(0.0, -0.25, y));
        gl_FragColor = vec4(y > 0.0 ? sky : ground, 1.0);
      }
    `,
    side: THREE.DoubleSide,
    clipping: true,
  })
}

// ---------- Finishes ----------

/** Panes: the mirror-like tinted glass the models share, and two sources that paint their windows plain black. */
function isPane(m: THREE.MeshStandardMaterial) {
  return (m.metalness >= 0.8 && m.roughness <= 0.1) || /^(Material\.005|Material\.002|Window|Glass)$/.test(m.name)
}
/** Thin strips that draw door outlines, panel gaps and skin joints. */
const JOINT = /joint|seam|red-line/i
/** Trim that lies on the outside of the skin. Seen from a seat it would show as loose lines on the wall. */
const OUTSIDE_TRIM = /joint|seam|seal|frame|retainer|wiper|static-plate|fasteners|fitting|g500-nose-fairing/i

const refined = new WeakSet<THREE.Material>()

/**
 * Gives every finish in a model a believable response to light: glossy paint, satin grey
 * wings, dark glass that mirrors the surroundings, bright bare metal and dull rubber. The
 * models name their finishes differently, so this goes by name first and by values second.
 * Colours keep their hue. Runs once per material; the glTF cache shares them between views.
 */
export function refineMaterials(root: THREE.Object3D) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) refine(m as THREE.MeshPhysicalMaterial)
  })
}

function refine(m: THREE.MeshPhysicalMaterial) {
  if (refined.has(m) || !m.isMeshStandardMaterial) return
  refined.add(m)
  const { r, g, b } = m.color
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b
  const spread = Math.max(r, g, b) - Math.min(r, g, b)
  const lit = m.emissive.r + m.emissive.g + m.emissive.b > 0.02
  m.userData.trim = OUTSIDE_TRIM.test(m.name)
  m.shadowSide = THREE.DoubleSide
  if (m.name === 'glas') {
    // FlightGear's AW139 uses this translucent material for the windshield.
    m.userData.pane = true
    return
  }
  if (lit && !m.transparent && !m.map && /^light-|lens/i.test(m.name)) {
    // A lamp that is off: coloured glass over a reflector. A trace of its own glow keeps the
    // documented colour readable in the shade.
    m.emissiveIntensity = 0.3
    m.roughness = 0.09
    m.metalness = light > 0.4 ? 0.5 : 0.12
    if (light > 0.4) m.color.multiplyScalar(0.82)
    return
  }
  if (lit || m.transparent || m.map) return
  if (isPane(m) && m.roughness < 1.01 && light < 0.25 || m.name === 'Glass') {
    // Several coated layers over a dark interior: a clear mirror image, about a tenth of the light.
    m.userData.pane = true
    m.color.setRGB(0.055, 0.063, 0.075)
    m.metalness = 1
    m.roughness = 0.045
  } else if (JOINT.test(m.name)) {
    // A gap is a few millimetres wide: far away it covers only part of a pixel. Drawing just that
    // part keeps it a fine line instead of a row of dashes.
    m.alphaToCoverage = true
    m.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>
        gl_FragColor.a = clamp(16.0 / max(1.0, length(vViewPosition)), 0.3, 1.0);`)
    }
    m.customProgramCacheKey = () => 'joint'
  } else if (/tyre|tire/i.test(m.name)) {
    m.color.setRGB(0.0198, 0.0202, 0.0208)
    m.roughness = 0.92
    m.envMapIntensity = 0.28
  } else if (/nozzle|exhaust|plug/i.test(m.name)) {
    // Heat-stained metal scatters light more than polished metal does.
    m.roughness = Math.max(m.roughness, 0.5)
    m.envMapIntensity = 0.75
  } else if (/lip$|bareMetal|chrome/i.test(m.name) && m.metalness > 0.8) {
    // Polished aluminium and chrome reflect most of the light that reaches them.
    m.color.multiplyScalar(Math.max(1, 0.74 / Math.max(light, 0.01)))
    m.roughness = Math.min(m.roughness, /chrome/i.test(m.name) ? 0.1 : 0.2)
  } else if (m.metalness < 0.2 && light > 0.5 && spread < 0.12 && m.roughness < 0.65) {
    gloss(m, 0.8)
    // Fresh white paint sends back about four fifths of the light. Pure white has no room left for
    // shape. Light greys follow, so a door outline keeps its contrast with the skin.
    m.color.multiplyScalar(Math.max(r, g, b) > 0.78 ? 0.8 / Math.max(r, g, b) : 0.75)
  } else if (m.metalness < 0.3 && /wing|control|pylon|flap-fairing|finish-gear/i.test(m.name)) gloss(m, 0.35)
}

/** A clear coat over a satin base; phones fold the two into one layer, which costs half as much. */
function gloss(m: THREE.MeshPhysicalMaterial, strength: number) {
  if (!m.isMeshPhysicalMaterial || liteGraphics) {
    m.roughness = THREE.MathUtils.lerp(0.5, 0.2, strength)
    if (m.isMeshPhysicalMaterial) m.clearcoat = 0
    return
  }
  m.roughness = 0.5
  m.clearcoat = strength
  m.clearcoatRoughness = 0.1
}
