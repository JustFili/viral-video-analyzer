// Personajes, criaturas y objetos. La misma pose sirve para los dos acabados: pixel (craft) y plástico de juguete (blocks).
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { Expr, Hero, azar, clamp, suave } from "./tipos";
import { lienzo, pixelar, tono } from "./voxel";
import { SPRITES } from "./sprites";

export const plastico = (color: string, rough = 0.36) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0 });
const lambert = (map: THREE.Texture) => new THREE.MeshLambertMaterial({ map });
const cacheTex = new Map<string, THREE.Texture>();
const tex = (k: string, w: number, h: number, px: (x: number, y: number) => string) => {
  const hit = cacheTex.get(k); if (hit) return hit;
  const [c, g] = lienzo(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { g.fillStyle = px(x, y); g.fillRect(x, y, 1, 1); }
  const t = pixelar(c); cacheTex.set(k, t); return t;
};
/** tela con ruido de píxel; `fin` pinta la punta (mano o zapato) */
const tela = (color: string, w: number, h: number, fin?: { color: string; alto: number }) =>
  tex(`t${color}${w}x${h}${fin?.color}${fin?.alto}`, w, h, (x, y) => tono(fin && y >= h - fin.alto ? fin.color : color, 0.88 + azar(x + h, y + w) * 0.2));

const BOCAS: Record<Expr, [string[], string[]]> = { // [cerrada, hablando]; m=oscuro d=dientes l=lengua
  feliz: [["m......m", ".mmmmmm."], ["mmmmmmmm", "mddddddm", ".mllllm."]], risa: [["mmmmmmmm", "mddddddm", "mllllllm", ".mmmmmm."], ["mmmmmmmm", "mddddddm", "mmllllmm", ".mmmmmm."]],
  sorpresa: [["..mmmm..", "..mmmm..", "..mllm.."], [".mmmmmm.", ".mmmmmm.", ".mmllmm.", "..mmmm.."]], miedo: [[".mmmmmm.", "mdmdmdmm", ".mmmmmm."], ["mmmmmmmm", "mdmdmdmm", "mmmmmmmm"]],
  enojo: [["..mmmm..", ".m....m."], [".mmmmmm.", "mddddddm", "mmmmmmmm"]], triste: [["..mmmm..", ".m....m."], ["..mmmm..", ".mmllmm."]],
  pensando: [["...mmmm."], ["..mmmm..", "..mmmm.."]], neutral: [["..mmmm.."], ["..mmmm..", "..mllm.."]],
};
const BOCA_COL: Record<string, string> = { m: "#4a1b1f", d: "#ffffff", l: "#e2606d" };

const caraPixel = (h: { skin: string; hair: string }, e: Expr, habla: boolean, ojo = "#2f6fd0") =>
  tex(`c${h.skin}${h.hair}${ojo}${e}${habla}`, 16, 16, (x, y) => {
    if (y < 3 || (y < 5 && (x < 3 || x > 12 || azar(x, 3) > 0.45)) || (y < 8 && (x < 1 || x > 14))) return tono(h.hair, 0.85 + azar(x, y) * 0.35);
    const lado = x < 8 ? x : 15 - x; // 0 = orilla
    const abierto = e === "sorpresa" || e === "miedo", y0 = abierto ? 6 : 7;
    const ceja = e === "enojo" ? (lado >= 5 ? 6 : 5) : e === "triste" || e === "miedo" ? (lado >= 5 ? 4 : 5) : e === "sorpresa" ? 4 : 5;
    if (lado >= 3 && lado <= 6 && y === ceja) return tono(h.hair, 0.7);
    if (e === "risa") { if ((y === 8 && (lado === 3 || lado === 6)) || (y === 7 && (lado === 4 || lado === 5))) return "#2a1a1c"; }
    else if (lado >= 3 && lado <= 6 && y >= y0 && y <= 9) {
      const px = e === "pensando" ? (x < 8 ? lado >= 5 : lado <= 4) : lado >= 5;
      return px && !(abierto && y === y0) ? (y === 9 || !abierto ? ojo : "#1b2a4a") : "#ffffff";
    }
    const fila = BOCAS[e][habla ? 1 : 0][y - 11], q = fila?.[x - 4];
    if (q && q !== ".") return BOCA_COL[q];
    if ((e === "feliz" || e === "risa") && y === 10 && lado >= 1 && lado <= 2) return tono(h.skin, 0.86);
    return tono(h.skin, 0.95 + azar(x, y) * 0.08);
  });

const cacheTinta = new Map<string, THREE.CanvasTexture>();
/** cara de tinta plana para los muñecos de juguete */
const caraTinta = (e: Expr, habla: boolean) => {
  const k = `${e}${habla}`, hit = cacheTinta.get(k); if (hit) return hit;
  const [c, g] = lienzo(512, 512); g.lineCap = g.lineJoin = "round"; g.strokeStyle = g.fillStyle = "#1d1622"; g.lineWidth = 20;
  const linea = (p: number[][]) => { g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
  const elipse = (x: number, y: number, a: number, b: number, f: string) => { g.fillStyle = f; g.beginPath(); g.ellipse(x, y, a, b, 0, 0, 7); g.fill(); };
  for (const s of [-1, 1]) {
    const x = 256 + s * 92;
    if (e === "risa") linea([[x - 38, 214], [x, 176], [x + 38, 214]]);
    else {
      const gr = e === "sorpresa" || e === "miedo" ? 1.28 : 1;
      elipse(x, 200, 38 * gr, 52 * gr, "#1d1622"); elipse(x + (e === "pensando" ? 14 : -12), e === "pensando" ? 172 : 180, 14, 18, "#ffffff"); elipse(x + 12, 224, 7, 9, "#ffffff");
      if (e === "miedo") elipse(x, 200, 30, 44, "#ffffff"), elipse(x, 204, 13, 18, "#1d1622");
    }
    const dentro = x - s * 46, fuera = x + s * 46;
    if (e === "enojo") linea([[fuera, 108], [dentro, 148]]); else if (e === "triste" || e === "miedo") linea([[fuera, 132], [dentro, 98]]);
    else if (e === "sorpresa") linea([[x - 36, 92], [x + 36, 92]]); else if (e === "pensando") linea([[x - 38, s > 0 ? 96 : 124], [x + 38, s > 0 ? 88 : 124]]);
  }
  const boca = (w: number, h: number, arriba: boolean) => {
    g.fillStyle = "#4a1420"; g.beginPath();
    if (arriba) { g.moveTo(256 - w, 312); g.quadraticCurveTo(256, 312 + h * 2, 256 + w, 312); g.closePath(); } else g.ellipse(256, 350, w, h, 0, 0, 7);
    g.fill(); g.save(); g.clip(); g.fillStyle = "#ff6f7f"; g.beginPath(); g.ellipse(256, arriba ? 312 + h * 1.05 : 350 + h * 0.8, w * 0.6, h * 0.5, 0, 0, 7); g.fill();
    if (arriba) { g.fillStyle = "#fff"; g.fillRect(256 - w, 300, w * 2, 30); } g.restore(); g.stroke();
  };
  if (e === "risa") boca(104, 78, true);
  else if (e === "sorpresa") boca(habla ? 46 : 32, habla ? 62 : 44, false);
  else if (habla) boca(e === "feliz" ? 84 : 48, e === "feliz" ? 56 : 32, e === "feliz");
  else if (e === "feliz") { g.beginPath(); g.moveTo(166, 318); g.quadraticCurveTo(256, 406, 346, 318); g.stroke(); }
  else if (e === "miedo") linea([[180, 350], [212, 330], [240, 354], [270, 330], [300, 354], [332, 334]]);
  else if (e === "enojo" || e === "triste") { g.beginPath(); g.moveTo(186, 372); g.quadraticCurveTo(256, 306, 326, 372); g.stroke(); }
  else linea(e === "pensando" ? [[236, 348], [316, 332]] : [[206, 344], [306, 344]]);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; cacheTinta.set(k, t); return t;
};

const sombra = <T extends THREE.Object3D>(o: T) => { o.traverse((q) => { if ((q as THREE.Mesh).isMesh) { q.castShadow = true; q.receiveShadow = true; } }); return o; };
/** caja con el acabado de cada estilo */
export const pieza = (craft: boolean, w: number, h: number, d: number, color: string) => {
  const m = craft
    ? new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lambert(tela(color, Math.max(2, Math.round(w * 16)), Math.max(2, Math.round(h * 16)))))
    : new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(w, h, d) * 0.16), plastico(color));
  return sombra(m);
};
const pivote = (x: number, y: number, z: number, ...hijos: THREE.Object3D[]) => { const g = new THREE.Group(); g.position.set(x, y, z); hijos.forEach((h) => g.add(h)); return g; };
const en = (m: THREE.Object3D, x: number, y: number, z: number) => { m.position.set(x, y, z); return m; };

