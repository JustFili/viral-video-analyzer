// Poses. Cada acción es una función pura del tiempo: el mismo segundo da siempre la misma postura.
import * as THREE from "three";
import { Expr, Voz, azar, clamp, frena, lerp, resorte, suave } from "./tipos";
import { RASGOS, mezclar } from "./cara";

type V3 = [number, number, number];
/** brazos: giro del hombro y codo; piernas: adelante/atrás, abrir y rodilla; `sq` estira (+1) o aplasta (-1) */
export type Rig = { x: number; y: number; z: number; giro: number; vuelta: number; cad: V3; cab: V3; bI: [number, number, number, number]; bD: [number, number, number, number]; pI: V3; pD: V3; sq: number; cabeza: number; /** estira los brazos, como en caricatura, para alcanzar la cara */ brazo: number };
export const RIG0 = (): Rig => ({ x: 0, y: 0, z: 0, giro: 0, vuelta: 0, cad: [0, 0, 0], cab: [0, 0, 0], bI: [0, 0, -0.1, 0.12], bD: [0, 0, 0.1, 0.12], pI: [0, -0.04, 0], pD: [0, 0.04, 0], sq: 1, cabeza: 1, brazo: 1 });
export const mezclaRig = (a: Rig, b: Rig, k: number): Rig => {
  if (k >= 1) return b; const m = <T extends number[]>(p: T, q: T) => p.map((v, i) => lerp(v, q[i], k)) as T;
  return { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), z: lerp(a.z, b.z, k), giro: lerp(a.giro, b.giro, k), vuelta: lerp(a.vuelta, b.vuelta, k), cad: m(a.cad, b.cad), cab: m(a.cab, b.cab), bI: m(a.bI, b.bI), bD: m(a.bD, b.bD), pI: m(a.pI, b.pI), pD: m(a.pD, b.pD), sq: lerp(a.sq, b.sq, k), cabeza: lerp(a.cabeza, b.cabeza, k), brazo: lerp(a.brazo, b.brazo, k) };
};
/** gestos al hablar: [brazo izquierdo, brazo derecho, ladeo del torso] */
const GESTOS: [Rig["bI"], Rig["bD"], number][] = [
  [[-0.15, 0, -0.14, 0.35], [-0.85, 0.1, 0.34, 1.35], 0.04], [[-0.72, -0.1, -0.16, 1.1], [-0.72, 0.1, 0.16, 1.1], 0], [[-0.85, -0.1, -0.34, 1.35], [-0.15, 0, 0.14, 0.35], -0.04],
  [[-0.35, 0, -0.62, 0.95], [-0.35, 0, 0.62, 0.95], 0], [[-0.1, 0, -0.12, 0.25], [-1.35, 0, 0.12, 0.75], 0.03], [[-0.55, 0.5, 0, 1.45], [-1.05, 0, 0.42, 0.9], -0.03],
];
const HERRAMIENTA: Record<string, string> = { picar: "pico", atacar: "espada", jugar: "control" };
export const herramienta = (accion: string) => HERRAMIENTA[accion] ?? "";

