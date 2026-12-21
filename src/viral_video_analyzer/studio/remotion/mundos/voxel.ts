// Mundo de cubos: atlas de texturas 16x16 pintado por código (sin assets ajenos) y mallado con caras ocultas + AO por vértice.
import * as THREE from "three";
import { azar } from "./tipos";

type Px = (x: number, y: number) => string;
const N = 16;
const tono = (hex: string, k: number) => { const c = new THREE.Color(hex).convertLinearToSRGB(); const f = (v: number) => Math.round(Math.max(0, Math.min(1, v * k)) * 255); return `rgb(${f(c.r)},${f(c.g)},${f(c.b)})`; };
const grano = (hex: string, v: number, s: number): Px => (x, y) => tono(hex, 1 - v / 2 + azar(x + s * 31, y + s * 17) * v);
const mena = (gema: string, s: number): Px => (x, y) => {
  const cx = x >> 2, cy = y >> 2;
  return azar(cx + s, cy * 3 + s) > 0.68 && (x % 4) + (y % 4) > 1 && (x % 4) + (y % 4) < 6 ? tono(gema, 0.8 + azar(x, y + s) * 0.45) : grano("#83868c", 0.28, 3)(x, y);
};
const ladrillo = (hex: string, junta: string, w: number, h: number, s: number): Px => (x, y) => {
  const fila = Math.floor(y / h), dx = (x + (fila % 2) * (w / 2)) % w;
  return y % h === 0 || dx === 0 ? tono(junta, 0.92 + azar(x, y) * 0.16) : tono(hex, 0.86 + azar(Math.floor((x + (fila % 2) * (w / 2)) / w), fila + s) * 0.18 + azar(x + s, y) * 0.1);
};
const TIERRA = grano("#8a5f3e", 0.34, 1), PASTO = grano("#6cbd45", 0.3, 2), NIEVE = grano("#f3f8ff", 0.07, 5);
const borde = (arriba: Px): Px => (x, y) => (y < 3 + Math.floor(azar(x, 9) * 3) ? arriba(x, y) : TIERRA(x, y));
const LOSETAS: Record<string, Px> = {
  tierra: TIERRA, pastoTop: PASTO, pastoLado: borde(PASTO), nieve: NIEVE, nieveLado: borde(NIEVE),
  piedra: grano("#83868c", 0.28, 3),
  adoquin: ladrillo("#8e9198", "#5d6067", 6, 4, 2),
  arena: grano("#ecd9a0", 0.16, 6), arenisca: (x, y) => tono("#dcc383", (y % 5 === 0 ? 0.84 : 0.97) + azar(x, y) * 0.08),
  troncoLado: (x, y) => tono("#7a5834", (x % 4 === 0 ? 0.7 : 0.95) + azar(x, y >> 2) * 0.2),
  troncoTop: (x, y) => { const r = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); return tono(r > 6.6 ? "#6b4c2c" : "#c39a62", 0.86 + (Math.floor(r) % 2) * 0.17); },
  hojas: (x, y) => tono("#3f9a36", azar(x, y + 40) > 0.78 ? 0.55 : 0.8 + azar(x + 4, y) * 0.45),
  cerezo: (x, y) => tono("#f59ac0", azar(x, y + 40) > 0.8 ? 0.72 : 0.88 + azar(x + 4, y) * 0.24),
  tablas: (x, y) => tono("#bb8d54", (y % 4 === 3 ? 0.68 : 0.95) * ((x + (y >> 2) * 5) % 16 === 0 ? 0.76 : 1) + azar(x >> 1, y) * 0.1),
  tablasOsc: (x, y) => tono("#74502f", (y % 4 === 3 ? 0.68 : 0.95) + azar(x >> 1, y) * 0.12),
  ladrillo: ladrillo("#b5533f", "#d8c4b4", 8, 4, 4),
  roca: (x, y) => tono("#8c2f2f", azar(x >> 1, y >> 1) > 0.7 ? 0.62 : 0.85 + azar(x, y) * 0.35),
  obsidiana: grano("#33254f", 0.5, 8),
  diamante: mena("#4ff0e4", 11), oro: mena("#ffd83d", 23), rubi: mena("#ff4a55", 37),
  lava: (x, y) => { const v = azar(x >> 1, y >> 1) * 0.6 + azar(x, y) * 0.4; return v > 0.62 ? "#ffd44a" : v > 0.32 ? "#ff8a1f" : "#e8480c"; },
  brillo: (x, y) => tono("#ffe08a", x % 8 === 0 || y % 8 === 0 ? 0.72 : 0.95 + azar(x, y) * 0.1),
  agua: (x, y) => tono("#3b86e8", 0.92 + ((x + y * 2 + Math.floor(azar(y, 1) * 6)) % 9 === 0 ? 0.22 : azar(x, y) * 0.08)),
  vidrio: (x, y) => (x === 0 || y === 0 || x === 15 || y === 15 ? "#e9f6ff" : (x - y + 16) % 11 < 2 ? "#d3efff" : "#8fcdf0"),
  lanaRoja: grano("#d84343", 0.12, 12), lanaAzul: grano("#3f73dd", 0.12, 13), lanaAma: grano("#f7c531", 0.12, 14), lanaMor: grano("#9a4fd6", 0.12, 15), lanaBla: grano("#eef0f3", 0.08, 16),
  libros: (x, y) => (y % 8 === 0 || y % 8 === 7 ? tono("#a87b45", 0.95) : x % 3 === 0 ? "#3a2a1c" : ["#c8453b", "#3d6fc2", "#4c9a4a", "#e0b13c"][Math.floor(azar(Math.floor(x / 3), y >> 3) * 4)]),
};
/** bloque -> [arriba, lados, abajo] */
const BLOQUES: Record<string, [string, string, string]> = {
  pasto: ["pastoTop", "pastoLado", "tierra"], nevado: ["nieve", "nieveLado", "tierra"], tronco: ["troncoTop", "troncoLado", "troncoTop"],
  libros: ["tablas", "libros", "tablas"],
};
export const LUMINOSOS = new Set(["lava", "brillo"]);
const NOMBRES = Object.keys(LOSETAS), COL = 8, FIL = Math.ceil(NOMBRES.length / COL);