export type Pose = { t: number; fase: number; accion: string; expr: Expr; habla: boolean; semilla?: number };
export interface Actor { root: THREE.Group; posar(p: Pose): void }
type Disfraz = Hero & { ojo?: string; audifonos?: boolean; gorra?: string; lentes?: boolean; melena?: boolean; numero?: string };

export class Persona implements Actor {
  root = new THREE.Group();
  private cuerpo: THREE.Group; private cabeza: THREE.Group; private bI: THREE.Group; private bD: THREE.Group; private pI: THREE.Group; private pD: THREE.Group;
  private cara!: (e: Expr, habla: boolean) => void;
  constructor(private craft: boolean, private h: Disfraz) {
    const ex = (alto: number, color: string, punta: string, an: number, pr: number) => {
      if (craft) return en(sombra(new THREE.Mesh(new THREE.BoxGeometry(an, alto, pr), lambert(tela(color, 4, 12, { color: punta, alto: 3 })))), 0, -alto / 2, 0);
      const g = new THREE.Group(); g.add(en(pieza(false, an, alto * 0.76, pr, color), 0, -alto * 0.38, 0), en(pieza(false, an * 1.02, alto * 0.3, pr * 1.06, punta), 0, -alto * 0.85, 0)); return g;
    };
    const L = craft ? 0.72 : 0.66, T = craft ? 0.72 : 0.68, bx = craft ? 0.365 : 0.44, an = craft ? 0.24 : 0.25;
    this.pI = pivote(-0.125 * (craft ? 1 : 1.25), L, 0, ex(L, h.pants, "#e9ebf0", craft ? 0.24 : 0.3, craft ? 0.24 : 0.32));
    this.pD = pivote(0.125 * (craft ? 1 : 1.25), L, 0, ex(L, h.pants, "#e9ebf0", craft ? 0.24 : 0.3, craft ? 0.24 : 0.32));
    this.bI = pivote(-bx, T - 0.06, 0, ex(craft ? 0.72 : 0.66, h.shirt, h.skin, an, an + 0.02));
    this.bD = pivote(bx, T - 0.06, 0, ex(craft ? 0.72 : 0.66, h.shirt, h.skin, an, an + 0.02));
    const torso = en(pieza(craft, craft ? 0.49 : 0.62, T, craft ? 0.25 : 0.34, h.shirt), 0, T / 2, 0);
    this.cabeza = pivote(0, T, 0);
    const franja = tono(h.shirt, 1.45);
    const bolsa = en(pieza(craft, craft ? 0.3 : 0.38, 0.17, 0.05, franja), 0, 0.2, craft ? 0.13 : 0.17);
    const gorro = en(pieza(craft, craft ? 0.46 : 0.54, 0.12, craft ? 0.3 : 0.4, franja), 0, T - 0.03, -0.02);
    this.cuerpo = pivote(0, L, 0, torso, ...(h.numero ? [] : [bolsa]), gorro, this.bI, this.bD, this.cabeza);
    if (h.numero) {
      const [c, g] = lienzo(128, 128); g.fillStyle = "#fff"; g.font = "900 92px 'Arial Black'"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(h.numero, 64, 68);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
      this.cuerpo.add(en(new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.4), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })), 0, T * 0.52, craft ? 0.128 : 0.174));
    }
    this.root.add(this.pI, this.pD, this.cuerpo);
    this.armarCabeza();
  }
  private armarCabeza() {
    const { h, craft } = this;
    if (craft) {
      const S = 0.5, lado = (atras: boolean) => tex(`l${h.skin}${h.hair}${atras}`, 16, 16, (x, y) => tono(atras || y < 6 + azar(x, 5) * 2 ? h.hair : h.skin, 0.88 + azar(x, y) * 0.2));
      const pelo = lambert(tela(h.hair, 16, 16)), frente = lambert(caraPixel(h, "feliz", false, h.ojo));
      this.cabeza.add(en(sombra(new THREE.Mesh(new THREE.BoxGeometry(S, S, S), [lambert(lado(false)), lambert(lado(false)), pelo, lambert(tela(h.skin, 16, 16)), frente, lambert(lado(true))])), 0, S / 2, 0));
      this.cabeza.add(en(pieza(true, 0.56, 0.13, 0.56, h.hair), 0, S, -0.01));
      this.cara = (e, q) => { frente.map = caraPixel(h, e, q, h.ojo); };
    } else {
      this.cabeza.add(en(pieza(false, 0.56, 0.52, 0.5, h.skin), 0, 0.27, 0));
      const mat = new THREE.MeshBasicMaterial({ map: caraTinta("feliz", false), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
      this.cabeza.add(en(new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), mat), 0, 0.25, 0.253));
      const p = (w: number, a: number, d: number, x: number, y: number, z: number, r = 0) => { const m = en(pieza(false, w, a, d, h.hair), x, y, z); m.rotation.z = r; this.cabeza.add(m); };
      p(0.62, 0.17, 0.56, 0, 0.53, -0.02); p(0.6, 0.36, 0.14, 0, 0.36, -0.24); p(0.22, 0.16, 0.12, -0.17, 0.49, 0.24, 0.2); p(0.26, 0.17, 0.12, 0.07, 0.5, 0.25, -0.16); p(0.18, 0.13, 0.12, 0.23, 0.47, 0.22, -0.4);
      this.cara = (e, q) => { mat.map = caraTinta(e, q); };
    }
    const alto = craft ? 0.5 : 0.53, fr = craft ? 0.26 : 0.27;
    if (h.gorra) { const visera = en(pieza(craft, 0.5, 0.06, 0.3, h.gorra), 0, alto - 0.03, 0.4), copa = en(pieza(craft, 0.62, 0.2, 0.6, h.gorra), 0, alto + 0.04, -0.01); visera.castShadow = copa.castShadow = false; this.cabeza.add(copa, visera); } // sin sombra: oscurecía la cara
    if (h.lentes) { for (const s of [-1, 1]) for (const [w, a, x, y] of [[0.2, 0.022, 0, 0.09], [0.2, 0.022, 0, -0.09], [0.022, 0.2, -0.1, 0], [0.022, 0.2, 0.1, 0]]) this.cabeza.add(en(pieza(craft, w, a, 0.03, craft ? "#e9e4d8" : "#1c1a22"), s * 0.115 + x, (craft ? 0.235 : 0.29) + y, fr + 0.015)); }
    if (h.melena) this.cabeza.add(en(pieza(craft, 0.58, 0.62, 0.14, h.hair), 0, 0.14, -0.27), ...[-1, 1].map((s) => en(pieza(craft, 0.1, 0.5, 0.3, h.hair), s * 0.3, 0.18, -0.12)));
    if (h.audifonos) {
      const y = craft ? 0.24 : 0.27, x = craft ? 0.3 : 0.32;
      for (const s of [-1, 1]) this.cabeza.add(en(pieza(craft, 0.1, 0.24, 0.24, "#22242e"), s * x, y, 0), en(pieza(craft, 0.04, 0.14, 0.14, "#27e1f5"), s * (x + 0.06), y, 0), en(pieza(craft, 0.07, 0.36, 0.08, "#22242e"), s * x, y + 0.2, 0));
      this.cabeza.add(en(pieza(craft, x * 2 + 0.07, 0.07, 0.09, "#22242e"), 0, y + 0.4, 0));
    }
  }
  posar({ t, fase, accion, expr, habla, semilla = 0 }: Pose) {
    const s = t + semilla * 1.7, { cuerpo: c, cabeza: k, bI, bD, pI, pD } = this;
    for (const o of [c, k, bI, bD, pI, pD]) o.rotation.set(0, 0, 0);
    const L = this.craft ? 0.72 : 0.66; c.position.set(0, L, 0); this.root.scale.setScalar(1); let y = 0;
    bI.rotation.z = -0.07 - Math.sin(s * 2) * 0.03; bD.rotation.z = 0.07 + Math.sin(s * 2) * 0.03;
    k.rotation.y = Math.sin(s * 1.3) * 0.12; k.rotation.x = Math.sin(s * 2.1) * 0.04;
    const paso = (v: number, a: number) => { const q = Math.sin(s * v) * a; pI.rotation.x = q; pD.rotation.x = -q; bI.rotation.x = -q; bD.rotation.x = q; y = Math.abs(Math.cos(s * v)) * 0.07 * a; };
    if (accion === "caminar") paso(8, 0.75);
    else if (accion === "correr") { paso(14, 1.15); c.rotation.x = 0.2; k.rotation.x = -0.14; }
    else if (accion === "saltar") { const q = Math.abs(Math.sin(s * 5)); y = q * 0.75; bI.rotation.z = -0.4 - q * 2; bD.rotation.z = 0.4 + q * 2; pI.rotation.x = q * 0.5; pD.rotation.x = -q * 0.35; }
    else if (accion === "hablar") { bD.rotation.x = -0.95 + Math.sin(s * 6) * 0.35; bD.rotation.z = 0.25; bI.rotation.x = -0.35 + Math.sin(s * 4.3 + 1) * 0.25; k.rotation.z = Math.sin(s * 3) * 0.07; }
    else if (accion === "senalar") { bD.rotation.set(-1.45 + Math.sin(s * 9) * 0.06, 0, 0.75); k.rotation.y = 0.3; }
    else if (accion === "picar") { bD.rotation.x = -1.6 + Math.sin(s * 13) * 0.75; c.rotation.y = -0.2 + Math.sin(s * 13) * 0.12; }
    else if (accion === "celebrar") { const q = Math.abs(Math.sin(s * 6.5)); y = q * 0.3; bI.rotation.z = -2.6 + Math.sin(s * 13) * 0.25; bD.rotation.z = 2.6 - Math.sin(s * 13) * 0.25; }
    else if (accion === "asustado") { const q = Math.sin(s * 42) * 0.03; c.position.x = q; bI.rotation.set(-2.75, 0, -0.22); bD.rotation.set(-2.75, 0, 0.22); c.rotation.x = -0.1; pI.rotation.z = q * 2; }
    else if (accion === "pensar") { bD.rotation.set(-2.25, 0, 0.02); bI.rotation.set(-0.7, 0, 0.5); k.rotation.set(-0.12, 0.2, 0.12); }
    else if (accion === "bailar") { const q = Math.sin(s * 7.5); c.rotation.z = q * 0.14; c.rotation.y = q * 0.35; bI.rotation.z = -1.4 - q * 0.9; bD.rotation.z = 1.4 - q * 0.9; pI.rotation.z = -Math.max(0, q) * 0.4; pD.rotation.z = Math.max(0, -q) * 0.4; y = Math.abs(q) * 0.12; }
    else if (accion === "caer") { bI.rotation.z = -2.2 + Math.sin(s * 17) * 0.5; bD.rotation.z = 2.2 + Math.cos(s * 17) * 0.5; pI.rotation.x = Math.sin(s * 15) * 0.6; pD.rotation.x = -pI.rotation.x; c.rotation.x = 0.25; y = 0.9 + (1 - suave(fase)) * 2.6; }
    else if (accion === "volar") { y = 0.75 + Math.sin(s * 3) * 0.16; bD.rotation.x = -3; bI.rotation.z = -0.5; pI.rotation.x = 0.35; pD.rotation.x = 0.15; c.rotation.x = 0.28; k.rotation.x = -0.2; }
    this.root.children.forEach((o) => { if (o !== c) o.position.y = L + y; }); c.position.y += y;
    this.cara(expr, habla && Math.sin(s * 19) + Math.sin(s * 11.3) > -0.2);
  }
}