/** `s` segundos continuos, `d` segundos desde que empezó la toma, `e` fuerza de la voz, `g` golpe de énfasis */
export const rigDe = (accion: string, s: number, d: number, e: number, g: number): Rig => {
  const r = RIG0(), sen = Math.sin, cos = Math.cos, aire = sen(s * 2.3);
  r.sq = 1 + aire * 0.01; r.cad = [0, sen(s * 0.9) * 0.05, sen(s * 1.15) * 0.022]; r.cab = [aire * 0.02, sen(s * 1.3) * 0.08, sen(s * 0.8) * 0.045]; r.bI[2] -= aire * 0.025; r.bD[2] += aire * 0.025;
  const paso = (v: number, a: number, rod: number, codo: number) => {
    const w = s * v, q = sen(w), c = cos(w); r.pI = [q * a, -0.03, Math.max(0, c) * rod]; r.pD = [-q * a, 0.03, Math.max(0, -c) * rod];
    r.bI = [-q * a * 0.95, 0, -0.1, codo + Math.max(0, q) * 0.3]; r.bD = [q * a * 0.95, 0, 0.1, codo + Math.max(0, -q) * 0.3]; r.y = Math.abs(c) * 0.1 * a; r.cad[1] = -q * 0.16 * a; r.cab[1] = q * 0.1 * a; r.sq = 1 - (Math.abs(q) - 0.5) * 0.035 * a;
  };
  if (accion === "caminar") { paso(7.4, 0.62, 0.75, 0.35); r.cad[0] = 0.04; r.cad[2] = sen(s * 7.4) * 0.035; }
  else if (accion === "correr") { paso(13, 1.0, 1.35, 1.35); r.cad[0] = 0.22; r.cab[0] = -0.16; }
  else if (accion === "saltar") {
    const T = 0.8, u = (d / T) % 1, agacha = u < 0.2 ? sen((u / 0.2) * Math.PI) : u > 0.86 ? sen(((u - 0.86) / 0.14) * Math.PI) : 0, v = clamp((u - 0.16) / 0.7), alto = u > 0.16 && u < 0.86 ? 4 * v * (1 - v) : 0;
    r.y = alto * 0.95 - agacha * 0.09; r.sq = 1 - agacha * 0.17 + (u > 0.16 && u < 0.4 ? 0.09 * sen(((u - 0.16) / 0.24) * Math.PI) : 0); r.pI = [-0.5 * alto - agacha * 0.55, -0.06, alto * 1.0 + agacha * 1.05]; r.pD = [0.2 * alto - agacha * 0.55, 0.06, alto * 0.5 + agacha * 1.05];
    r.bI = [-agacha * -0.7, 0, -0.25 - alto * 2.1, 0.2 + agacha * 0.4]; r.bD = [agacha * 0.7, 0, 0.25 + alto * 2.1, 0.2 + agacha * 0.4]; r.cad[0] = agacha * 0.22;
  } else if (accion === "hablar") {
    const T = 1.05, k = Math.floor(s / T), u = suave((s / T - k) * 4.2), A = GESTOS[Math.floor(azar(k - 1, 21) * 5.99)], B = GESTOS[Math.floor(azar(k, 21) * 5.99)], on = (i: 0 | 1, j: number) => lerp((A[i] as number[])[j], (B[i] as number[])[j], u), m = 0.05 + e * 0.32;
    r.bI = [on(0, 0) - sen(s * 6.1) * m * 0.5 - g * 0.3, on(0, 1), on(0, 2) - g * 0.18, on(0, 3) + sen(s * 6.9) * m]; r.bD = [on(1, 0) + sen(s * 6.4 + 1) * m * 0.5 - g * 0.3, on(1, 1), on(1, 2) + g * 0.18, on(1, 3) + sen(s * 7.3 + 2) * m];
    r.cad[2] += lerp(A[2], B[2], u); r.cad[0] = 0.03 + g * 0.1; r.cab = [sen(s * 6.6) * 0.035 * (0.4 + e * 2) - g * 0.09, sen(s * 1.6) * 0.12, sen(s * 2.2) * 0.06]; r.y = e * Math.abs(sen(s * 6.6)) * 0.022;
  } else if (accion === "senalar") { const q = 1 + 0.06 * sen(s * 9); r.bD = [-1.35 * q - g * 0.2, 0, 0.95, 0.06]; r.bI = [0.35, 0.9, -0.62, 1.75]; r.cad = [0, 0.12, -0.05]; r.cab = [-0.05, 0.22, 0.05]; r.y = Math.abs(sen(s * 4.5)) * 0.02; }
  else if (accion === "picar" || accion === "atacar") {
    const T = accion === "picar" ? 0.52 : 0.62, u = (s / T) % 1, sube = u < 0.55 ? suave(u / 0.55) : 1 - frena((u - 0.55) / 0.18), giro = accion === "atacar" ? -0.12 : 0.18; r.bD = [-0.55 - sube * 1.9, 0, accion === "atacar" ? 0.15 + sube * 0.5 : 0.08, 0.35 + sube * 0.75]; r.bI = accion === "picar" ? [-0.75 - sube * 1.0, 0.25, 0.12, 0.9] : [-0.35, 0, -0.5, 0.9];
    r.giro = accion === "picar" ? -0.85 : -0.6; r.cad = [0.2 - sube * 0.26, accion === "atacar" ? giro - sube * 0.5 : giro - sube * giro * 1.9, 0]; r.cab[1] = 0.45; r.pI = [-0.32, -0.08, 0.35]; r.pD = [0.3, 0.08, 0.12]; r.sq = 1 - (u > 0.55 && u < 0.8 ? 0.05 : 0); r.cab[0] = 0.1 - sube * 0.1;
  } else if (accion === "celebrar") { const w = s * 6.2, q = Math.abs(sen(w)); r.y = q * 0.36; r.sq = 1 + (q - 0.4) * 0.12; r.bI = [0, 0, -2.55 + sen(w * 2) * 0.22, 0.25 + (1 - q) * 0.7]; r.bD = [0, 0, 2.55 - sen(w * 2) * 0.22, 0.25 + (1 - q) * 0.7]; r.pI = [0, -0.12 - q * 0.22, (1 - q) * 0.4]; r.pD = [0, 0.12 + q * 0.22, (1 - q) * 0.4]; r.cab = [-0.14, 0, sen(w) * 0.1]; }
  else if (accion === "asustado") { const q = sen(s * 44) * 0.018, sal = 1 - resorte(d, 16, 7); r.x = q; r.y = Math.max(0, sal) * 0.5; r.bI = [-2.35, 0, -0.18, 1.35 + q * 4]; r.bD = [-2.35, 0, 0.18, 1.35 - q * 4]; r.cad = [-0.13, 0, q * 1.5]; r.cab = [0.06, q * 3, 0]; r.pI = [-0.22, 0.05, 0.5]; r.pD = [-0.22, -0.05, 0.5]; r.sq = 0.96 + Math.max(0, sal) * 0.12; }
  else if (accion === "pensar") { r.bD = [-1.18, -0.5, 0, 2.05 + sen(s * 4) * 0.05]; r.bI = [-0.62, 0.95, 0, 1.55]; r.cab = [-0.1, 0.22 + sen(s * 0.9) * 0.1, 0.13]; r.cad[2] = -0.04; r.pD = [-0.12 - Math.max(0, sen(s * 7)) * 0.1, 0.06, 0.12]; }
  else if (accion === "bailar") {
    const w = s * 7.2, k = Math.floor(s / 1.75) % 4, q = sen(w), h = Math.abs(cos(w)); r.y = h * 0.09; r.sq = 1 + (h - 0.5) * 0.06; r.cad[2] = q * 0.13; r.cab = [0.04, q * 0.12, -q * 0.12]; r.pI = [-0.1, -0.08 - Math.max(0, q) * 0.3, Math.max(0, q) * 0.6]; r.pD = [-0.1, 0.08 + Math.max(0, -q) * 0.3, Math.max(0, -q) * 0.6];
    if (k === 0) { r.bI = [-0.4, 0, -1.3 - q * 0.8, 0.8]; r.bD = [-0.4, 0, 1.3 - q * 0.8, 0.8]; } else if (k === 1) { r.bD = [-0.3, 0, 2.45 + q * 0.25, 0]; r.bI = [0.35, 0.9, -0.62, 1.75]; r.cad[1] = 0.25; } else if (k === 2) { r.bI = [-1.35 + q * 0.45, 0.4, 0, 1.4]; r.bD = [-1.35 - q * 0.45, -0.4, 0, 1.4]; r.giro = q * 0.35; } else { r.bI = [-2.3 + q * 0.5, 0, -0.45, 0.8]; r.bD = [-2.3 - q * 0.5, 0, 0.45, 0.8]; r.giro = suave((s / 1.75) % 1) * Math.PI * 2; }
  } else if (accion === "caer") {
    const T = 0.62, u = clamp(d / T), en = d >= T, q = en ? resorte(d - T, 15, 6) : 0; r.y = en ? 0 : 6.5 * (1 - u * u); r.sq = en ? 0.55 + 0.45 * q : 1.08; const m = en ? 1 - clamp((d - T) / 0.5) : 1;
    r.bI = [0, 0, lerp(-0.35, -2.4 + sen(s * 26) * 0.45, m), 0.35]; r.bD = [0, 0, lerp(0.35, 2.4 + cos(s * 26) * 0.45, m), 0.35]; r.pI = [sen(s * 22) * 0.5 * m - (1 - m) * 0.1, -0.12, 0.5 * m]; r.pD = [-sen(s * 22) * 0.5 * m - (1 - m) * 0.1, 0.12, 0.5 * m]; r.cab = [en ? 0.2 * m : -0.2, en ? sen(s * 24) * 0.16 * m : 0, 0];
  } else if (accion === "volar") { r.y = 0.8 + sen(s * 2.7) * 0.16; r.cad = [0.62, sen(s * 1.7) * 0.12, sen(s * 1.9) * 0.14]; r.bD = [-2.95, 0, 0.1, 0]; r.bI = [0.35, 0, -0.3, 0.3]; r.pI = [0.55 + sen(s * 7) * 0.08, 0, 0.25]; r.pD = [0.3 - sen(s * 7) * 0.08, 0, 0.55]; r.cab = [-0.55, 0, 0]; }
  else if (accion === "mostrar") { const q = resorte(d - 0.1, 13, 6); r.bI = [-3.0 * q, 0, -0.14, 0.04]; r.bD = [-3.0 * q, 0, 0.14, 0.04]; r.y = 0.05 * q + Math.abs(sen(s * 3)) * 0.02; r.sq = 0.94 + q * 0.08; r.cab = [-0.2 * q, 0, sen(s * 1.4) * 0.04]; r.pI = [0, -0.12, 0]; r.pD = [0, 0.12, 0]; }
  else if (accion === "encoger") { const q = Math.max(0, resorte(d - 0.05, 12, 6)) * (0.88 + 0.12 * sen(s * 3)); r.bI = [-0.45 * q, 0, -0.62 * q, 1.75 * q]; r.bD = [-0.45 * q, 0, 0.62 * q, 1.75 * q]; r.sq = 1 + q * 0.035; r.cab = [0.02, sen(s * 1.5) * 0.1, 0.2 * q]; r.y = q * 0.015; }
  else if (accion === "reir") { const w = s * 15, j = Math.abs(sen(w * 0.5)); r.cad = [-0.12 + sen(s * 2.1) * 0.22, 0, 0]; r.cab = [-0.24 + j * 0.1, 0, sen(s * 2.6) * 0.12]; r.bI = [-0.75, 0.85, 0, 1.5]; r.bD = sen(s * 1.3) > 0.2 ? [-0.5 - j * 0.5, 0, 0.2, 0.9] : [-0.75, -0.85, 0, 1.5]; r.y = j * 0.035; r.sq = 1 - j * 0.03; r.pI = [-0.12, -0.06, 0.22]; r.pD = [-0.12, 0.06, 0.22]; }
  else if (accion === "llorar") { const q = sen(s * 13) * 0.03; r.cad = [0.14 + q, 0, 0]; r.cab = [0.1 + q, sen(s * 1.7) * 0.1, 0]; r.bI = [-1.85, 0.62, 0, 1.75 + q * 3]; r.bD = [-1.85, -0.62, 0, 1.75 - q * 3]; r.sq = 0.97 + q * 0.5; r.pI = [-0.1, 0.03, 0.2]; r.pD = [-0.1, -0.03, 0.2]; }
  else if (accion === "desmayo") { const m = clamp(d / 0.55), k = clamp((d - 0.55) / 0.42), cae = k * k, bote = d > 0.97 ? Math.exp(-(d - 0.97) * 7) * Math.abs(sen((d - 0.97) * 15)) * 0.16 : 0; r.cad = [0, 0, sen(d * 13) * 0.12 * m * (1 - k)]; r.cab = [-0.1 * m, sen(d * 11) * 0.3 * (1 - k), 0]; r.vuelta = -cae * Math.PI * 0.5 + bote; r.y = cae * 0.2 + bote; r.bI = [0, 0, -0.25 - cae * 1.1, 0.1]; r.bD = [0, 0, 0.25 + cae * 1.1, 0.1]; r.pI = [0, -0.05 - cae * 0.16, d > 1.1 ? Math.max(0, sen((d - 1.1) * 18)) * 0.3 * Math.exp(-(d - 1.1) * 2) : 0]; r.pD = [0, 0.05 + cae * 0.16, 0]; }
  else if (accion === "facepalm") { const q = clamp(resorte(d - 0.08, 11, 8), 0, 1.1); r.brazo = 1 + 0.25 * q; r.bD = [-1.88 * q, 0.14 * q, -0.67 * q, 0.69 * q]; r.bI = [0.1, 0.4, -0.2, 0.5]; r.cab = [0.2 * q, sen(s * 5) * 0.12 * clamp(d - 0.5), 0]; r.cad = [0.1 * q, 0, 0]; }
  else if (accion === "explotar") { const q = clamp((d - 0.35) / 0.18), v = resorte(d - 0.35, 14, 5); r.cabeza = 1 + (1 - q) * clamp(d / 0.35) * 0.22 + Math.max(0, v) * 0.08; r.cab = [-0.14 * q, sen(s * 40) * 0.05 * (1 - clamp(d - 0.5)), 0]; r.bI = [lerp(-2.4, -1.7, q), 0, lerp(-0.1, -1.35, v), lerp(1.7, 0.25, q)]; r.bD = [lerp(-2.4, -1.7, q), 0, lerp(0.1, 1.35, v), lerp(1.7, 0.25, q)]; r.sq = 1 - (1 - q) * clamp(d / 0.35) * 0.08; r.y = Math.max(0, v - 1) * 0.2; }
  else if (accion === "jugar") { const k = sen(s * 17), e2 = sen(s * 1.4); r.bI = [-0.85 + k * 0.03, 0.42, 0, 1.0]; r.bD = [-0.85 - k * 0.03, -0.42, 0, 1.0]; r.cad = [0.14, 0, e2 * 0.12]; r.cab = [0.12, 0, e2 * 0.12]; r.pI = [-0.2, -0.1, 0.35]; r.pD = [-0.2, 0.1, 0.35]; r.y = Math.abs(sen(s * 4.2)) * 0.015; }
  else if (accion === "acechar") { const q = sen(s * 2.2) * 0.08; r.bI = [-1.45 + q, 0, 0.06, 0.18]; r.bD = [-1.38 - q, 0, -0.06, 0.24]; r.cad = [0.14, q, q * 0.8]; r.cab = [-0.06, 0, 0.16 + q]; r.pI = [sen(s * 4) * 0.22, 0, 0.12]; r.pD = [-sen(s * 4) * 0.22, 0, 0.12]; }
  else if (accion === "escuchar") { r.bI = [-0.62, 0.9, 0, 1.5]; r.bD = [-0.62, -0.9, 0, 1.5]; r.cab = [Math.max(0, sen(s * 5)) * 0.1, sen(s * 0.9) * 0.1, 0.06]; }
  else if (accion === "brinco") { const a = sen(clamp(d) * Math.PI); r.pI = [-0.95 * a, -0.05, 0.75 * a]; r.pD = [0.75 * a, 0.05, 0.45 * a]; r.bI = [-0.9 * a, 0, -0.35 - a * 1.3, 0.5]; r.bD = [0.3 * a, 0, 0.35 + a * 1.3, 0.5]; r.cad[0] = 0.16; r.cab[0] = -0.12; r.sq = 1 + 0.07 * sen(clamp(d * 3) * Math.PI); } // en el aire, `d` va de 0 a 1
  return r;
};