let atlas: THREE.CanvasTexture | null = null;
const lienzo = (w: number, h: number) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return [c, c.getContext("2d")!] as const; };
export const pixelar = (c: HTMLCanvasElement) => {
  const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; return t;
};
const getAtlas = () => {
  if (atlas) return atlas;
  const [c, g] = lienzo(COL * N, FIL * N);
  NOMBRES.forEach((n, i) => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { g.fillStyle = LOSETAS[n](x, y); g.fillRect((i % COL) * N + x, Math.floor(i / COL) * N + y, 1, 1); } });
  return (atlas = pixelar(c));
};

const CARAS: { d: number[]; c: number[][] }[] = [
  { d: [1, 0, 0], c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] }, { d: [-1, 0, 0], c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { d: [0, 1, 0], c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] }, { d: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { d: [0, 0, 1], c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] }, { d: [0, 0, -1], c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
];
const UV = [[0, 0], [1, 0], [1, 1], [0, 1]], AO = [0.46, 0.66, 0.84, 1];

/** El bloque (x,y,z) queda centrado en x,z y su cara superior en y+1. */
export class Voxeles {
  private m = new Map<string, string>();
  set(x: number, y: number, z: number, b: string) { this.m.set(`${x},${y},${z}`, b); }
  quitar(x: number, y: number, z: number) { this.m.delete(`${x},${y},${z}`); }
  get(x: number, y: number, z: number) { return this.m.get(`${x},${y},${z}`); }
  caja(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, b: string) {
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) this.set(x, y, z, b);
  }
  arbol(x: number, y: number, z: number, h = 5, hoja = "hojas") {
    for (let dy = h - 3; dy <= h + 1; dy++) { const r = dy >= h ? 1 : 2; for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) if (!(Math.abs(dx) === r && Math.abs(dz) === r && (r === 1 ? dy > h : azar(x + dx, z + dz + dy) > 0.4))) this.set(x + dx, y + dy, z + dz, hoja); }
    for (let i = 0; i < h; i++) this.set(x, y + i, z, "tronco");
  }
  private solido(x: number, y: number, z: number) { const b = this.get(x, y, z); return !!b && b !== "agua"; }
  malla(): THREE.Group {
    const g = new THREE.Group(), map = getAtlas();
    const capas = {
      solido: { mat: new THREE.MeshLambertMaterial({ map, vertexColors: true }) as THREE.Material, ok: (b: string) => b !== "agua" && !LUMINOSOS.has(b) },
      luz: { mat: new THREE.MeshBasicMaterial({ map, color: new THREE.Color(1.7, 1.5, 1.3) }) as THREE.Material, ok: (b: string) => LUMINOSOS.has(b) },
      agua: { mat: new THREE.MeshLambertMaterial({ map, transparent: true, opacity: 0.8 }) as THREE.Material, ok: (b: string) => b === "agua" },
    };
    for (const [nombre, { mat, ok }] of Object.entries(capas)) {
      const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
      for (const [k, b] of this.m) {
        if (!ok(b)) continue;
        const [x, y, z] = k.split(",").map(Number), cara = BLOQUES[b] ?? [b, b, b];
        CARAS.forEach(({ d, c }, fi) => {
          const v = this.get(x + d[0], y + d[1], z + d[2]);
          if (v && (v !== "agua" || b === "agua")) return;
          const i0 = pos.length / 3, li = NOMBRES.indexOf(cara[fi === 2 ? 0 : fi === 3 ? 2 : 1]);
          const eje = d.findIndex((q) => q !== 0), t1 = (eje + 1) % 3, t2 = (eje + 2) % 3;
          const ao = c.map((q) => {
            const p = [x + d[0], y + d[1], z + d[2]], s1 = [...p], s2 = [...p], s3 = [...p];
            const o1 = q[t1] ? 1 : -1, o2 = q[t2] ? 1 : -1; s1[t1] += o1; s2[t2] += o2; s3[t1] += o1; s3[t2] += o2;
            const a = this.solido(s1[0], s1[1], s1[2]), e = this.solido(s2[0], s2[1], s2[2]), f = this.solido(s3[0], s3[1], s3[2]);
            return a && e ? 0 : 3 - (+a + +e + +f);
          });
          const baja = b === "agua" && fi === 2 ? 0.15 : 0, var_ = 0.95 + azar(x + y * 7, z) * 0.1;
          c.forEach((q, i) => {
            pos.push(x + q[0] - 0.5, y + q[1] - (q[1] ? baja : 0), z + q[2] - 0.5); nor.push(d[0], d[1], d[2]);
            uv.push(((li % COL) + 0.01 + UV[i][0] * 0.98) / COL, 1 - (Math.floor(li / COL) + 1 - 0.01 - UV[i][1] * 0.98) / FIL);
            const l = AO[ao[i]] * var_; col.push(l, l, l);
          });
          if (ao[0] + ao[2] < ao[1] + ao[3]) idx.push(i0 + 1, i0 + 2, i0 + 3, i0 + 1, i0 + 3, i0); else idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
        });
      }
      if (!pos.length) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx);
      const me = new THREE.Mesh(geo, mat); me.castShadow = nombre === "solido"; me.receiveShadow = nombre !== "luz"; g.add(me);
    }
    return g;
  }
}
export { lienzo, tono };
