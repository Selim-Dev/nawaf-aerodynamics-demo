/**
 * What the paint, metal and glass reflect. Each mood has its own surroundings, painted by one
 * small shader on a sphere and pre-filtered once by three.js, so nothing is downloaded:
 *  - studio: a dark showroom with long ceiling lights, which draw clean lines along the fuselage;
 *  - daylight: sky, soft clouds and a concrete apron;
 *  - xray: a plain, even studio for the equipment in the Systems view;
 *  - cabin: a bright ceiling and window bands, for the seated stations.
 */
import * as THREE from 'three'
import type { MoodName } from './moods'

const SURROUNDINGS: Record<MoodName, string> = {
  studio: /* glsl */ `
    vec3 surroundings(vec3 d) {
      vec3 wall = mix(vec3(0.075, 0.098, 0.14), vec3(0.018, 0.026, 0.045), smoothstep(0.0, 0.8, abs(d.y)));
      vec3 floorLight = mix(vec3(0.055, 0.074, 0.11), vec3(0.2, 0.215, 0.24), smoothstep(0.15, 0.95, -d.y));
      vec3 c = d.y > 0.0 ? wall : mix(wall, floorLight, smoothstep(0.0, 0.18, -d.y));
      if (d.y > 0.04) {
        vec2 p = d.xz / d.y;
        // Ceiling lights, running the length of the aircraft.
        c += vec3(1.0, 0.985, 0.95) * (10.0 * strip(p, vec2(0.0, 0.42), vec2(2.6, 0.06)) + 8.0 * strip(p, vec2(0.0, -0.95), vec2(2.6, 0.07)) + 8.0 * strip(p, vec2(0.0, 1.35), vec2(3.4, 0.1)) + 8.0 * strip(p, vec2(0.0, -2.2), vec2(3.4, 0.12)));
        // A wide, soft fill from the front.
        c += vec3(0.9, 0.94, 1.0) * 0.7 * strip(p, vec2(-2.4, 0.2), vec2(0.7, 2.4));
      }
      // A low, long light on each side draws one clean line along the fuselage, the nacelles and the gear legs.
      float flank = smoothstep(0.3, 0.75, abs(d.z));
      c += vec3(0.92, 0.96, 1.0) * flank * (2.2 * smoothstep(0.19, 0.205, d.y) * (1.0 - smoothstep(0.245, 0.26, d.y)) + 0.22 * (1.0 - smoothstep(0.0, 0.5, abs(d.y - 0.1))));
      return c;
    }`,
  daylight: /* glsl */ `
    vec3 surroundings(vec3 d) {
      vec3 sky = mix(vec3(0.72, 0.82, 0.94), vec3(0.115, 0.27, 0.60), pow(clamp(d.y, 0.0, 1.0), 0.55));
      if (d.y > 0.02) {
        // Soft, high clouds: only reflections show them.
        vec2 p = d.xz / (d.y + 0.22) * 1.3;
        float n = cloud(p) * smoothstep(0.03, 0.22, d.y);
        sky = mix(sky, vec3(1.05, 1.06, 1.08), n * 0.75);
      }
      float sun = max(dot(d, normalize(vec3(-12.0, 40.0, 14.0))), 0.0);
      sky += vec3(1.0, 0.93, 0.80) * (0.55 * pow(sun, 24.0) + 4.0 * pow(sun, 500.0));
      vec3 apron = mix(vec3(0.55, 0.60, 0.66), vec3(0.235, 0.25, 0.275), smoothstep(0.0, 0.32, -d.y));
      return d.y > 0.0 ? sky : apron;
    }`,
  xray: /* glsl */ `
    vec3 surroundings(vec3 d) {
      vec3 c = mix(vec3(0.16, 0.19, 0.24), vec3(0.34, 0.38, 0.44), smoothstep(-0.3, 0.9, d.y));
      if (d.y > 0.04) {
        vec2 p = d.xz / d.y;
        c += vec3(4.2) * strip(p, vec2(0.0, 0.8), vec2(1.6, 0.3)) + vec3(2.6) * strip(p, vec2(0.0, -0.8), vec2(1.6, 0.3));
      }
      c += vec3(0.75, 0.85, 1.0) * 0.8 * smoothstep(0.6, 0.95, abs(d.z)) * smoothstep(-0.05, 0.05, d.y) * (1.0 - smoothstep(0.3, 0.45, d.y));
      return c;
    }`,
  night: /* glsl */ `
    vec3 surroundings(vec3 d) {
      // A dark sky over a dark apron, a faint band of distant lights along the horizon and a few
      // soft, high floodlights, so glossy paint still shows its shape at night.
      vec3 c = mix(vec3(0.018, 0.026, 0.045), vec3(0.006, 0.009, 0.018), smoothstep(0.0, 0.7, d.y));
      c = d.y < 0.0 ? mix(vec3(0.03, 0.035, 0.045), vec3(0.012, 0.014, 0.018), smoothstep(0.0, 0.4, -d.y)) : c;
      float band = 1.0 - smoothstep(0.0, 0.05, abs(d.y - 0.012));
      float dots = smoothstep(0.55, 0.95, noise(vec2(atan(d.z, d.x) * 40.0, 0.5)));
      c += vec3(1.0, 0.78, 0.5) * band * (0.08 + 0.5 * dots);
      if (d.y > 0.04) {
        vec2 p = d.xz / d.y;
        c += vec3(0.85, 0.9, 1.0) * (1.4 * strip(p, vec2(0.0, 0.42), vec2(2.6, 0.05)) + 1.1 * strip(p, vec2(0.0, -0.95), vec2(2.6, 0.06)));
      }
      return c;
    }`,
  cabin: /* glsl */ `
    vec3 surroundings(vec3 d) {
      vec3 c = mix(vec3(0.46, 0.45, 0.43), vec3(0.95, 0.94, 0.91), smoothstep(0.15, 0.75, d.y));
      c = mix(c, vec3(0.5, 0.49, 0.47), smoothstep(0.02, -0.5, d.y));
      // Daylight from the windows, left and right, and from ahead in the flight deck.
      float band = smoothstep(-0.12, 0.0, d.y) * (1.0 - smoothstep(0.16, 0.34, d.y));
      c += vec3(0.86, 0.94, 1.0) * band * (1.1 * smoothstep(0.45, 0.9, abs(d.z)) + 0.9 * smoothstep(0.5, 0.95, -d.x));
      return c;
    }`,
}

