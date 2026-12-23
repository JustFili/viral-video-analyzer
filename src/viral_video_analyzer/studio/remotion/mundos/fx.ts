// Efectos de una toma: confeti, explosión, lluvia... Todo sale de una fórmula del tiempo, sin memoria entre cuadros.
import * as THREE from "three";
import { acabado, azar, clamp, frena, suave } from "./tipos";
import { apartar } from "./contorno";
import { planoEstampa, texEstampa } from "./tinta";
import { solido } from "./kit";
import { SPRITES } from "./sprites";
import { lienzo, pixelar } from "./voxel";

/** `cp`, `der`, `arr`, `fre`: cámara; `prof`, `mw`, `mh`: distancia al héroe y medio encuadre a esa distancia */
export type Vista = { cp: THREE.Vector3; der: THREE.Vector3; arr: THREE.Vector3; fre: THREE.Vector3; prof: number; mw: number; mh: number; /** centro de la pantalla respecto al eje de la cámara */ cy: number; pos: THREE.Vector3; giro: THREE.Quaternion };
const COLORES = ["#ffd23f", "#ff5e57", "#7cff6b", "#5ef2ff", "#ff8ad4", "#9d7bff"];
const cache = new Map<string, THREE.Texture>();
export const texSprite = (n: string) => {
  if (acabado.tinta) return texEstampa(n); const hit = cache.get(n); if (hit) return hit; const s = SPRITES[n], [c, g] = lienzo(s.r[0].length, s.r.length);
  s.r.forEach((f, y) => [...f].forEach((q, x) => { if (q !== ".") { g.fillStyle = s.p[q]; g.fillRect(x, y, 1, 1); } })); const t = pixelar(c); cache.set(n, t); return t;
};
/** plano a la medida del dibujo: su lado mayor mide `lado` */
export const planoSprite = (n: string, lado = 1) => { if (acabado.tinta) return planoEstampa(lado); const s = SPRITES[n], w = s.r[0].length, h = s.r.length, k = lado / Math.max(w, h); return new THREE.PlaneGeometry(w * k, h * k); };
const recorte = (n: string, mas: THREE.MeshBasicMaterialParameters = {}) => new THREE.MeshBasicMaterial({ map: texSprite(n), side: THREE.DoubleSide, ...(acabado.tinta ? { transparent: true, alphaTest: 0.05 } : { alphaTest: 0.5 }), ...mas });
/** resplandor con rayos que gira detrás de los objetos */
export const texAura = () => {
  const hit = cache.get("aura"); if (hit) return hit; const [c, g] = lienzo(256, 256); g.translate(128, 128);
  for (let i = 0; i < 14; i++) { g.save(); g.rotate((i / 14) * Math.PI * 2); const d = g.createLinearGradient(0, 0, 0, -124); d.addColorStop(0, "rgba(255,255,255,.75)"); d.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = d; g.beginPath(); g.moveTo(0, 0); g.lineTo(-13, -124); g.lineTo(13, -124); g.fill(); g.restore(); }
  const d = g.createRadialGradient(0, 0, 0, 0, 0, 100); d.addColorStop(0, "rgba(255,255,255,.95)"); d.addColorStop(0.45, "rgba(255,255,255,.35)"); d.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = d; g.fillRect(-128, -128, 256, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; cache.set("aura", t); return t;
};

export class Efectos {
  g = new THREE.Group(); private mallas = new Map<string, THREE.InstancedMesh>(); private usados = new Set<string>(); private o = new THREE.Object3D();
  constructor(private craft: boolean) {}
  empezar() { this.usados.clear(); }
  terminar() { for (const [k, m] of this.mallas) m.visible = this.usados.has(k); }
  private malla(k: string, n: number, crea: () => [THREE.BufferGeometry, THREE.Material], color?: (i: number) => string) {
    let m = this.mallas.get(k);
    if (!m) { const [g, mat] = crea(); m = new THREE.InstancedMesh(g, mat, n); m.frustumCulled = false; const c = new THREE.Color(); if (color) for (let i = 0; i < n; i++) m.setColorAt(i, c.set(color(i))); this.mallas.set(k, m); this.g.add(m); if (acabado.tinta) apartar(m); }
    this.usados.add(k); m.instanceMatrix.needsUpdate = true; return m;
  }
  private enCamara(v: Vista, x: number, y: number, z = 1) { this.o.position.copy(v.cp).addScaledVector(v.fre, v.prof * z).addScaledVector(v.der, x * v.mw * z).addScaledVector(v.arr, (y + v.cy) * v.mh * z); }
  private pon(m: THREE.InstancedMesh, i: number, e: number) { this.o.scale.setScalar(Math.max(0.0001, e)); this.o.updateMatrix(); m.setMatrixAt(i, this.o.matrix); }

  confeti(d: number, v: Vista) {
    const m = this.malla("confeti", 230, () => [new THREE.PlaneGeometry(0.085, 0.13), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })], (i) => COLORES[i % 6]);
    for (let i = 0; i < 230; i++) {
      const a = azar(i, 1), b = azar(i, 2), c = azar(i, 3), s = i % 2 ? 1 : -1, lluvia = i > 130; let x: number, y: number;
      if (lluvia) { x = (a - 0.5) * 2.3 + Math.sin(d * 2 + i) * 0.06; y = 1.25 - ((d * (0.34 + b * 0.3) + c * 2.5 - 0.7) % 2.5) + (d < 0.6 ? 9 : 0); } // después del estallido sigue cayendo
      else { const u = 1 - Math.exp(-d * 2.6); x = s * (1.12 - u * (0.35 + a * 1.25)); y = -0.72 + u * (0.75 + b * 1.25) - d * d * 0.42; }
      const cae = lluvia ? (a - 0.5) * 2.3 : 1.12 - (0.35 + a * 1.25), tras = Math.abs(cae) < 0.46; // lo que cruza el centro pasa por detrás: la cara no se tapa
      this.enCamara(v, x, y, tras ? 1.34 + c * 0.5 : 0.72 + c * 0.6); this.o.rotation.set(d * (3 + a * 6) + i, d * (2 + b * 7), i); this.pon(m, i, 0.8 + b * 0.6);
    }
  }
  /** dibujos que flotan o caen frente a la cámara */
  private flotar(n: string, cant: number, d: number, v: Vista, sube: boolean, tam: number) {
    const m = this.malla(`f-${n}`, cant, () => [planoSprite(n), recorte(n)]);
    for (let i = 0; i < cant; i++) {
      const a = azar(i, 1), b = azar(i, 2), c = azar(i, 3), vel = 0.34 + b * 0.42, r = d * vel - i / cant * 2.2, ciclo = ((r % 2.6) + 2.6) % 2.6, y = sube ? -1.3 + ciclo : 1.3 - ciclo, z = 0.66 + c * 0.75;
      this.enCamara(v, (a - 0.5) * 2 + Math.sin(d * 1.9 + i * 2) * 0.09, y, z); this.o.quaternion.copy(v.giro); if (sube) { this.o.rotateZ(Math.sin(d * 2.4 + i) * 0.3); this.o.rotateY(Math.sin(d * 1.6 + i) * 0.5); } else { this.o.rotateX(Math.sin(d * 3 + i) * 0.9); this.o.rotateZ(i + d * (a - 0.5) * 2.4); }
      this.pon(m, i, r < 0 ? 0 : tam * (0.6 + b * 0.8));
    }
  }
  corazones(d: number, v: Vista) { this.flotar("corazon", 26, d * 1.15 + 0.5, v, true, 0.3); }
  dinero(d: number, v: Vista) { this.flotar("dinero", 40, d * 1.5 + 0.35, v, false, 0.42); }
  lluvia(d: number, v: Vista) {
    const m = this.malla("lluvia", 320, () => [new THREE.BoxGeometry(0.008, 0.36, 0.008), new THREE.MeshBasicMaterial({ color: "#cfe6ff", transparent: true, opacity: 0.34, depthWrite: false })]);
    for (let i = 0; i < 320; i++) { const y = 1.4 - ((d * (2.6 + azar(i, 2)) + azar(i, 3) * 2.8) % 2.8); this.enCamara(v, (azar(i, 1) - 0.5) * 2.6 - y * 0.1, y, 0.7 + azar(i, 4) * 1.3); this.o.quaternion.copy(v.giro); this.o.rotateZ(-0.12); this.pon(m, i, 1); }
  }
  explosion(d: number, c: THREE.Vector3, tam = 1) {
    if (d < 0 || d > 1.8) return; const caja = this.craft ? () => new THREE.BoxGeometry(1, 1, 1) : () => new THREE.IcosahedronGeometry(0.62, 2);
    const h = this.malla("humo", 34, () => [caja(), solido({ emissive: "#ffffff", emissiveIntensity: 0.12 })], (i) => (i < 12 ? ["#ffb52e", "#ff7a1f", "#ffe06a"][i % 3] : ["#f2ece6", "#cfc7c4", "#8f8890"][i % 3]));
    for (let i = 0; i < 34; i++) { const fuego = i < 12, a = azar(i, 1) * 6.28, e = azar(i, 2) * 1.5 - 0.25, v = (0.35 + azar(i, 3) * (fuego ? 0.75 : 1.05)) * tam, u = 1 - Math.exp(-d * (fuego ? 9 : 5)); this.o.position.set(c.x + Math.cos(a) * Math.cos(e) * v * u, c.y + Math.sin(e) * v * u + d * 0.7, c.z + Math.sin(a) * Math.cos(e) * v * u * 0.8); this.o.rotation.set(a + d, e * 3 + d * 2, i); this.pon(h, i, (fuego ? 0.85 : 0.95) * (0.7 + azar(i, 9) * 0.6) * tam * frena(d / 0.1) * (1 - suave((d - (fuego ? 0.08 : 0.2 + azar(i, 10) * 0.25)) / (fuego ? 0.34 : 0.55)))); }
    const m = this.malla("cascajo", 60, () => [new THREE.BoxGeometry(0.11, 0.11, 0.11), solido({ emissive: "#ff8a1f", emissiveIntensity: 0.25 })], (i) => ["#5b4a44", "#ffb52e", "#8a6f5f", "#ff6a1f"][i % 4]);
    for (let i = 0; i < 60; i++) { const a = azar(i, 5) * 6.28, v = (1.6 + azar(i, 6) * 3.6) * tam, vy = 2.4 + azar(i, 7) * 4.6; this.o.position.set(c.x + Math.cos(a) * v * d, Math.max(0.05, c.y + vy * d - 6.4 * d * d), c.z + Math.sin(a) * v * d * 0.7); this.o.rotation.set(d * 9 + i, d * 7, i); this.pon(m, i, (0.6 + azar(i, 8)) * (1 - suave((d - 0.9) / 0.6))); }
    const r = this.malla("onda", 1, () => [new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#fff3cf", transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false })]);
    this.o.position.set(c.x, 0.06, c.z); this.o.rotation.set(0, 0, 0); this.pon(r, 0, d < 0.45 ? frena(d / 0.45) * 4.2 * tam : 0); (r.material as THREE.MeshBasicMaterial).opacity = 0.75 * (1 - clamp(d / 0.45));
  }
  /** piedritas del techo en un temblor */
  cascotes(d: number, v: Vista) {
    const m = this.malla("cascotes", 46, () => [new THREE.BoxGeometry(0.1, 0.1, 0.1), solido({})], (i) => ["#8d857d", "#b7ada2", "#6b645f"][i % 3]);
    for (let i = 0; i < 46; i++) { const u = (d * (0.9 + azar(i, 2) * 0.5) + azar(i, 3)) % 1; this.enCamara(v, (azar(i, 1) - 0.5) * 2.2, 1.2 - u * u * 2.7, 0.75 + azar(i, 4) * 0.8); this.o.rotation.set(d * 5 + i, d * 4, i); this.pon(m, i, 0.5 + azar(i, 5) * 1.3); }
  }
  /** nube de polvo en los pies: al aterrizar o al pisar corriendo */
  polvo(d: number, c: THREE.Vector3, fuerza = 1) {
    if (d < 0 || d > 0.55) return; const m = this.malla("polvo", 16, () => [this.craft ? new THREE.BoxGeometry(0.17, 0.17, 0.17) : new THREE.IcosahedronGeometry(0.12, 2), solido({ color: "#fff7ea", emissive: "#fff2dd", emissiveIntensity: 0.35, ...(acabado.tinta ? {} : { transparent: true, opacity: 0.9 }) })]), u = frena(d / 0.55);
    for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.28 + azar(i, 1), v = (0.32 + u * (0.55 + azar(i, 2) * 0.6)) * fuerza; this.o.position.set(c.x + Math.cos(a) * v, c.y + 0.08 + u * 0.3 * azar(i, 3), c.z + Math.sin(a) * v * 0.8); this.o.rotation.set(a, d * 5, i); const e = 1.25 - d / 0.44; this.pon(m, i, acabado.tinta ? (i % 2 || e < 0.3 ? 0 : e * fuerza * 1.9) : e * fuerza); }
  }
  /** destellos alrededor de un objeto */
  chispas(t: number, c: THREE.Vector3, v: Vista, radio: number) {
    const m = this.malla("chispas", 12, () => [planoSprite("chispa"), recorte("chispa")]);
    for (let i = 0; i < 12; i++) { const k = Math.floor(t * 1.5 + azar(i, 1)), u = (t * 1.5 + azar(i, 1)) % 1, a = azar(i, k + 2) * 6.28, r = radio * (0.75 + azar(i, k + 3) * 0.7); this.o.position.copy(c).addScaledVector(v.der, Math.cos(a) * r).addScaledVector(v.arr, Math.sin(a) * r); this.o.quaternion.copy(v.giro); this.o.rotateZ(u * 0.8); this.pon(m, i, Math.sin(u * Math.PI) * radio * 0.36); }
  }
  /** globo de emoción junto a la cabeza */
  globo(n: string, d: number, c: THREE.Vector3, v: Vista, lado: number, tam: number, ocupado = false) {
    const cant = n === "nota" || n === "zeta" ? 3 : n === "chispa" ? 3 : 1, dura = cant > 1 ? 9 : 1.7; if (d < 0.1 || d > dura) return;
    const m = this.malla(`g-${n}`, cant, () => [planoSprite(n), recorte(n, { depthTest: false })]); m.renderOrder = 5;
    for (let i = 0; i < cant; i++) {
      let x = 1.3, y = 0.5, e: number, r = 0;
      if (n === "nota" || n === "zeta") { const u = (d * 0.7 + i / 3) % 1; x = 1.2 + Math.sin(u * 6 + i) * 0.12 + u * 0.25; y = 0.3 + u * 0.95; e = Math.sin(u * Math.PI) * 0.75; r = Math.sin(u * 7) * 0.3; }
      else if (n === "chispa") { const u = (d * 1.3 + i / 3) % 1; x = [1.25, 1.4, -1.3][i]; y = [0.75, 0.1, 0.55][i]; e = Math.sin(u * Math.PI) * 0.5; r = u; }
      else { const q = clamp((d - 0.1) / 0.16), sale = clamp((dura - d) / 0.14); e = (1 + 0.35 * Math.sin(q * Math.PI)) * q * sale; if (n === "gota") { x = 1.12; y = 0.5 - Math.min(0.5, d * 0.28); } else if (n === "vena") e *= 0.85 + 0.15 * Math.sin(d * 16); else r = Math.sin(d * 13) * 0.12 * Math.exp(-d * 1.6); }
      const tope = v.mw * 0.86 - tam * 0.4, en = new THREE.Vector3().subVectors(c, v.cp).dot(v.der), sg = Math.abs(en + x * lado * tam) > tope ? -lado : lado; if (sg !== lado && ocupado) { this.pon(m, i, 0); continue; } this.o.position.copy(c).addScaledVector(v.der, clamp(en + x * sg * tam, -tope, tope) - en).addScaledVector(v.arr, y * tam).addScaledVector(v.fre, -0.25); this.o.quaternion.copy(v.giro); this.o.rotateZ(r * -lado); this.pon(m, i, e * tam * 0.95);
    }
  }
}
