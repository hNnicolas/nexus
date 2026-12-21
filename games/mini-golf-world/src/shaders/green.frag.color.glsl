// Bandes de tonte diagonales + variations basse fréquence, uniquement sur la face supérieure.
float stripe = smoothstep(0.42, 0.58, abs(fract((vGreenWorld.x + vGreenWorld.z) * 0.55) - 0.5) * 2.0);
float turfPatch = nexusNoise(vGreenWorld.xz * 0.35) * 0.6 + nexusNoise(vGreenWorld.xz * 2.4) * 0.4;
vec3 turf = mix(uGreenDark, uGreenLight, stripe * 0.55 + turfPatch * 0.45);
diffuseColor.rgb = turf;