/** criaturas cuadradas de cuatro patas y gelatina */
class Bicho implements Actor {
  root = new THREE.Group(); private patas: THREE.Group[] = []; private cab = new THREE.Group(); private cola = new THREE.Group(); private cuerpo = new THREE.Group();
  constructor(craft: boolean, private tipo: string) {
    const P = (w: number, h: number, d: number, c: string, x: number, y: number, z: number, a: THREE.Object3D) => { const m = en(pieza(craft, w, h, d, c), x, y, z); a.add(m); return m; };
    this.root.add(this.cuerpo);
    if (tipo === "gelatina") {
      const m = P(0.95, 0.85, 0.95, "#62d84e", 0, 0.43, 0, this.cuerpo) as THREE.Mesh; const q = m.material as THREE.MeshLambertMaterial; q.transparent = true; q.opacity = 0.72;
      P(0.5, 0.45, 0.5, "#2f9a2b", 0, 0.42, 0, this.cuerpo);
      for (const s of [-1, 1]) P(0.17, 0.2, 0.06, "#1d2a1a", s * 0.22, 0.56, 0.48, this.cuerpo), P(0.06, 0.07, 0.03, "#ffffff", s * 0.22 - 0.03, 0.6, 0.52, this.cuerpo);
      P(0.3, 0.08, 0.05, "#1d2a1a", 0, 0.32, 0.48, this.cuerpo); return;
    }
    const [c1, c2] = ({ gato: ["#f0a04b", "#fff1de"], perro: ["#d9dce3", "#a7adba"], dragon: ["#8b46d9", "#ffc93b"] } as Record<string, string[]>)[tipo];
    P(0.42, 0.4, 0.84, c1, 0, 0.55, 0, this.cuerpo); P(0.3, 0.06, 0.6, c2, 0, 0.35, 0, this.cuerpo);
    for (const [x, z] of [[-0.13, 0.3], [0.13, 0.3], [-0.13, -0.3], [0.13, -0.3]]) { const g = pivote(x, 0.38, z); P(0.14, 0.38, 0.14, z > 0 ? c2 : c1, 0, -0.19, 0, g); this.patas.push(g); this.root.add(g); }
    this.cab.position.set(0, 0.8, 0.44); this.cuerpo.add(this.cab);
    P(0.46, 0.42, 0.4, c1, 0, 0.08, 0.06, this.cab); P(0.24, 0.16, 0.14, c2, 0, -0.02, 0.3, this.cab); P(0.09, 0.06, 0.05, "#2a1c22", 0, 0.04, 0.37, this.cab);
    for (const s of [-1, 1]) { P(0.09, 0.12, 0.04, "#1d1a24", s * 0.13, 0.13, 0.26, this.cab); P(0.04, 0.05, 0.03, "#ffffff", s * 0.13 - 0.02, 0.16, 0.28, this.cab); P(0.13, tipo === "dragon" ? 0.24 : 0.16, 0.08, tipo === "dragon" ? c2 : c1, s * 0.16, 0.36, 0, this.cab); }
    this.cola.position.set(0, 0.66, -0.42); this.cuerpo.add(this.cola); P(0.1, 0.1, 0.5, c1, 0, 0.05, -0.22, this.cola);
    if (tipo === "dragon") for (const s of [-1, 1]) { const g = pivote(s * 0.2, 0.74, 0); P(0.8, 0.06, 0.46, c2, s * 0.42, 0, -0.05, g); g.name = "ala"; g.userData.s = s; this.cuerpo.add(g); }
  }
  posar({ t, accion, semilla = 0 }: Pose) {
    const s = t + semilla, mueve = accion === "correr" || accion === "caminar", v = accion === "correr" ? 15 : 9;
    if (this.tipo === "gelatina") { const q = Math.sin(s * 6); this.cuerpo.scale.set(1 - q * 0.1, 1 + q * 0.16, 1 - q * 0.1); this.cuerpo.position.y = Math.max(0, q) * 0.35; return; }
    this.patas.forEach((p, i) => { p.rotation.x = mueve ? Math.sin(s * v + (i % 3 ? Math.PI : 0)) * 0.8 : 0; });
    this.cab.rotation.set(Math.sin(s * 3) * 0.1, Math.sin(s * 1.7) * 0.3, Math.sin(s * 2.2) * 0.12); this.cola.rotation.set(0.5, Math.sin(s * 9) * 0.6, 0);
    const y = this.tipo === "dragon" ? 0.7 + Math.sin(s * 4) * 0.14 : Math.abs(Math.sin(s * (mueve ? v : 4))) * 0.06; this.root.children.forEach((o) => { o.position.y = (o === this.cuerpo ? 0 : 0.38) + y; });
    this.cuerpo.children.forEach((o) => { if (o.name === "ala") o.rotation.z = o.userData.s * (0.25 + Math.sin(s * 11) * 0.6); });
  }
}

