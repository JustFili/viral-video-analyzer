// Línea de plumón alrededor de todo lo que hay en el mundo: siluetas y aristas. La usa el estilo Caricatura.
// 1) el mundo se dibuja una vez más guardando hacia dónde mira cada superficie y a qué distancia está;
// 2) se marca cada píxel donde algo termina o se dobla; 3) esa marca se engorda con punta redonda; 4) se entinta encima.
import * as THREE from "three";
import { Pass } from "postprocessing";

export const TINTA = "#1b1420";
/** capa de lo que nunca lleva línea: cielo, nubes, humo, brillos y los personajes, que ya traen la suya */
export const SIN_LINEA = 3;
/** manda a esa capa lo transparente, lo que no se pierde en la niebla (cielo) y los dibujos recortados; `userData.linea` lo evita */
export const apartar = (raiz: THREE.Object3D) => raiz.traverse((o) => {
  const m = (o as THREE.Mesh).material; if (!m || o.userData.linea) return;
  if ([m].flat().some((x) => x.transparent || !x.depthWrite || x.alphaTest > 0 || !(x as THREE.MeshBasicMaterial).fog)) o.layers.set(SIN_LINEA);
});

const LLENO = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
const FORMA_V = /* glsl */ `
varying vec3 vN; varying float vZ;
void main() {
  vec4 p = vec4(position, 1.0); vec3 n = normal;
  #ifdef USE_INSTANCING
    p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
  #endif
  vec4 v = modelViewMatrix * p; vZ = -v.z; vN = normalMatrix * n; gl_Position = projectionMatrix * v;
}`;
const FORMA_F = "varying vec3 vN; varying float vZ; void main() { vec3 n = normalize(vN); gl_FragColor = vec4(gl_FrontFacing ? n : -n, vZ); }";
// marca: fuerza, medio grosor en píxeles y distancia. La línea vive en el objeto de adelante.
const BORDE = /* glsl */ `
uniform sampler2D forma; uniform vec2 px; uniform vec4 lente; uniform float escala; varying vec2 vUv;
vec3 lugar(vec2 uv, float z) { return vec3((uv * 2.0 - 1.0 + lente.zw) * lente.xy * z, -z); }
void main() {
  vec4 c = texture2D(forma, vUv); if (c.a <= 0.0) { gl_FragColor = vec4(0.0); return; }
  vec3 p = lugar(vUv, c.a); float silueta = 0.0, arista = 0.0, salto = 0.007 + c.a * 0.0024;
  for (int i = 0; i < 4; i++) {
    vec2 o = i == 0 ? vec2(px.x, 0.0) : i == 1 ? vec2(-px.x, 0.0) : i == 2 ? vec2(0.0, px.y) : vec2(0.0, -px.y); vec4 q = texture2D(forma, vUv + o);
    if (q.a <= 0.0) { silueta = 1.0; continue; }
    float d = dot(c.xyz, lugar(vUv + o, q.a) - p); // qué tan lejos queda el vecino de mi superficie
    if (q.a > c.a) silueta = max(silueta, 0.55 * smoothstep(salto, salto * 1.6, -d) + 0.45 * smoothstep(salto * 4.0, salto * 9.0, -d));
    if (abs(d) < salto * 1.8) arista = max(arista, smoothstep(0.2, 0.42, 1.0 - dot(c.xyz, q.xyz)));
  }
  float lejos = clamp(log(max(c.a, 3.0) / 3.0) / log(14.0), 0.0, 1.0), grueso = mix(3.1, 1.05, lejos) * escala;
  float f = max(silueta, arista); gl_FragColor = f < 0.05 ? vec4(0.0) : vec4(1.0, grueso * f * (arista > silueta ? 0.72 : 1.0), c.a, 1.0);
}`;
/** caída de la punta: con esta curva, la distancia a la marca se recupera exacta al final */
const PUNTA = 3.2;
const ENGORDA = /* glsl */ `
uniform sampler2D marca; uniform vec2 paso; varying vec2 vUv;
void main() {
  vec4 m = vec4(0.0); for (int i = -5; i <= 5; i++) { float k = float(i); vec4 q = texture2D(marca, vUv + paso * k); q.r *= exp(-k * k / ${(PUNTA * PUNTA).toFixed(3)}); if (q.r > m.r) m = q; } gl_FragColor = m;
}`;
const ENTINTA = /* glsl */ `
#include <packing>
uniform sampler2D marca; uniform sampler2D fondo; uniform vec3 color; uniform vec2 planos; uniform vec2 niebla; uniform float tiempo; varying vec2 vUv;
float az(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float ruido(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(az(i), az(i + vec2(1.0, 0.0)), f.x), mix(az(i + vec2(0.0, 1.0)), az(i + vec2(1.0, 1.0)), f.x), f.y); }
void main() {
  vec4 m = texture2D(marca, vUv); if (m.r < 0.004) discard;
  float z = -perspectiveDepthToViewZ(texture2D(fondo, vUv).x, planos.x, planos.y); if (z < m.b * 0.982 - 0.03) discard; // hay algo adelante
  float r = ${PUNTA.toFixed(1)} * sqrt(-log(min(m.r, 0.9999))), pulso = 0.86 + 0.3 * ruido(vUv * vec2(27.0, 48.0) + floor(tiempo * 8.0) * 7.3); // la mano no traza dos veces igual
  float a = clamp(m.g * pulso + 0.5 - r, 0.0, 1.0) * (1.0 - 0.65 * smoothstep(niebla.x, niebla.y, m.b)); if (a <= 0.0) discard;
  gl_FragColor = vec4(color, 1.0 - pow(1.0 - a, 2.2));
}`;

