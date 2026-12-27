/** Posprocesado: bloom suave a un cuarto de resolución, exposición y curva ACES Filmic. */
import * as THREE from 'three';

const vertex = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

/** Zonas luminosas + desenfoque en una dirección. */
const blur = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uMap;
uniform vec2 uStep;
uniform float uThreshold;
vec3 tap(float o) {
  vec3 c = texture2D(uMap, vUv + uStep * o).rgb;
  float l = max(c.r, max(c.g, c.b));
  return c * smoothstep(uThreshold, uThreshold + 0.2, l);
}
void main() {
  vec3 c = tap(0.0) * 0.227 + (tap(1.385) + tap(-1.385)) * 0.316 + (tap(3.23) + tap(-3.23)) * 0.07;
  gl_FragColor = vec4(c, 1.0);
}
`;

const composite = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uScene, uBloom;
uniform float uExposure, uGlow, uDim, uFilm, uTime, uPhoto;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
void main() {
  vec3 c = texture2D(uScene, vUv).rgb;
  c += texture2D(uBloom, vUv).rgb * uGlow;
  vec3 linear = pow(c, vec3(2.2));
  // 0.78 compensa la curva para que los medios tonos conserven la paleta
  vec3 mapped = pow(aces(linear * uExposure * 0.78), vec3(1.0 / 2.2));
  // las fotografías ya vienen reveladas: sin curva ni exposición
  mapped = mix(mapped, clamp(c, 0.0, 1.0), uPhoto);
  mapped += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  if (uFilm > 0.5) {
    // etalonaje: sombras hacia el verde azulado, luces cálidas, contraste suave
    float l = dot(mapped, vec3(0.299, 0.587, 0.114));
    vec3 g = mix(vec3(l), mapped, 0.9);
    g *= mix(vec3(0.9, 1.01, 1.08), vec3(1.07, 1.0, 0.91), smoothstep(0.15, 0.75, l));
    g = mix(g, g * g * (3.0 - 2.0 * g), 0.28);
    // negros levantados, como en película
    g = g * 0.965 + vec3(0.014, 0.016, 0.022);
    // halo cálido alrededor de las luces
    g += texture2D(uBloom, vUv).rgb * vec3(0.5, 0.2, 0.08) * uGlow;
    g *= 1.0 - 0.38 * smoothstep(0.38, 0.98, length((vUv - 0.5) * vec2(1.15, 1.0)) * 1.25);
    // grano fino a 24 imágenes por segundo, casi nulo en las sombras
    float n = hash(floor(gl_FragCoord.xy / 1.5) + fract(floor(uTime * 24.0) * 0.137) * 91.0) - 0.5;
    g += n * 0.035 * smoothstep(0.02, 0.3, l) * (1.0 - l * 0.6);
    mapped = clamp(g, 0.0, 1.0);
  }
  gl_FragColor = vec4(mapped * uDim, 1.0);
}
`;

export function createPost(renderer: THREE.WebGLRenderer, bloom: boolean) {
  const target = () => new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, stencilBuffer: false });
  const scene = target(), a = target(), b = target();
  const camera = new THREE.Camera();
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  mesh.frustumCulled = false;
  const material = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
    new THREE.ShaderMaterial({ uniforms, vertexShader: vertex, fragmentShader, depthTest: false, depthWrite: false });
  const blurMat = material(blur, { uMap: { value: null }, uStep: { value: new THREE.Vector2() }, uThreshold: { value: 0 } });
  const finalMat = material(composite, {
    uScene: { value: scene.texture }, uBloom: { value: b.texture }, uExposure: { value: 1 }, uGlow: { value: 0 }, uDim: { value: 1 },
    uFilm: { value: 1 }, uTime: { value: 0 }, uPhoto: { value: 0 },
  });
  const pass = (mat: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) => {
    mesh.material = mat;
    renderer.setRenderTarget(to);
    renderer.render(mesh, camera);
  };
  return {
    setFilm(on: boolean): void {
      finalMat.uniforms.uFilm.value = on ? 1 : 0;
    },
    setSize(width: number, height: number): void {
      scene.setSize(width, height);
      a.setSize(Math.max(1, width >> 2), Math.max(1, height >> 2));
      b.setSize(a.width, a.height);
    },
    render(world: THREE.Scene, exposure: number, glow: number, dim: number, photo = false): void {
      finalMat.uniforms.uPhoto.value = photo ? 1 : 0;
      renderer.setRenderTarget(scene);
      renderer.render(world, camera);
      if (bloom) {
        blurMat.uniforms.uMap.value = scene.texture;
        blurMat.uniforms.uThreshold.value = 0.86;
        blurMat.uniforms.uStep.value.set(1.6 / a.width, 0);
        pass(blurMat, a);
        blurMat.uniforms.uMap.value = a.texture;
        blurMat.uniforms.uThreshold.value = 0;
        blurMat.uniforms.uStep.value.set(0, 1.6 / a.height);
        pass(blurMat, b);
      }
      finalMat.uniforms.uExposure.value = exposure;
      finalMat.uniforms.uGlow.value = bloom ? glow : 0;
      finalMat.uniforms.uDim.value = dim;
      finalMat.uniforms.uTime.value = (performance.now() / 1000) % 600;
      pass(finalMat, null);
    },
  };
}