/** los cinco amigos de Zacilingua, con los mismos colores que el elenco dibujado */
export const ELENCO: Record<string, Disfraz> = {
  alex: { shirt: "#7d5bc4", pants: "#33343f", hair: "#1f1a1c", skin: "#a8704a", ojo: "#3b2418" },
  cristo: { shirt: "#5c8f3a", pants: "#4a3a30", hair: "#1c1718", skin: "#94603c", ojo: "#2f1d14", melena: true },
  gerson: { shirt: "#cf3b30", pants: "#22242c", hair: "#1a1617", skin: "#7d4d30", ojo: "#2a1a12", numero: "10" },
  fili: { shirt: "#f3f1ea", pants: "#3c3f4c", hair: "#241c1b", skin: "#a8704a", ojo: "#3b2418", gorra: "#1f9d62" },
  josue: { shirt: "#2f76c9", pants: "#3a2f2a", hair: "#1f1a1c", skin: "#a56f49", ojo: "#2f1d14", lentes: true },
};
export const crearHeroe = (craft: boolean, h: Hero, elenco?: string) => new Persona(craft, (elenco && ELENCO[elenco]) || { ...h, audifonos: true });
export const crearCompa = (craft: boolean, tipo: string): Actor | null => {
  const D: Record<string, Disfraz> = {
    amigo: { shirt: "#f2a516", pants: "#3b4a6b", hair: "#7a3f1d", skin: "#c98a5e", ojo: "#3f8f4a" },
    amiga: { shirt: "#ff6fa8", pants: "#4a5aa8", hair: "#f3c64a", skin: "#ffd2ae", ojo: "#2c9c8a" },
    zombi: { shirt: "#3f8f96", pants: "#4b4590", hair: "#3f6e36", skin: "#74ad5a", ojo: "#c3271f" },
    esqueleto: { shirt: "#cfd2d6", pants: "#b9bdc4", hair: "#d8dade", skin: "#eceef0", ojo: "#23242a" },
    robot: { shirt: "#7f8ca3", pants: "#59657a", hair: "#5ad1ff", skin: "#b7c2d3", ojo: "#ff5a2b" },
    villano: { shirt: "#1f1b2b", pants: "#2b2638", hair: "#c01f3a", skin: "#d9c9e8", ojo: "#d3162e" },
  };
  const d = D[tipo] ?? ELENCO[tipo]; if (d) return new Persona(craft, d);
  return ["gelatina", "gato", "perro", "dragon"].includes(tipo) ? new Bicho(craft, tipo) : null;
};

