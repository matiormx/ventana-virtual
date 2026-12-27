/**
 * Cámara virtual: paneo y avance muy lentos. Cada capa se mueve según su cercanía (parallax).
 * uCam = (paneo x, paneo y, avance). Capa: near 0 = horizonte, 1 = primer plano.
 */
export const cameraGlsl = /* glsl */ `
uniform vec3 uCam;
const vec2 CAM_PIVOT = vec2(0.5, 0.46);
vec2 toLayer(vec2 screen, float near) {
  return (screen - CAM_PIVOT) / (1.0 + uCam.z * (0.4 + near)) + CAM_PIVOT + uCam.xy * (0.2 + near);
}
vec2 toScreen(vec2 layer, float near) {
  return (layer - CAM_PIVOT - uCam.xy * (0.2 + near)) * (1.0 + uCam.z * (0.4 + near)) + CAM_PIVOT;
}
`;
