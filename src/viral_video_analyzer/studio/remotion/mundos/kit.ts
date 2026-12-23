export { pop } from "./tipos";
// Personajes, criaturas y objetos. La misma pose sirve para los dos acabados: pixel (craft) y plástico de juguete (blocks).
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { Hero, acabado, azar } from "./tipos";
import { Cara, gesto } from "./cara";
import { Articulado, Miembro, Pose, herramienta, pivote, postura } from "./cuerpo";
import { lienzo, pixelar, tono } from "./voxel";
import { SPRITES } from "./sprites";
import { Lamina, compaTinta, crearEstampa, heroeTinta } from "./tinta";

/** tres tonos y ya: la sombra de caricatura */
let tonos: THREE.DataTexture | null = null;
const escalera = () => { if (!tonos) { tonos = new THREE.DataTexture(new Uint8Array([96, 96, 176, 255]), 4, 1, THREE.RedFormat); tonos.minFilter = tonos.magFilter = THREE.NearestFilter; tonos.needsUpdate = true; } return tonos; };
export const plastico = (color: string, rough = 0.36): THREE.Material => (acabado.tinta ? new THREE.MeshToonMaterial({ color, gradientMap: escalera() }) : new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0 }));
/** color liso con luz: mate en los juguetes, de tres tonos en tinta */
export const solido = (p: { color?: string; emissive?: string; emissiveIntensity?: number; side?: THREE.Side; transparent?: boolean; opacity?: number }): THREE.Material => (acabado.tinta ? new THREE.MeshToonMaterial({ ...p, gradientMap: escalera() }) : new THREE.MeshLambertMaterial(p));
/** como `solido`, pero con brillo de plástico en los juguetes */
const brilloso = (p: THREE.MeshStandardMaterialParameters): THREE.Material => { if (!acabado.tinta) return new THREE.MeshStandardMaterial(p); const { roughness: _, ...q } = p; return new THREE.MeshToonMaterial({ ...q, gradientMap: escalera() }); };
export { brilloso };
/** caja de juguete, con orillas redondas; en tinta van rectas para que la línea corra limpia */
export const bloque = (w: number, h: number, d: number, seg: number, r: number): THREE.BufferGeometry => (acabado.tinta ? new THREE.BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, seg, r));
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

const sombra = <T extends THREE.Object3D>(o: T) => { o.traverse((q) => { if ((q as THREE.Mesh).isMesh) { q.castShadow = true; q.receiveShadow = true; } }); return o; };
/** caja con el acabado de cada estilo */
export const pieza = (craft: boolean, w: number, h: number, d: number, color: string) => {
  const m = craft
    ? new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lambert(tela(color, Math.max(2, Math.round(w * 16)), Math.max(2, Math.round(h * 16)))))
    : new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(w, h, d) * 0.16), plastico(color));
  return sombra(m);
};
const en = (m: THREE.Object3D, x: number, y: number, z: number) => { m.position.set(x, y, z); return m; };

/** `dibujar`: solo los de tinta, que se trazan cuando la cámara ya está en su lugar */
export interface Actor { root: THREE.Group; posar(p: Pose): void; cima(v: THREE.Vector3): THREE.Vector3; dibujar?(l: Lamina): void }
export type Disfraz = Hero & { ojo?: string; audifonos?: boolean; gorra?: string; lentes?: boolean; melena?: boolean; numero?: string };