export const crearObjeto = (craft: boolean, nombre: string) => {
  const sp = SPRITES[nombre] ?? SPRITES.estrella, w = sp.r[0].length, h = sp.r.length, u = 1 / Math.max(w, h);
  const celdas: [number, number, string][] = []; sp.r.forEach((f, y) => [...f].forEach((q, x) => { if (q !== ".") celdas.push([x, y, sp.p[q]]); }));
  const geo = craft ? new THREE.BoxGeometry(u, u, u * 1.5) : new RoundedBoxGeometry(u * 0.99, u * 0.99, u * 2, 2, u * 0.16);
  const m = new THREE.InstancedMesh(geo, craft ? new THREE.MeshLambertMaterial() : plastico("#ffffff", 0.3), celdas.length);
  const mx = new THREE.Matrix4(), c = new THREE.Color();
  celdas.forEach(([x, y, col], i) => { mx.setPosition((x - (w - 1) / 2) * u, ((h - 1) / 2 - y) * u, 0); m.setMatrixAt(i, mx); m.setColorAt(i, c.set(col)); });
  m.castShadow = true; const g = new THREE.Group(); g.add(m);
  if (!craft) { // botones de bloque en el frente
    const b = new THREE.InstancedMesh(new THREE.CylinderGeometry(u * 0.29, u * 0.29, u * 0.4, 14).rotateX(Math.PI / 2), plastico("#ffffff", 0.3), celdas.length);
    celdas.forEach(([x, y, col], i) => { mx.setPosition((x - (w - 1) / 2) * u, ((h - 1) / 2 - y) * u, u * 1.12); b.setMatrixAt(i, mx); b.setColorAt(i, c.set(col)); }); g.add(b);
  }
  return g;
};
export const pop = (t: number) => { const x = clamp(t); return x >= 1 ? 1 : 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2; };