/** Pre-filtered surroundings for one mood. Call dispose() when done. */
export function bakeEnvironment(gl: THREE.WebGLRenderer, mood: MoodName) {
  // three r186 shares one lighting table between renderers, and its dispose listeners would keep
  // every retired WebGL context alive. A speck of ordinary material gives access to it.
  let lightingTable: THREE.IUniform<THREE.Texture | null> | undefined
  const speck = new THREE.Mesh(new THREE.SphereGeometry(0.001, 4, 2), new THREE.MeshStandardMaterial())
  speck.position.set(0, -9, 0)
  speck.material.onBeforeCompile = (shader) => { lightingTable = shader.uniforms.dfgLUT }
  const pmrem = new THREE.PMREMGenerator(gl)
  const geometry = new THREE.SphereGeometry(10, 48, 32)
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      float strip(vec2 p, vec2 at, vec2 half_) {
        vec2 q = abs(p - at) - half_;
        return (1.0 - smoothstep(-0.06, 0.06, q.x)) * (1.0 - smoothstep(-0.03, 0.03, q.y));
      }
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      float cloud(vec2 p) {
        float n = 0.5 * noise(p) + 0.28 * noise(p * 2.1 + 7.3) + 0.14 * noise(p * 4.3 + 3.1) + 0.08 * noise(p * 8.7);
        return smoothstep(0.46, 0.78, n);
      }
      ${SURROUNDINGS[mood]}
      void main() { gl_FragColor = vec4(surroundings(normalize(vDir)), 1.0); }
    `,
  })
  const scene = new THREE.Scene()
  scene.add(new THREE.Mesh(geometry, material), speck)
  const target = pmrem.fromScene(scene, 0, 0.1, 100, { size: 256 })
  geometry.dispose()
  material.dispose()
  speck.geometry.dispose()
  speck.material.dispose()
  pmrem.dispose()
  return {
    texture: target.texture,
    dispose() {
      target.dispose()
      lightingTable?.value?.dispose()
    },
  }
}

/**
 * From light to screen: colours stay as they are up to about three quarters of full brightness, and
 * highlights ease off above that (the Khronos "neutral" curve). Its first step, which takes a little
 * of every colour away, is left out: it turns black rubber and dark blades blue under a blue sky.
 */
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 CustomToneMapping( vec3 color ) { return color; }',
  /* glsl */ `vec3 CustomToneMapping( vec3 color ) {
    color *= toneMappingExposure;
    const float start = 0.74;
    float peak = max( color.r, max( color.g, color.b ) );
    if ( peak < start ) return color;
    float room = 1.0 - start;
    float eased = 1.0 - room * room / ( peak + room - start );
    color *= eased / peak;
    return mix( color, vec3( eased ), 1.0 - 1.0 / ( 0.15 * ( peak - eased ) + 1.0 ) );
  }`,
)
export const sceneToneMapping = THREE.CustomToneMapping