/** luz de contorno: separa al personaje del fondo */
const contorno = <M extends THREE.Material>(m: M, fuerza = 0.26) => {
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace("#include <opaque_fragment>", `outgoingLight += pow(1.0 - saturate(dot(normalize(vViewPosition), normal)), 3.4) * vec3(0.72, 0.82, 1.0) * ${fuerza.toFixed(2)};\n#include <opaque_fragment>`); };
  m.customProgramCacheKey = () => `contorno${fuerza}`; return m;
};
const conContorno = <T extends THREE.Object3D>(o: T, fuerza?: number) => { o.traverse((q) => { const m = (q as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined; for (const x of Array.isArray(m) ? m : m ? [m] : []) if (!(x as THREE.MeshBasicMaterial).isMeshBasicMaterial) contorno(x, fuerza); }); return o; };

export class Persona extends Articulado implements Actor {
  private cara: Cara; private util = new Map<string, THREE.Group>();
  constructor(private craft: boolean, private h: Disfraz) {
    super();
    const L = (this.L = craft ? 0.68 : 0.58), T = craft ? 0.7 : 0.64, bx = craft ? 0.365 : 0.42, an = craft ? 0.24 : 0.24;
    const miembro = (x: number, y: number, alto: number, color: string, punta: string, w: number, d: number, pie: boolean): Miembro => {
      const m = alto * 0.5, medio = pivote(0, -m, 0), fin = pivote(0, -m * 0.8, 0);
      if (craft) {
        const c = (h2: number, fila: number, f?: { color: string; alto: number }) => sombra(new THREE.Mesh(new THREE.BoxGeometry(w - fila * 0.006, h2, d - fila * 0.006), lambert(tela(color, 4, 6, f))));
        medio.add(en(c(m + 0.05, 1, { color: punta, alto: 3 }), 0, -m / 2 + 0.025, 0), fin); return { raiz: pivote(x, y, 0, en(c(m + 0.05, 0), 0, -m / 2, 0), medio), medio, punta: fin };
      }
      medio.add(en(pieza(false, w * 0.97, m * 0.72, d * 0.97, color), 0, -m * 0.26, 0), en(pieza(false, pie ? w * 1.1 : w * 1.12, m * 0.56, pie ? d * 1.34 : d * 1.1, punta), 0, -m * 0.76, pie ? d * 0.13 : 0), fin);
      return { raiz: pivote(x, y, 0, en(pieza(false, w, m * 1.16, d, color), 0, -m * 0.48, 0), medio), medio, punta: fin };
    };
    const px = craft ? 0.125 : 0.16, pw = craft ? 0.24 : 0.29;
    this.pI = miembro(-px, L, L, h.pants, "#e9ebf0", pw, pw, true); this.pD = miembro(px, L, L, h.pants, "#e9ebf0", pw, pw, true);
    this.bI = miembro(-bx, T - 0.07, craft ? 0.7 : 0.62, h.shirt, h.skin, an, an, false); this.bD = miembro(bx, T - 0.07, craft ? 0.7 : 0.62, h.shirt, h.skin, an, an, false);
    const torso = en(pieza(craft, craft ? 0.49 : 0.6, T, craft ? 0.26 : 0.36, h.shirt), 0, T / 2, 0), franja = tono(h.shirt, 1.45);
    this.cabeza = pivote(0, T, 0);
    const bolsa = en(pieza(craft, craft ? 0.3 : 0.36, 0.16, 0.05, franja), 0, 0.18, craft ? 0.13 : 0.18), gorro = en(pieza(craft, craft ? 0.46 : 0.52, 0.12, craft ? 0.31 : 0.42, franja), 0, T - 0.03, -0.02);
    const cordones = craft ? [] : [-1, 1].map((s) => en(pieza(false, 0.028, 0.15, 0.028, "#f4f1ff"), s * 0.09, T - 0.16, 0.185));
    this.cuerpo = pivote(0, L, 0, torso, ...(h.numero ? [] : [bolsa, ...cordones]), gorro, this.bI.raiz, this.bD.raiz, this.cabeza);
    if (h.numero) {
      const [c, g] = lienzo(128, 128); g.fillStyle = "#fff"; g.font = "900 92px 'Arial Black'"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(h.numero, 64, 68);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
      this.cuerpo.add(en(new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.4), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })), 0, T * 0.52, craft ? 0.134 : 0.184));
    }
    this.todo.add(this.pI.raiz, this.pD.raiz, this.cuerpo); this.root.add(this.todo);
    this.cara = new Cara(craft, h, h.ojo); this.armarCabeza(); conContorno(this.root);
  }
  private armarCabeza() {
    const { h, craft } = this;
    if (craft) {
      const S = 0.56, lado = (atras: boolean) => tex(`l${h.skin}${h.hair}${atras}`, 16, 16, (x, y) => tono(atras || y < 6 + azar(x, 5) * 2 ? h.hair : h.skin, 0.88 + azar(x, y) * 0.2)), frente = lambert(this.cara.tex);
      this.cabeza.add(en(sombra(new THREE.Mesh(new THREE.BoxGeometry(S, S, S), [lambert(lado(false)), lambert(lado(false)), lambert(tela(h.hair, 16, 16)), lambert(tela(h.skin, 16, 16)), frente, lambert(lado(true))])), 0, S / 2, 0));
      this.cabeza.add(en(pieza(true, 0.62, 0.14, 0.62, h.hair), 0, S, -0.01));
    } else {
      this.cabeza.add(en(pieza(false, 0.68, 0.6, 0.58, h.skin), 0, 0.31, 0));
      const mat = new THREE.MeshBasicMaterial({ map: this.cara.tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
      this.cabeza.add(en(new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), mat), 0, 0.28, 0.294));
      const p = (w: number, a: number, d: number, x: number, y: number, z: number, r = 0, rx = 0) => { const m = en(pieza(false, w, a, d, h.hair), x, y, z); m.rotation.set(rx, 0, r); this.cabeza.add(m); };
      p(0.74, 0.2, 0.66, 0, 0.61, -0.02); p(0.72, 0.42, 0.17, 0, 0.42, -0.28); p(0.27, 0.19, 0.15, -0.2, 0.565, 0.27, 0.2); p(0.31, 0.2, 0.15, 0.08, 0.58, 0.285, -0.16); p(0.21, 0.16, 0.14, 0.275, 0.54, 0.25, -0.42); p(0.16, 0.2, 0.15, 0.02, 0.73, 0.02, -0.35, -0.2);
    }
    const alto = craft ? 0.56 : 0.62, fr = craft ? 0.29 : 0.31;
    if (h.gorra) { const visera = en(pieza(craft, craft ? 0.56 : 0.6, 0.06, 0.32, h.gorra), 0, alto - 0.02, 0.45), copa = en(pieza(craft, craft ? 0.68 : 0.78, 0.22, craft ? 0.66 : 0.7, h.gorra), 0, alto + 0.05, -0.01); visera.castShadow = copa.castShadow = false; this.cabeza.add(copa, visera); } // sin sombra: oscurecía la cara
    if (h.lentes) { const e = craft ? 1.12 : 1.2; for (const s of [-1, 1]) for (const [w, a, x, y] of [[0.2, 0.022, 0, 0.09], [0.2, 0.022, 0, -0.09], [0.022, 0.2, -0.1, 0], [0.022, 0.2, 0.1, 0]]) this.cabeza.add(en(pieza(craft, w * e, a, 0.03, craft ? "#e9e4d8" : "#1c1a22"), (s * 0.115 + x) * e, (craft ? 0.265 : 0.34) + y * e, fr + 0.015)); }
    if (h.melena) this.cabeza.add(en(pieza(craft, 0.7, 0.72, 0.16, h.hair), 0, 0.16, -0.31), ...[-1, 1].map((s) => en(pieza(craft, 0.12, 0.58, 0.34, h.hair), s * 0.35, 0.2, -0.14)));
    if (h.audifonos) {
      const y = craft ? 0.27 : 0.32, x = craft ? 0.335 : 0.385;
      for (const s of [-1, 1]) this.cabeza.add(en(pieza(craft, 0.11, 0.27, 0.27, "#22242e"), s * x, y, 0), en(pieza(craft, 0.05, 0.16, 0.16, "#27e1f5"), s * (x + 0.065), y, 0), en(pieza(craft, 0.07, 0.4, 0.08, "#22242e"), s * x, y + 0.23, 0));
      this.cabeza.add(en(pieza(craft, x * 2 + 0.07, 0.07, 0.1, "#22242e"), 0, y + 0.45, 0));
    }
  }
  /** centro de la cabeza en el mundo: ahí van los globos de emoción */
  cima(v: THREE.Vector3) { return this.cabeza.localToWorld(v.set(0, this.craft ? 0.3 : 0.32, 0)); }
  private llevar(accion: string, mostrar: string) {
    const quiere = mostrar || herramienta(accion);
    if (quiere && !this.util.has(quiere)) {
      const o = conContorno(crearObjeto(this.craft, quiere), 0.25), g = new THREE.Group(); g.add(o);
      if (quiere === "control") { o.scale.setScalar(0.5); o.rotation.x = -0.6; g.position.set(0, 0.3, 0.5); this.cuerpo.add(g); } // entre las dos manos
      else { const e = quiere === "espada"; o.scale.set(e ? 1 : 0.85, e ? 1 : 0.85, 0.4); o.position.set(0, 0, e ? 0.42 : 0.3); o.rotation.set(0, -Math.PI / 2, e ? -Math.PI / 4 : -Math.PI * 0.06, "YXZ"); this.bD.punta.add(g); }
      this.util.set(quiere, g);
    }
    for (const [k, g] of this.util) g.visible = k === quiere;
  }
  posar(p: Pose) {
    const { r, ras } = postura(p); this.llevar(p.accion, ""); this.articular(r, p.mira, p.pirueta);
    this.cara.pintar(gesto(ras, p.voz, p.golpe ?? 0, p.t, p.semilla ?? 0, [(p.mira?.[0] ?? 0) * 0.5, 0]));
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
  cima(v: THREE.Vector3) { return this.tipo === "gelatina" ? this.cuerpo.localToWorld(v.set(0, 0.7, 0)) : this.cab.localToWorld(v.set(0, 0.2, 0)); }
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
export const crearHeroe = (craft: boolean, h: Hero, elenco?: string): Actor => acabado.tinta ? heroeTinta(h) : new Persona(craft, (elenco && ELENCO[elenco]) || { ...h, audifonos: true });
export const crearCompa = (craft: boolean, tipo: string): Actor | null => {
  if (acabado.tinta) return compaTinta(tipo);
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
  if (acabado.tinta) return crearEstampa(nombre);
  const sp = SPRITES[nombre] ?? SPRITES.estrella, w = sp.r[0].length, h = sp.r.length, u = 1 / Math.max(w, h);
  const celdas: [number, number, string][] = []; sp.r.forEach((f, y) => [...f].forEach((q, x) => { if (q !== ".") celdas.push([x, y, sp.p[q]]); }));
  const geo = craft ? new THREE.BoxGeometry(u, u, u * 1.5) : new RoundedBoxGeometry(u * 1.01, u * 1.01, u * 2, 2, u * 0.13);
  const m = new THREE.InstancedMesh(geo, craft ? new THREE.MeshLambertMaterial() : plastico("#ffffff", 0.24), celdas.length);
  const mx = new THREE.Matrix4(), c = new THREE.Color();
  celdas.forEach(([x, y, col], i) => { mx.setPosition((x - (w - 1) / 2) * u, ((h - 1) / 2 - y) * u, 0); m.setMatrixAt(i, mx); m.setColorAt(i, c.set(col)); });
  m.castShadow = true; const g = new THREE.Group(); g.add(m); return g;
};