export type Pose = {
  t: number; accion: string; expr: Expr; voz: Voz;
  /** segundos desde que empezó la toma, énfasis (0 a 1) y hacia dónde mira */
  d?: number; golpe?: number; mira?: [number, number]; semilla?: number;
  /** de dónde viene, para fundir gestos en vez de saltar; `k` va de 0 a 1 */
  antes?: { accion: string; expr: Expr; d: number; k: number };
  /** maroma: vueltas completas sobre el centro del cuerpo */
  pirueta?: number;
};
/** postura y cara de este instante, ya fundidas con las de la toma anterior */
export const postura = ({ t, accion, expr, voz, d = 9, golpe = 0, semilla = 0, antes }: Pose) => {
  const s = t + semilla * 1.7; let r = rigDe(accion, s, d, voz.fuerza, golpe), ras = RASGOS[expr] ?? RASGOS.neutral;
  if (antes && antes.k < 1) { r = mezclaRig(rigDe(antes.accion, s, antes.d, voz.fuerza, 0), r, suave(antes.k)); ras = mezclar(RASGOS[antes.expr] ?? RASGOS.neutral, ras, suave(antes.k * 1.4)); }
  return { r, ras };
};

/** hombro o cadera con su articulación a la mitad */
export type Miembro = { raiz: THREE.Group; medio: THREE.Group; punta: THREE.Group };
export const pivote = (x: number, y: number, z: number, ...hijos: THREE.Object3D[]) => { const g = new THREE.Group(); g.position.set(x, y, z); hijos.forEach((h) => g.add(h)); return g; };
/** Esqueleto que comparten el muñeco de bloques y el personaje de tinta: cada uno le pone su propio cuerpo encima. */
export abstract class Articulado {
  root = new THREE.Group(); protected todo = new THREE.Group(); protected L = 0.58;
  protected cuerpo!: THREE.Group; protected cabeza!: THREE.Group; protected bI!: Miembro; protected bD!: Miembro; protected pI!: Miembro; protected pD!: Miembro;
  protected articular(r: Rig, mira: [number, number] = [0, 0], pirueta = 0) {
    const { L, todo, cuerpo: c, cabeza: k } = this, junta = (m: Miembro, rx: number, ry: number, rz: number, doble: number) => { m.raiz.rotation.set(rx, ry, rz); m.medio.rotation.x = doble; };
    // al doblar las rodillas el cuerpo baja, así los pies no flotan ni se hunden
    const baja = (q: Rig["pI"]) => L - (L / 2) * (Math.cos(q[0]) * Math.cos(q[1]) + Math.cos(q[0] + q[2]) * Math.cos(q[1])), hunde = Math.min(baja(r.pI), baja(r.pD));
    todo.position.set(r.x, r.y - (r.vuelta ? 0 : hunde), r.z); todo.rotation.set(r.vuelta, r.giro, 0);
    if (pirueta) { const a = pirueta * Math.PI * 2, m = 0.95; todo.rotation.x += a; todo.position.y += m - m * Math.cos(a); todo.position.z -= m * Math.sin(a); }
    const q = r.sq; todo.scale.set(1 / Math.sqrt(q), q, 1 / Math.sqrt(q));
    c.position.set(0, L, 0); c.rotation.set(...r.cad); k.rotation.set(r.cab[0] + mira[1] * 0.35, r.cab[1] + mira[0] * 0.75, r.cab[2]); k.scale.setScalar(r.cabeza);
    junta(this.bI, r.bI[0], r.bI[1], r.bI[2], -r.bI[3]); junta(this.bD, r.bD[0], r.bD[1], r.bD[2], -r.bD[3]); this.bD.raiz.scale.y = this.bI.raiz.scale.y = r.brazo; junta(this.pI, r.pI[0], 0, r.pI[1], r.pI[2]); junta(this.pD, r.pD[0], 0, r.pD[1], r.pD[2]);
  }
}
