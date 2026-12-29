import * as THREE from "three";

export type SkyDef = {
  top: string;
  horizon: string;
  /** Crêtes lointaines puis proches, fondues vers l'horizon par la brume. */
  ridges: [string, string];
  moon: string;
  /** Lune : azimut (radians, 0 = fond de scène) et hauteur au-dessus de l'horizon. */
  moonAt: [number, number];
  clouds: string;
};

const vertex = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const fragment = /* glsl */ `
uniform vec3 uTop, uHorizon, uRidgeFar, uRidgeNear, uMoon, uClouds;
uniform vec3 uMoonDir;
varying vec3 vDir;

float hash(float x) { return fract(sin(x * 127.1) * 43758.5453); }
float noise(float x) { float i = floor(x), f = fract(x); return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f)); }
float fbm(float x) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(x); x *= 2.03; a *= 0.5; } return v; }
float hash2(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float noise2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1, 0)), u.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), u.x), u.y);
}

void main() {
  vec3 d = normalize(vDir);
  float e = d.y;
  float az = atan(d.x, -d.z);
  vec3 col = mix(uHorizon, uTop, smoothstep(0.0, 0.55, e));

  // Halo et disque de la lune, voilés par les nuages.
  float m = dot(d, uMoonDir);
  col += uMoon * (pow(max(m, 0.0), 220.0) * 0.5 + pow(max(m, 0.0), 24.0) * 0.12);
  float disc = smoothstep(0.9993, 0.9995, m);
  vec3 mt = normalize(cross(uMoonDir, vec3(0.0, 1.0, 0.0)));
  vec2 muv = vec2(dot(d, mt), dot(d, cross(mt, uMoonDir))) * 90.0;
  float craters = smoothstep(0.5, 0.8, noise2(muv) * 0.7 + noise2(muv * 2.3) * 0.3) * 0.2;
  col = mix(col, uMoon * (1.0 - craters), disc);

  // Bancs de nuages étirés à l'horizontale.
  vec2 cp = vec2(az * 3.0, e * 22.0);
  float c = smoothstep(0.55, 0.85, noise2(cp) * 0.65 + noise2(cp * 2.7) * 0.35) * smoothstep(0.02, 0.12, e) * (1.0 - smoothstep(0.3, 0.5, e));
  col = mix(col, uClouds, c * 0.55);

  // Deux lignes de montagnes : la plus lointaine pâlit dans la brume.
  float far = 0.035 + 0.075 * fbm(az * 2.2 + 3.0);
  float near = 0.01 + 0.05 * fbm(az * 4.1 + 11.0);
  if (e < far) col = mix(uRidgeFar, uHorizon, smoothstep(far, -0.02, e) * 0.5);
  if (e < near) col = mix(uRidgeNear, uHorizon, smoothstep(near, -0.03, e) * 0.35);
  if (e < 0.0) col = uHorizon;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

/** Ciel peint dans une sphère : dégradé, lune, nuages et montagnes, en un seul appel de rendu. */
export function createSky(def: SkyDef): THREE.Mesh {
  const [az, el] = def.moonAt;
  const material = new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: new THREE.Color(def.top) },
      uHorizon: { value: new THREE.Color(def.horizon) },
      uRidgeFar: { value: new THREE.Color(def.ridges[0]) },
      uRidgeNear: { value: new THREE.Color(def.ridges[1]) },
      uMoon: { value: new THREE.Color(def.moon) },
      uClouds: { value: new THREE.Color(def.clouds) },
      uMoonDir: { value: new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)) },
    },
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(60, 32, 16), material);
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;
  return mesh;
}