export class Contorno extends Pass {
  /** solo cambia el pulso de la línea */
  tiempo = 0;
  private forma = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  private a = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false }); private b = this.a.clone();
  private mForma = new THREE.ShaderMaterial({ vertexShader: FORMA_V, fragmentShader: FORMA_F, side: THREE.DoubleSide });
  private mBorde: THREE.ShaderMaterial; private mEngorda: THREE.ShaderMaterial; private mEntinta: THREE.ShaderMaterial;
  private hoja: THREE.Mesh; private esc = new THREE.Scene(); private ojo = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private limpio = new THREE.Color(); private px = new THREE.Vector2(1, 1);
  constructor(private mundo: THREE.Scene, private cam: THREE.PerspectiveCamera) {
    super("Contorno"); this.needsSwap = false; this.needsDepthTexture = true;
    const m = (fragmentShader: string, u: Record<string, unknown>, transparent = false) => new THREE.ShaderMaterial({ vertexShader: LLENO, fragmentShader, uniforms: Object.fromEntries(Object.entries(u).map(([k, value]) => [k, { value }])), depthTest: false, depthWrite: false, transparent, blending: transparent ? THREE.NormalBlending : THREE.NoBlending });
    this.mBorde = m(BORDE, { forma: this.forma.texture, px: this.px, lente: new THREE.Vector4(), escala: 1 }); this.mEngorda = m(ENGORDA, { marca: null, paso: new THREE.Vector2() });
    this.mEntinta = m(ENTINTA, { marca: this.a.texture, fondo: null, color: new THREE.Color(TINTA), planos: new THREE.Vector2(), niebla: new THREE.Vector2(1e4, 1e5), tiempo: 0 }, true);
    this.hoja = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mBorde); this.hoja.frustumCulled = false; this.esc.add(this.hoja);
  }
  override setDepthTexture(t: THREE.Texture) { this.mEntinta.uniforms.fondo.value = t; }
  override setSize(w: number, h: number) { for (const r of [this.forma, this.a, this.b]) r.setSize(w, h); this.px.set(1 / w, 1 / h); this.mBorde.uniforms.escala.value = h / 1920; }
  private pasa(gl: THREE.WebGLRenderer, m: THREE.ShaderMaterial, a: THREE.WebGLRenderTarget) { this.hoja.material = m; gl.setRenderTarget(a); gl.render(this.esc, this.ojo); }
  override render(gl: THREE.WebGLRenderer, entrada: THREE.WebGLRenderTarget) {
    const { mundo, cam } = this, auto = gl.autoClear, sombras = gl.shadowMap.autoUpdate, capas = cam.layers.mask, fondo = mundo.background, alfa = gl.getClearAlpha(); gl.getClearColor(this.limpio);
    gl.autoClear = false; gl.shadowMap.autoUpdate = false; cam.layers.disable(SIN_LINEA); mundo.overrideMaterial = this.mForma; mundo.background = null;
    gl.setRenderTarget(this.forma); gl.setClearColor(0x000000, 0); gl.clear(); gl.render(mundo, cam);
    mundo.overrideMaterial = null; mundo.background = fondo; cam.layers.mask = capas; gl.shadowMap.autoUpdate = sombras; gl.setClearColor(this.limpio, alfa);
    const e = cam.projectionMatrix.elements, n = mundo.fog as THREE.Fog | null, u = this.mEntinta.uniforms;
    (this.mBorde.uniforms.lente.value as THREE.Vector4).set(1 / e[0], 1 / e[5], e[8], e[9]); this.pasa(gl, this.mBorde, this.a);
    this.mEngorda.uniforms.marca.value = this.a.texture; (this.mEngorda.uniforms.paso.value as THREE.Vector2).set(this.px.x, 0); this.pasa(gl, this.mEngorda, this.b);
    this.mEngorda.uniforms.marca.value = this.b.texture; (this.mEngorda.uniforms.paso.value as THREE.Vector2).set(0, this.px.y); this.pasa(gl, this.mEngorda, this.a);
    u.planos.value.set(cam.near, cam.far); u.tiempo.value = this.tiempo; if (n) u.niebla.value.set(n.near, n.far * 1.15); this.pasa(gl, this.mEntinta, entrada); gl.autoClear = auto;
  }
  override dispose() { for (const x of [this.forma, this.a, this.b, this.mForma, this.mBorde, this.mEngorda, this.mEntinta, this.hoja.geometry]) x.dispose(); }
}
