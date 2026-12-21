#include <fog_pars_fragment>

uniform float uTime;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uSky;
uniform vec3 uSunDir;
uniform vec2 uIslandCenter;
uniform float uShoreRadius;
uniform float uFoam;
varying vec3 vWorld;
varying vec3 vNormalW;

void main() {
  vec3 n = normalize(vNormalW + vec3(
    nexusNoise(vWorld.xz * 1.7 + uTime * 0.4) - 0.5,
    0.0,
    nexusNoise(vWorld.xz * 1.9 - uTime * 0.35) - 0.5
  ) * 0.25);
  vec3 v = normalize(cameraPosition - vWorld);
  float fresnel = pow(1.0 - max(dot(n, v), 0.0), 4.0);

  float shoreDist = length(vWorld.xz - uIslandCenter) - uShoreRadius;
  float lagoon = 1.0 - smoothstep(0.0, 14.0, shoreDist);
  vec3 base = mix(uDeep, uShallow, lagoon);
  vec3 col = mix(base, uSky, fresnel * 0.45);

  vec3 h = normalize(uSunDir + v);
  col += vec3(1.0, 0.95, 0.85) * pow(max(dot(n, h), 0.0), 220.0) * 1.6;

  // Écume : fine bande qui respire le long du rivage.
  float swash = sin(uTime * 1.1 + atan(vWorld.z - uIslandCenter.y, vWorld.x - uIslandCenter.x) * 7.0) * 0.25;
  float foamBand = 1.0 - smoothstep(0.0, 0.9, abs(shoreDist - swash));
  float foam = foamBand * smoothstep(0.3, 0.7, nexusNoise(vWorld.xz * 3.5 + uTime * 0.5));
  col = mix(col, vec3(0.95, 0.98, 1.0), foam * uFoam);

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
