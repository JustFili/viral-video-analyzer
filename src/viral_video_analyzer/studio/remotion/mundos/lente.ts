// Acabado de cine: enfoque, barridos con desenfoque, golpes de color, brillo y tono. Todo se controla por cuadro.
import * as THREE from "three";
import { Contorno, SIN_LINEA } from "./contorno";
import { BlendFunction, BloomEffect, DepthOfFieldEffect, Effect, EffectAttribute, EffectComposer, EffectPass, RenderPass, ToneMappingEffect, ToneMappingMode } from "postprocessing";

export type Lente = {
  /** desenfoque de movimiento [x, y] y de acercamiento, en fracción de pantalla */
  barrido: [number, number]; radial: number;
  aberr: number; gris: number; glitch: number; luz: number;
  /** distancia a lo nítido y cuánto se desenfoca lo demás (0 a 1) */
  foco: number; blando: number; vineta: number; tiempo: number;
  /** línea de tinta alrededor del mundo */
  tinta: boolean;
};
export const LENTE0 = (): Lente => ({ barrido: [0, 0], radial: 0, aberr: 0, gris: 0, glitch: 0, luz: 1, foco: 5, blando: 0, vineta: 0.34, tiempo: 0, tinta: false });

const GOLPE = /* glsl */ `
uniform vec2 barrido; uniform float radial; uniform float aberr; uniform float glitch; uniform float tiempo;
float az(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec2 c = uv - 0.5, p = uv, dir = barrido + c * radial; float d = dot(dir, dir), sep = aberr;
  if (glitch > 0.001) { float b = floor(uv.y * 26.0), k = floor(tiempo * 18.0); if (az(vec2(b, k)) > 1.0 - glitch * 0.55) p.x += (az(vec2(k, b)) - 0.5) * 0.34 * glitch; sep += glitch * 0.022; }
  if (d < 1e-7 && sep < 1e-5 && glitch < 0.001) { outputColor = inputColor; return; }
  vec2 a = c * sep + vec2(glitch * 0.012, 0.0); vec3 s = vec3(0.0); float n = d < 1e-7 ? 1.0 : 18.0, j = az(uv + fract(tiempo));
  for (float i = 0.0; i < 18.0; i += 1.0) { if (i >= n) break; vec2 q = clamp(p + dir * (n > 1.0 ? (i + j) / n - 0.5 : 0.0), 0.001, 0.999); s += vec3(texture2D(inputBuffer, clamp(q + a, 0.001, 0.999)).r, texture2D(inputBuffer, q).g, texture2D(inputBuffer, clamp(q - a, 0.001, 0.999)).b); }
  outputColor = vec4(s / n, inputColor.a);
}`;
class Golpe extends Effect {
  constructor() { super("Golpe", GOLPE, { attributes: EffectAttribute.CONVOLUTION, uniforms: new Map<string, THREE.Uniform>([["barrido", new THREE.Uniform(new THREE.Vector2())], ...["radial", "aberr", "glitch", "tiempo"].map((k) => [k, new THREE.Uniform(0)] as [string, THREE.Uniform])]) }); }
}
// después del tono: contraste suave, color más vivo, viñeta y grano fino
const REVELADO = /* glsl */ `
uniform float gris; uniform float vineta; uniform float grano; uniform float vida;
float azr(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 c = inputColor.rgb; float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(vec3(l), c, vida); c = mix(c, c * c * (3.0 - 2.0 * c), 0.16);
  c = mix(c, vec3(l) * vec3(1.03, 1.0, 0.95), gris); vec2 q = (uv - 0.5) * vec2(1.0, 0.82); c *= 1.0 - smoothstep(0.2, 0.78, length(q)) * vineta * 1.5;
  c += (azr(uv * 1000.0 + grano) - 0.5) * 0.005; outputColor = vec4(c, inputColor.a);
}`;
class Revelado extends Effect {
  constructor() { super("Revelado", REVELADO, { uniforms: new Map([["gris", new THREE.Uniform(0)], ["vineta", new THREE.Uniform(0.34)], ["grano", new THREE.Uniform(0)], ["vida", new THREE.Uniform(1.02)]]) }); }
}

export const crearLente = (gl: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera, conFoco = true) => {
  const c = new EffectComposer(gl, { multisampling: 4, frameBufferType: THREE.HalfFloatType }); c.addPass(new RenderPass(scene, cam));
  const linea = new Contorno(scene, cam); linea.enabled = false; c.addPass(linea); cam.layers.enable(SIN_LINEA);
  const dof = conFoco ? new DepthOfFieldEffect(cam, { worldFocusDistance: 5, worldFocusRange: 5, bokehScale: 3, resolutionScale: 0.5 }) : null, pasoDof = dof && new EffectPass(cam, dof); if (pasoDof) c.addPass(pasoDof);
  const golpe = new Golpe(), pasoGolpe = new EffectPass(cam, golpe); c.addPass(pasoGolpe);
  const bloom = new BloomEffect({ blendFunction: BlendFunction.ADD, intensity: 0.62, luminanceThreshold: 1.0, luminanceSmoothing: 0.25, mipmapBlur: true, levels: 7 }), rev = new Revelado();
  c.addPass(new EffectPass(cam, bloom, new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL }), rev));
  const u = (e: Effect, k: string) => e.uniforms.get(k)!;
  return {
    tam: (w: number, h: number) => c.setSize(w, h),
    dibujar: (l: Lente) => {
      linea.enabled = l.tinta; linea.tiempo = l.tiempo;
      if (dof && pasoDof) { pasoDof.enabled = l.blando > 0.04; dof.cocMaterial.worldFocusDistance = l.foco; dof.cocMaterial.worldFocusRange = 3.2 + l.foco * 0.9; dof.bokehScale = l.blando * 4.4; }
      (u(golpe, "barrido").value as THREE.Vector2).set(...l.barrido); u(golpe, "radial").value = l.radial; u(golpe, "aberr").value = l.aberr; u(golpe, "glitch").value = l.glitch; u(golpe, "tiempo").value = l.tiempo;
      pasoGolpe.enabled = l.barrido[0] !== 0 || l.barrido[1] !== 0 || l.radial !== 0 || l.aberr > 0.0002 || l.glitch > 0.001;
      u(rev, "gris").value = l.gris; u(rev, "vineta").value = l.vineta; u(rev, "grano").value = (l.tiempo * 7.13) % 10; gl.toneMappingExposure = l.luz; c.render();
    },
    soltar: () => c.dispose(),
  };
};
