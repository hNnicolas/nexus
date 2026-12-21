#include <fog_pars_vertex>

uniform float uTime;
varying vec3 vWorld;
varying vec3 vNormalW;

vec3 gerstner(vec2 dir, float steep, float len, vec2 p, inout vec3 tangent, inout vec3 binormal) {
  float k = 6.28318 / len;
  float c = sqrt(9.8 / k);
  vec2 d = normalize(dir);
  float f = k * (dot(d, p) - c * uTime);
  float a = steep / k;
  tangent += vec3(-d.x * d.x * steep * sin(f), d.x * steep * cos(f), -d.x * d.y * steep * sin(f));
  binormal += vec3(-d.x * d.y * steep * sin(f), d.y * steep * cos(f), -d.y * d.y * steep * sin(f));
  return vec3(d.x * a * cos(f), a * sin(f), d.y * a * cos(f));
}

void main() {
  vec3 p = (modelMatrix * vec4(position, 1.0)).xyz;
  vec3 tangent = vec3(1.0, 0.0, 0.0);
  vec3 binormal = vec3(0.0, 0.0, 1.0);
  vec3 offset = gerstner(vec2(1.0, 0.6), 0.12, 9.0, p.xz, tangent, binormal);
  offset += gerstner(vec2(-0.4, 1.0), 0.08, 5.5, p.xz, tangent, binormal);
  offset += gerstner(vec2(0.7, -0.9), 0.05, 3.1, p.xz, tangent, binormal);
  p += offset;
  vWorld = p;
  vNormalW = normalize(cross(binormal, tangent));
  vec4 mvPosition = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
