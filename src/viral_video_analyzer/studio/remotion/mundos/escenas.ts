// Escenarios. El corredor |x| <= 2 queda libre: por ahí camina el personaje y se mueve la cámara (que mira hacia -z).
import * as THREE from "three";
import { FPS, Shot, acabado, azar, clamp, lerp, ruido, suave } from "./tipos";
import { Voxeles } from "./voxel";
import { bloque, brilloso, plastico, solido } from "./kit";
import { SIN_LINEA, TINTA } from "./contorno";
import { planoSprite, texSprite } from "./fx";

export type Luz = { arriba: string; abajo: string; sol: string; solI: number; hemi: [string, string, number]; niebla: [number, number]; dir?: number[]; contra?: string; astro?: "sol" | "luna"; estrellas?: boolean };
export type Escena = { g: THREE.Group; luz: Luz; interior?: boolean; anim?: (t: number) => void };
const DIA: Luz = { arriba: "#3f8fea", abajo: "#c4e6ff", sol: "#fff1d0", solI: 3.4, hemi: ["#cfe6ff", "#8a8f6a", 1.7], niebla: [26, 85], astro: "sol" };
const NOCHE: Luz = { arriba: "#0c1440", abajo: "#38478f", sol: "#a9c0ff", solI: 1.9, hemi: ["#7d92e6", "#38406a", 1.5], niebla: [16, 60], astro: "luna", estrellas: true };
const punto = (g: THREE.Group, x: number, y: number, z: number, c: string, i = 14, d = 11) => { const l = new THREE.PointLight(c, i, d, 1.6); l.position.set(x, y, z); g.add(l); };
/** nube esponjosa a pluma: globos con borde y panza sombreada */
const NUBE: [number, number, number][][] = [[[92, 150, 62], [178, 104, 84], [276, 84, 72], [352, 132, 66], [424, 160, 52], [232, 166, 70]], [[80, 158, 52], [156, 118, 68], [250, 96, 90], [346, 126, 70], [430, 158, 54], [300, 168, 64]], [[96, 146, 66], [196, 96, 78], [306, 118, 88], [406, 154, 60], [250, 170, 66]]];
const cacheNube = new Map<string, THREE.Texture>();
const texNube = (n: number, color: string) => {
  const hit = cacheNube.get(n + color); if (hit) return hit;
  const c = document.createElement("canvas"); c.width = 512; c.height = 256; const g = c.getContext("2d")!, q = NUBE[n % 3], base = q.filter(([, y, r]) => y + r > 208).map(([x, y, r]) => [x, Math.sqrt(r * r - (208 - y) ** 2)]), x0 = Math.min(...base.map(([x, m]) => x - m)), x1 = Math.max(...base.map(([x, m]) => x + m));
  const forma = (k: number) => { const s = new Path2D(); for (const [x, y, r] of q) { s.moveTo(x + r + k, y); s.arc(x, y, r + k, 0, 7); } s.rect(x0 - k, 150, x1 - x0 + 2 * k, 58 + k); return s; }, corta = (y: number, f: () => void) => { g.save(); g.beginPath(); g.rect(0, 0, 512, y); g.clip(); f(); g.restore(); };
  corta(214, () => { g.fillStyle = TINTA; g.fill(forma(6)); }); corta(208, () => { const s = forma(0); g.clip(s); g.fillStyle = "#c3d6f3"; g.fill(s); g.translate(7, -17); g.fillStyle = color; g.fill(s); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; cacheNube.set(n + color, t); return t;
};
const nubesTinta = (g: THREE.Group, y: number, color: string) => {
  const h = new THREE.Group(), mat = [0, 1, 2].map((i) => new THREE.MeshBasicMaterial({ map: texNube(i, color), transparent: true, depthWrite: false, fog: false }));
  for (let i = 0; i < 15; i++) { const w = 9 + azar(i, 1) * 9, m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 2), mat[i % 3]); m.position.set(((i + azar(i, 3)) / 15 - 0.5) * 92, y - 1 + azar(i, 4) * 13, -34 - ((i * 7) % 15) * 1.9); m.renderOrder = -5 + m.position.z / 100; if (azar(i, 6) > 0.5) m.scale.x = -1; (m.material as THREE.MeshBasicMaterial).side = THREE.DoubleSide; h.add(m); }
  g.add(h); return (t: number) => { h.position.x = t * 0.5; };
};
const nubes = (g: THREE.Group, y: number, color: string, redonda: boolean) => {
  if (acabado.tinta) return nubesTinta(g, y, color);
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.92, fog: false }), h = new THREE.Group();
  for (let i = 0; i < 16; i++) { const w = 4 + azar(i, 1) * 7, d = 3 + azar(i, 2) * 4; const m = new THREE.Mesh(redonda ? bloque(w, 1.6, d, 3, 0.7) : new THREE.BoxGeometry(w, 1, d), mat); m.position.set((azar(i, 3) - 0.5) * 80, y + azar(i, 4) * 7, -26 - azar(i, 5) * 34); h.add(m); }
  g.add(h); return (t: number) => { h.position.x = t * 0.5; };
};

// ------------------------------------------------------------------ cubos
const terreno = (v: Voxeles, top: string, sub: string, amp = 7, semilla = 0) => {
  const H = new Map<string, number>(); const alt = (x: number, z: number) => H.get(`${x},${z}`) ?? 0;
  for (let x = -24; x <= 24; x++) for (let z = -38; z <= 20; z++) {
    const lejos = Math.max(suave((Math.abs(x) - 4) / 14), suave((-z - 9) / 18));
    const h = Math.round(lejos * (ruido(x / 7 + semilla, z / 7) * amp + ruido(x / 3, z / 3 + semilla) * 1.6)); H.set(`${x},${z}`, h);
    v.set(x, h - 1, z, top); v.caja(x, h - 4, z, x, h - 2, z, sub);
  }
  return alt;
};
const casita = (v: Voxeles, x: number, z: number, muro: string, techo: string) => {
  v.caja(x - 2, 0, z - 2, x + 2, 3, z + 2, muro); v.caja(x - 1, 0, z - 1, x + 1, 3, z + 1, "tablas");
  for (const dx of [-2, 2]) for (const dz of [-2, 2]) v.caja(x + dx, 0, z + dz, x + dx, 3, z + dz, "tronco");
  for (let i = 0; i < 4; i++) v.caja(x - 3 + i, 4 + i, z - 3, x + 3 - i, 4 + i, z + 3, techo);
  const lado = x > 0 ? x - 2 : x + 2; v.caja(lado, 0, z, lado, 1, z, "tablasOsc"); v.set(lado, 2, z - 1, "brillo"); v.set(x, 2, z + 2, "brillo"); v.set(x - 1, 2, z + 2, "vidrio"); v.set(x + 1, 2, z + 2, "vidrio"); v.caja(x, 0, z + 2, x, 1, z + 2, "tablasOsc");
};
const CRAFT: Record<string, () => Escena> = {
  pradera: () => {
    const v = new Voxeles(), g = new THREE.Group(), a = terreno(v, "pasto", "tierra");
    [[-6, -5], [6, -8], [-9, 1], [9, 0], [-5, -14], [5, -17], [12, -13], [-13, -11], [6, 7], [-7, 9]].forEach(([x, z], i) => v.arbol(x, a(x, z), z, 5 + (i % 2), i % 4 === 1 ? "cerezo" : "hojas"));
    for (let i = 0; i < 46; i++) { const x = Math.round((azar(i, 1) - 0.5) * 22), z = Math.round(-14 + azar(i, 2) * 28); if (Math.abs(x) > 2 && !v.get(x, a(x, z), z)) flor(g, x, a(x, z), z, i); }
    g.add(v.malla()); return { g, luz: DIA, anim: nubes(g, 17, "#ffffff", false) };
  },
  aldea: () => {
    const v = new Voxeles(), g = new THREE.Group(), a = terreno(v, "pasto", "tierra", 6, 5);
    v.caja(-1, -1, -20, 1, -1, 20, "adoquin"); for (let z = -20; z < 20; z++) if (azar(z, 3) > 0.5) v.set(azar(z, 4) > 0.5 ? 2 : -2, -1, z, "adoquin");
    casita(v, -6, -3, "adoquin", "tablasOsc"); casita(v, 6, -6, "lanaBla", "ladrillo"); casita(v, -6, -13, "ladrillo", "tablasOsc"); casita(v, 6, 4, "arenisca", "lanaAzul"); casita(v, -6, 8, "tablas", "ladrillo");
    v.caja(-2, 0, -16, 2, 0, -12, "adoquin"); v.caja(-1, 0, -15, 1, 0, -13, "agua"); v.arbol(6, a(6, -14), -14, 6);
    for (const [x, z] of [[3, -1], [-3, -8], [3, -11]]) { v.caja(x, 0, z, x, 2, z, "tronco"); v.set(x, 3, z, "brillo"); }
    g.add(v.malla()); return { g, luz: { ...DIA, arriba: "#4a7fd4", abajo: "#ffdcae", sol: "#ffdca0", solI: 3.5 }, anim: nubes(g, 17, "#fff4e4", false) };
  },
  cueva: () => {
    const v = new Voxeles(), g = new THREE.Group();
    for (let x = -11; x <= 11; x++) for (let z = -20; z <= 20; z++) {
      const w = 4 + ruido(z / 4, x > 0 ? 9 : 2) * 3.2, techo = 5 + Math.round(ruido(x / 3, z / 3) * 2);
      for (let y = -2; y <= 9; y++) {
        const abierto = y >= 0 && y < techo && Math.abs(x) < w - y * 0.28 && z > -15 + ruido(x / 2, y) * 3;
        if (!abierto) { const q = azar(x * 3 + y, z * 5 + y); v.set(x, y, z, q > 0.975 ? "diamante" : q > 0.95 ? "oro" : q > 0.93 ? "rubi" : q > 0.7 ? "adoquin" : "piedra"); }
      }
    }
    v.caja(3, -1, -9, 5, -1, -6, "lava"); v.caja(-5, -1, -12, -4, -1, -9, "lava");
    for (const [x, y, z] of [[-4, 2, -3], [4, 2, 0], [-4, 2, 6], [2, 3, -13]]) { v.set(x, y, z, "brillo"); punto(g, x * 0.75, y + 0.3, z + 0.6, "#ffd29a", 20, 13); }
    punto(g, 4, 1, -7, "#ff6a1f", 20, 9); g.add(v.malla());
    return { g, luz: { arriba: "#15121c", abajo: "#15121c", sol: "#ffe6c4", solI: 1.15, hemi: ["#8b93b8", "#4a3a3a", 1.5], niebla: [14, 38], dir: [2, 6, 9] } };
  },
  infierno: () => {
    const v = new Voxeles(), g = new THREE.Group(), a = terreno(v, "roca", "roca", 9, 11);
    for (let x = -24; x <= 24; x++) for (let z = -38; z <= 20; z++) if (Math.abs(x) > 3 && a(x, z) <= 1 && ruido(x / 4 + 3, z / 4) > 0.42) { for (let y = -1; y <= a(x, z); y++) v.quitar(x, y, z); v.set(x, -1, z, "lava"); }
    for (const [x, z] of [[-6, -7], [7, -11], [-10, -15], [5, 4], [12, -4]]) { const h = 5 + Math.floor(azar(x, z) * 6); v.caja(x, -1, z, x + 1, h, z + 1, "obsidiana"); v.set(x, h + 1, z, "brillo"); }
    punto(g, -5, 1.5, -4, "#ff8a4a", 20, 14); punto(g, 5, 1.5, 1, "#ff8a4a", 20, 14); g.add(v.malla());
    return { g, luz: { arriba: "#3a0d12", abajo: "#b23a1c", sol: "#ffe0c4", solI: 2.6, hemi: ["#ffc4a8", "#7a3a2c", 1.5], niebla: [12, 55] } };
  },
  nieve: () => {
    const v = new Voxeles(), g = new THREE.Group(), a = terreno(v, "nevado", "tierra", 11, 21);
    [[-5, -6], [6, -4], [-8, 2], [8, -12], [-6, -15], [6, 8]].forEach(([x, z]) => { const y = a(x, z); v.caja(x, y, z, x, y + 6, z, "tronco"); for (let k = 0; k < 3; k++) { const r = 2 - (k >> 1); for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) if (Math.abs(dx) + Math.abs(dz) <= r + 0.5) { v.set(x + dx, y + 2 + k * 2, z + dz, "hojas"); if (dx || dz || k === 2) v.set(x + dx, y + 3 + k * 2, z + dz, "nieve"); } } });
    g.add(v.malla()); const cae = particulas(g, 260, "#ffffff", 0.09); return { g, luz: { ...DIA, arriba: "#6ba4dc", abajo: "#e8f4ff", sol: "#fff6e4", solI: 2.5, hemi: ["#e4f1ff", "#a9b8d0", 1.6] }, anim: (t) => cae(t, -1.7) };
  },
  desierto: () => {
    const v = new Voxeles(), g = new THREE.Group(), a = terreno(v, "arena", "arenisca", 6, 31);
    for (const [x, z] of [[-4, -4], [5, -7], [-7, 3], [8, 1], [4, 6]]) { const y = a(x, z), h = 3 + (Math.abs(x) % 2); v.caja(x, y, z, x, y + h, z, "hojas"); v.set(x + 1, y + 2, z, "hojas"); v.set(x + 1, y + 3, z, "hojas"); }
    for (let i = 0; i < 9; i++) v.caja(-13 + i - 1, i, -26 + i, 5 - i, i, -8 - i, "arenisca"); v.caja(-5, 0, -9, -3, 2, -8, "obsidiana"); v.set(-4, 3, -8, "brillo");
    g.add(v.malla()); return { g, luz: { ...DIA, arriba: "#3f97dd", abajo: "#ffe3ad", sol: "#ffe2a0", solI: 3.7 }, anim: nubes(g, 19, "#fffaf0", false) };
  },
  noche: () => {
    const v = new Voxeles(), g = new THREE.Group(), a = terreno(v, "pasto", "tierra", 8, 41);
    [[-6, -4], [6, -9], [-9, -11], [9, 0], [5, 6], [-6, 6]].forEach(([x, z]) => v.arbol(x, a(x, z), z, 6));
    for (const [x, z] of [[-3, -3], [3, 1], [3, -8]]) { v.caja(x, 0, z, x, 1, z, "tronco"); v.set(x, 2, z, "brillo"); punto(g, x * 0.8, 2.6, z + 0.9, "#ffae52", 30, 13); }
    g.add(v.malla()); return { g, luz: NOCHE };
  },
  casa: () => {
    const v = new Voxeles(), g = new THREE.Group();
    v.caja(-5, -1, -5, 5, -1, 18, "tablas"); v.caja(-2, -1, -3, 2, -1, 4, "lanaRoja"); v.caja(-5, 0, -5, 5, 5, -5, "tablas"); v.caja(-5, 0, -5, -5, 5, 18, "ladrillo"); v.caja(5, 0, -5, 5, 5, 18, "ladrillo"); v.caja(-5, 6, -5, 5, 6, 18, "tablasOsc");
    for (const x of [-5, 5]) for (const z of [-5, 1, 7]) v.caja(x, 0, z, x, 5, z, "tronco");
    v.caja(-4, 0, -4, -3, 2, -4, "libros"); v.caja(3, 0, -4, 4, 3, -4, "libros"); v.caja(-1, 2, -5, 1, 3, -5, "vidrio"); v.caja(3, 0, -2, 4, 0, 0, "lanaAzul"); v.set(4, 0, -2, "lanaBla"); v.caja(-4, 0, -2, -4, 0, -1, "tablasOsc"); v.set(-4, 1, -2, "brillo"); v.set(2, 5, -2, "brillo"); v.set(-2, 5, 2, "brillo");
    punto(g, -3.2, 2, -1.2, "#ffbe6b", 14, 10); punto(g, 1.5, 4.2, 0, "#ffd79a", 24, 14); g.add(v.malla());
    return { g, interior: true, luz: { arriba: "#7fb8ef", abajo: "#bfe0ff", sol: "#ffe9c8", solI: 1.7, hemi: ["#ffe9cf", "#8a6a4a", 1.7], niebla: [30, 80], dir: [2, 4.5, 9] } };
  },
  piramide: () => {
    const v = new Voxeles(), g = new THREE.Group(), a = terreno(v, "pasto", "tierra", 4, 61), cz = -33;
    for (let i = 0; i < 7; i++) v.caja(-10 + i, i * 2, cz - 10 + i, 10 - i, i * 2 + 1, cz + 10 - i, i % 2 ? "arenisca" : "piedra");
    for (let y = 0; y < 14; y++) { const z = cz + 11 - Math.floor(y / 2); v.caja(-2, y, z - 1, 2, y, z, "arenisca"); for (const x of [-3, 3]) v.caja(x, y, z - 1, x, y + 1, z, "piedra"); }
    v.caja(-3, 14, cz - 3, 3, 17, cz + 2, "arenisca"); v.caja(-3, 18, cz - 3, 3, 18, cz + 2, "piedra"); v.caja(-1, 14, cz + 2, 1, 16, cz + 2, "obsidiana"); v.set(-2, 16, cz + 2, "brillo"); v.set(2, 16, cz + 2, "brillo");
    [[-6, -3], [6, -4], [-8, 3], [8, 2], [-13, -8], [13, -9], [-6, 8], [6, 8]].forEach(([x, z], i) => v.arbol(x, a(x, z), z, 5 + (i % 3)));
    for (const x of [-4, 4]) { v.caja(x, 0, -5, x, 1, -5, "piedra"); v.set(x, 2, -5, "brillo"); }
    for (let i = 0; i < 30; i++) { const x = Math.round((azar(i, 1) - 0.5) * 18), z = Math.round(-8 + azar(i, 2) * 16); if (Math.abs(x) > 2 && !v.get(x, a(x, z), z)) flor(g, x, a(x, z), z, i); }
    g.add(v.malla()); return { g, luz: { ...DIA, arriba: "#2f86dd", abajo: "#ffe6bd", sol: "#ffe6b4", solI: 3.6 }, anim: nubes(g, 21, "#fff8ec", false) };
  },
  cenote: () => {
    const v = new Voxeles(), g = new THREE.Group();
    for (let x = -13; x <= 13; x++) for (let z = -20; z <= 14; z++) {
      const r = Math.hypot(x / 9, (z + 6) / 12), borde = 1 + (ruido(x / 3 + 9, z / 3) - 0.5) * 0.35, plataforma = Math.abs(x) <= 3 && z >= -3;
      if (r > borde) { const h = (z > -5 ? 3 : 9) + Math.round(ruido(x / 4, z / 4) * 3); v.caja(x, -2, z, x, h, z, "piedra"); if (azar(x, z) > 0.6) v.set(x, Math.floor(azar(x, z + 3) * h), z, "adoquin"); v.set(x, h + 1, z, "pasto"); if (r < borde + 0.25 && azar(x, z + 9) > 0.45) for (let k = 0; k < 3 + azar(x, z) * 5; k++) v.set(x, h - k, z, "hojas"); }
      else if (plataforma) { v.caja(x, -2, z, x, -1, z, "arenisca"); } else v.set(x, -2, z, "agua");
    }
    v.arbol(-10, 12, -12, 5); v.arbol(9, 12, -14, 5); for (const x of [-3, 3]) { v.set(x, 0, -3, "tronco"); v.set(x, 1, -3, "brillo"); }
    g.add(v.malla()); const rayo = new THREE.MeshBasicMaterial({ color: "#dffcff", transparent: true, opacity: 0.045, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false });
    const haces = [-3.5, 0.5, 4].map((x, i) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1.7 + i * 0.3, 15, 20, 1, true), rayo); m.position.set(x, 5, -9 - i); m.rotation.z = 0.2; g.add(m); return m; });
    punto(g, 0, 2.5, -7, "#5ff0e0", 26, 16);
    return { g, luz: { arriba: "#8fe0ff", abajo: "#bdf4ff", sol: "#fff3d2", solI: 3.5, hemi: ["#e2fdff", "#8fc4b8", 2.1], niebla: [22, 70], dir: [3, 11, 10] }, anim: (t) => { haces.forEach((m, i) => { m.rotation.z = 0.2 + Math.sin(t * 0.5 + i) * 0.05; }); } };
  },
  cielo: () => {
    const v = new Voxeles(), g = new THREE.Group();
    const isla = (cx: number, cy: number, cz: number, r: number, l = r) => { for (let x = -r; x <= r; x++) for (let z = -l; z <= l; z++) { const d = Math.hypot(x / r, z / l); if (d > 1) continue; const h = Math.round((1 - d) * r * 0.9 + azar(x + cx, z) * 1.5); for (let y = 0; y <= h; y++) v.set(cx + x, cy - 1 - y, cz + z, y ? (y > 2 ? "piedra" : "tierra") : "pasto"); } };
    isla(0, 0, 4, 5, 13); isla(-12, 3, -14, 5); isla(11, 6, -18, 6); isla(0, 10, -30, 7); isla(12, -3, -4, 4); v.arbol(-3, 0, -3, 5, "cerezo"); v.arbol(11, 6, -18, 6); v.arbol(-12, 3, -14, 5, "cerezo"); v.arbol(4, 0, 2, 4);
    g.add(v.malla()); const a = nubes(g, -9, "#ffffff", false), b = nubes(g, 16, "#ffffff", false); return { g, luz: { ...DIA, arriba: "#4b7fe8", abajo: "#ffd9ec", niebla: [30, 90] }, anim: (t) => { a(t); b(t); } };
  },
};
/** partículas suaves que dan vida a cada escenario: [color, tamaño, cantidad, velocidad (negativa = caen), vaivén] */
const AMBIENTE: Record<string, [string, number, number, number, number]> = {
  pradera: ["#ffc4dd", 0.07, 70, -0.5, 1.1], aldea: ["#ffe9a8", 0.045, 60, 0.18, 0.8], cueva: ["#9fdcff", 0.035, 60, 0.12, 0.5], infierno: ["#ff9a3c", 0.06, 150, 1.5, 0.7],
  desierto: ["#ffe2a4", 0.04, 90, 0.1, 2.2], noche: ["#d6ff7a", 0.055, 60, 0.14, 1.4], casa: ["#ffe9c4", 0.025, 45, 0.08, 0.5], cielo: ["#ffb7dc", 0.075, 90, -0.45, 1.3], piramide: ["#d6ff9a", 0.05, 60, 0.12, 1.3], cenote: ["#c9fff2", 0.045, 80, 0.2, 0.7],
  parque: ["#ff8fc0", 0.08, 55, -0.5, 1.2], cuarto: ["#ffffff", 0.025, 40, 0.08, 0.5], escuela: ["#ffffff", 0.025, 40, 0.08, 0.5], espacio: ["#c9c2ff", 0.05, 70, 0.1, 0.6], volcan: ["#ffb14a", 0.07, 150, 1.6, 0.7], playa: ["#ffffff", 0.05, 45, 0.25, 1.6], plaza: ["#ffd23f", 0.08, 80, -0.55, 1.1], ciudad: ["#ffffff", 0.05, 40, 0.15, 1.4], laboratorio: ["#d9fff0", 0.025, 40, 0.1, 0.5], sala: ["#ffffff", 0.025, 40, 0.08, 0.5],
};
const conAmbiente = (n: string, e: Escena): Escena => {
  const a = AMBIENTE[n]; if (!a) return e; const [color, tam, cant, vel, vaiven] = a, antes = e.anim;
  const m = new THREE.InstancedMesh(new THREE.BoxGeometry(tam, tam, tam * 0.4), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 }), cant), o = new THREE.Object3D(); m.frustumCulled = false; e.g.add(m);
  return { ...e, anim: (t) => { antes?.(t); for (let i = 0; i < cant; i++) { const y = (((azar(i, 12) * 9 + t * vel * (0.7 + azar(i, 15) * 0.6)) % 9) + 9) % 9; o.position.set((azar(i, 11) - 0.5) * 14 + Math.sin(t * 0.9 + i) * vaiven * 0.4, y, -11 + azar(i, 13) * 13); o.rotation.set(t * 1.3 + i, t + i * 2, i); o.scale.setScalar(Math.min(1, y * 1.5, (9 - y) * 1.5)); o.updateMatrix(); m.setMatrixAt(i, o.matrix); } m.instanceMatrix.needsUpdate = true; } };
};
const flor = (g: THREE.Group, x: number, y: number, z: number, i: number) => {
  const m = (w: number, h: number, c: string, py: number) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), new THREE.MeshLambertMaterial({ color: c })); q.position.set(x, y + py, z); q.castShadow = true; g.add(q); };
  if (i % 3) { m(0.07, 0.34, "#3f8f2f", 0.17); m(0.2, 0.18, ["#ff5468", "#ffd23f", "#ffffff", "#6fa8ff"][i % 4], 0.4); } else m(0.12, 0.44, "#58b43c", 0.22);
};
const particulas = (g: THREE.Group, n: number, color: string, s: number) => {
  const m = new THREE.InstancedMesh(new THREE.BoxGeometry(s, s, s), new THREE.MeshBasicMaterial({ color }), n), mx = new THREE.Matrix4(); m.frustumCulled = false; g.add(m);
  return (t: number, vel: number) => { for (let i = 0; i < n; i++) { const y = (((azar(i, 2) * 12 + t * vel * (0.7 + azar(i, 5) * 0.6)) % 12) + 12) % 12; mx.setPosition((azar(i, 1) - 0.5) * 16 + Math.sin(t + i) * 0.3, y, -12 + azar(i, 3) * 20); m.setMatrixAt(i, mx); } m.instanceMatrix.needsUpdate = true; };
};

// ------------------------------------------------------------------ juguete
class Juguete {
  g = new THREE.Group(); private st: [number, number, number, string][] = [];
  caja(x: number, y: number, z: number, w: number, h: number, d: number, c: string, studs = false, brillo = false) {
    const m = new THREE.Mesh(bloque(w, h, d, 2, Math.min(w, h, d, 1) * 0.07), brillo ? new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(1.5) }) : plastico(c, 0.45)); m.position.set(x, y + h / 2, z); m.castShadow = !brillo; m.receiveShadow = true; this.g.add(m);
    if (acabado.tinta && w > 0.3 && (h <= 0.06 || (y < 0 && y + h > -0.03 && y + h < 0.01 && w < 1.2))) m.layers.set(SIN_LINEA); // lo que va pintado en el piso no lleva contorno
    if (studs && !acabado.tinta) for (let i = 0.5; i < w; i++) for (let k = 0.5; k < d; k++) this.st.push([x - w / 2 + i, y + h, z - d / 2 + k, c]);
    return m;
  }
  cil(x: number, y: number, z: number, r: number, h: number, c: string, r2 = r) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, h, 24), plastico(c, 0.45)); m.position.set(x, y + h / 2, z); m.castShadow = m.receiveShadow = true; this.g.add(m); }
  arbol(x: number, z: number, c = "#35b04a") { this.cil(x, 0, z, 0.28, 1.6, "#a2683a"); this.caja(x, 1.4, z, 2.4, 1.2, 2.4, c, true); this.caja(x, 2.6, z, 1.6, 1, 1.6, c); this.caja(x, 3.5, z, 0.9, 0.7, 0.9, c); }
  edificio(x: number, z: number, w: number, h: number, c: string) { this.caja(x, 0, z, w, h, w, c); this.caja(x, h, z, w + 0.3, 0.4, w + 0.3, "#f4f5f7", true); for (let y = 1.2; y < h - 0.8; y += 1.6) for (let i = 0; i < 3; i++) { this.caja(x - w / 3.2 + i * (w / 3.2), y, z + w / 2, w * 0.2, 0.95, 0.12, "#bfe9ff"); this.caja(x - Math.sign(x) * w / 2, y, z - w / 3.2 + i * (w / 3.2), 0.12, 0.95, w * 0.2, "#bfe9ff"); } }
  /** póster o pantalla con uno de los dibujos de píxeles; `gira` lo pega a una pared lateral */
  poster(n: string, x: number, y: number, z: number, s: number, fondo: string, marco = "#fffaf0", gira = 0, brillo = false) {
    const g = new THREE.Group(), M = brillo ? THREE.MeshBasicMaterial : THREE.MeshLambertMaterial;
    const caja = new THREE.Mesh(bloque(s * 1.12, s * 1.12, 0.09, 2, 0.03), plastico(marco, 0.5)), base = new THREE.Mesh(new THREE.PlaneGeometry(s, s), new M({ color: fondo })), dib = new THREE.Mesh(planoSprite(n, s * 0.74), new M({ map: texSprite(n), alphaTest: 0.5 }));
    base.position.z = 0.05; dib.position.z = 0.06; caja.castShadow = true;
    if (acabado.tinta && marco === fondo) for (const m of [caja, base]) m.layers.set(SIN_LINEA); // dibujado en el pizarrón
    g.add(caja, base, dib); g.position.set(x, y, z); g.rotation.y = gira; this.g.add(g); return g;
  }
  letrero(texto: string, x: number, y: number, z: number, w: number, h: number, color: string, fondo = "", gira = 0, letra = "800 {}px 'Open Sans', Arial") {
    const c = document.createElement("canvas"); c.width = 1024; c.height = Math.round((1024 * h) / w); const g = c.getContext("2d")!; if (fondo) { g.fillStyle = fondo; g.fillRect(0, 0, c.width, c.height); }
    const l = texto.split("\n"), px = Math.min(c.height / l.length / 1.25, (1024 / Math.max(...l.map((q) => q.length))) * 1.55); g.fillStyle = color; g.textAlign = "center"; g.textBaseline = "middle"; g.font = letra.replace("{}", String(px)); l.forEach((q, i) => g.fillText(q, 512, c.height / 2 + (i - (l.length - 1) / 2) * px * 1.2));
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8; tx.userData.propia = true; const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tx, transparent: !fondo, depthWrite: !!fondo })); m.position.set(x, y, z); m.rotation.y = gira; this.g.add(m); return m;
  }
  libros(x: number, y: number, z: number, n: number, sem = 0) { for (let i = 0, p = x; i < n; i++) { const w = 0.1 + azar(i, sem) * 0.09, h = 0.42 + azar(i, sem + 1) * 0.24; this.caja(p + w / 2, y, z, w * 0.92, h, 0.36, ["#ff5e57", "#ffd23f", "#4aa3ff", "#40c274", "#ff8ad4", "#7c5cff", "#fffaf0"][Math.floor(azar(i, sem + 2) * 7)]); p += w; } }
  /** duela o loseta: rompe los pisos lisos */
  piso(w: number, z0: number, z1: number, a: string, b: string, paso = 0.9) { const k = Math.floor(w / paso); for (let i = 0; i < k; i++) this.caja(-w / 2 + (i + 0.5) * paso, -0.5, (z0 + z1) / 2, paso * 0.97, 0.505 + (i % 3) * 0.002, z1 - z0, i % 2 ? a : b); }
  planta(x: number, z: number, s = 1) { this.cil(x, 0, z, 0.3 * s, 0.5 * s, "#ff8f5a", 0.38 * s); for (let i = 0; i < 7; i++) { const m = this.caja(x + Math.cos(i * 0.9) * 0.22 * s, 0.5 * s, z + Math.sin(i * 0.9) * 0.22 * s, 0.2 * s, (0.8 + (i % 3) * 0.25) * s, 0.09 * s, i % 2 ? "#35b04a" : "#4cc95f"); m.rotation.set(Math.sin(i * 0.9) * 0.4, -i * 0.9, -Math.cos(i * 0.9) * 0.4); } }
  farol(x: number, z: number, h = 3.6) { this.cil(x, 0, z, 0.09, h, "#2e3442"); this.caja(x, 0, z, 0.4, 0.3, 0.4, "#2e3442"); this.caja(x, h, z, 0.46, 0.55, 0.46, "#ffe6a3", false, true); this.caja(x, h + 0.55, z, 0.62, 0.12, 0.62, "#2e3442"); }
  arbusto(x: number, z: number, c = "#3fb452") { this.caja(x, 0, z, 1.1, 0.62, 0.9, c, true); this.caja(x + 0.35, 0, z + 0.3, 0.7, 0.42, 0.7, "#58cc62"); }
  fin() {
    const m = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.3, 0.3, 0.11, 26), plastico("#ffffff", 0.42), Math.max(1, this.st.length)), mx = new THREE.Matrix4(), c = new THREE.Color();
    this.st.forEach(([x, y, z, col], i) => { mx.setPosition(x, y + 0.055, z); m.setMatrixAt(i, mx); m.setColorAt(i, c.set(col)); }); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; if (this.st.length) this.g.add(m); return this.g;
  }
}
const CIELO_J: Luz = { arriba: "#2f93f2", abajo: "#bdeaff", sol: "#fff2d8", solI: 3, hemi: ["#d8ecff", "#9fb08a", 1.25], niebla: [30, 85], astro: "sol" };
const BLOCKS: Record<string, () => Escena> = {
  parque: () => { const j = new Juguete(); j.caja(0, -0.5, -8, 44, 0.5, 60, "#5cc84a", true); j.caja(0, 0, -4, 3.4, 0.13, 46, "#f0d79a"); for (const s of [-1, 1]) j.caja(s * 1.78, 0, -4, 0.2, 0.2, 46, "#fff3d6"); for (let i = 0; i < 34; i++) { const m = j.caja((azar(i, 1) - 0.5) * 3, 0.13, 16 - i * 1.3, 0.5 + azar(i, 2) * 0.5, 0.02, 0.4 + azar(i, 3) * 0.3, i % 2 ? "#e2c27c" : "#f8e6b8"); m.castShadow = false; }
    [[-5, -3], [5.4, -5.4], [-7, 5], [6, 4], [-5, -12], [6, -14], [-9, -7], [9.4, -9]].forEach(([x, z], i) => j.arbol(x, z, i % 3 ? "#35b04a" : "#ff8fb8")); for (const [x, z] of [[-2.9, -5.2], [3, 1.6], [-2.8, 3], [2.8, -9.4], [-3.1, -9]]) j.arbusto(x, z);
    // banca con globos, resbaladilla, columpios, puesto de helados y fuente
    j.caja(3, 0.45, -1.6, 0.8, 0.12, 2.2, "#c98d55"); j.caja(3.42, 0.6, -1.6, 0.12, 0.75, 2.2, "#c98d55"); for (const d of [-0.9, 0.9]) j.caja(3, 0, -1.6 + d, 0.7, 0.45, 0.14, "#4c5160"); const glo = ["#ff5e57", "#ffd23f", "#4aa3ff"].map((c, i) => { const q = new THREE.Group(), m = new THREE.Mesh(new THREE.SphereGeometry(0.34, 22, 18).scale(1, 1.16, 1), plastico(c, 0.2)), h = new THREE.Mesh(new THREE.BoxGeometry(0.02, 1.7, 0.02), plastico("#ffffff")); m.position.y = 1.95; h.position.y = 0.8; m.castShadow = true; q.add(m, h); q.position.set(3.35 + (i - 1) * 0.28, 0.6, -2.6 + i * 0.1); j.g.add(q); return q; });
    j.caja(-3.6, 0, -6.6, 1.3, 2.3, 1.3, "#ffcf2b"); j.caja(-3.6, 2.3, -6.6, 1.5, 0.12, 1.5, "#ff5a4d"); for (const s of [-1, 1]) j.caja(-3.6 + s * 0.65, 2.3, -6.6, 0.12, 0.8, 1.4, "#4aa3ff"); const res = j.caja(-3.6, 1.05, -4.7, 1, 0.14, 3.2, "#ff62c0"); res.rotation.x = 0.72; for (const s of [-1, 1]) { const m = j.caja(-3.6 + s * 0.52, 1.1, -4.7, 0.1, 0.34, 3.2, "#ff8ad4"); m.rotation.x = 0.72; }
    j.caja(4.4, 0, -10.6, 3, 2.7, 2, "#fffaf0"); j.caja(4.4, 1, -9.5, 2.5, 0.16, 0.5, "#ff8ad4"); j.caja(4.4, 1.25, -9.57, 2.3, 1.15, 0.06, "#7fd6ff"); for (let i = 0; i < 6; i++) { const m = j.caja(3.15 + i * 0.5, 2.55, -9.3, 0.5, 0.12, 1.1, i % 2 ? "#fffaf0" : "#ff5e57"); m.rotation.x = 0.42; } j.letrero("HELADOS", 4.4, 3.12, -9.55, 2.8, 0.62, "#ffffff", "#ff4f8b"); j.cil(4.4, 3.4, -10.4, 0.05, 0.9, "#e9b872", 0.34); { const m = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 18), plastico("#ff9fd0")); m.position.set(4.4, 4.5, -10.4); j.g.add(m); }
    j.cil(0, 0, -15, 2.7, 0.7, "#dfe6f2"); j.cil(0, 0.62, -15, 2.35, 0.12, "#49c8ff"); j.cil(0, 0.6, -15, 0.35, 1.9, "#dfe6f2"); j.cil(0, 2.4, -15, 0.3, 0.4, "#dfe6f2", 1.2); j.cil(0, 2.78, -15, 1.05, 0.06, "#49c8ff"); const chorro = new THREE.InstancedMesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({ color: "#d8f6ff" }), 70), o = new THREE.Object3D(); chorro.frustumCulled = false; j.g.add(chorro);
    j.caja(-9, 0, -20, 6, 4, 5, "#ffcf3f", true); j.caja(-9, 4, -20, 7, 1.2, 6, "#e8453c", true); j.caja(-9, 0, -17.45, 1.2, 2.2, 0.12, "#a8452c"); for (const d of [-1.9, 1.9]) j.caja(-9 + d, 1.4, -17.45, 1.1, 1.1, 0.12, "#bfe9ff"); j.caja(9, 0, -22, 7, 5, 6, "#4aa3ff", true); for (const d of [-2, 0, 2]) j.caja(9 + d, 2, -18.95, 1.1, 1.3, 0.12, "#eaf9ff"); for (let i = 0; i < 12; i++) for (const s of [-1, 1]) if (i % 4 !== 1) { j.caja(s * 4.4 * (1 + i * 0.04), 0.1, 6 - i * 2.4, 0.16, 0.85, 0.3, "#ffffff"); j.caja(s * 4.4 * (1 + i * 0.04), 0.4, 6 - i * 2.4 + 0.9, 0.1, 0.16, 1.6, "#ffffff"); }
    for (let i = 0; i < 46; i++) { const s = i % 2 ? 1 : -1, x = s * (2.15 + azar(i, 1) * 3.4), z = -12 + azar(i, 2) * 16; j.cil(x, 0.1, z, 0.035, 0.28, "#2f9440"); j.caja(x, 0.36, z, 0.24, 0.12, 0.24, ["#ff5e57", "#ffd23f", "#ffffff", "#ff8ad4", "#9d7bff"][i % 5]); }
    const g = j.fin(), nb = nubes(g, 16, "#ffffff", true); return { g, luz: CIELO_J, anim: (t) => { nb(t); glo.forEach((q, i) => { q.rotation.z = Math.sin(t * 1.4 + i) * 0.13; }); for (let i = 0; i < 70; i++) { const a = i * 2.4, u = (t * 1.1 + azar(i, 1)) % 1; o.position.set(Math.cos(a) * u * 1.9, 3 + 2.4 * u - 4.7 * u * u, -15 + Math.sin(a) * u * 1.9); o.scale.setScalar(1.2 - u * 0.6); o.updateMatrix(); chorro.setMatrixAt(i, o.matrix); } chorro.instanceMatrix.needsUpdate = true; } }; },
  ciudad: () => { const j = new Juguete(); j.caja(0, -0.5, -8, 6, 0.5, 60, "#4c5160"); for (let i = 0; i < 16; i++) j.caja(0, 0, -30 + i * 3.4, 0.25, 0.03, 1.6, "#ffe066"); for (const s of [-1, 1]) j.caja(s * 13, -0.5, -8, 20, 0.7, 60, "#c9ced8", true);
    [[-7, -2, 6, 9, "#ff6b4a"], [7, -4, 6, 12, "#3f8cff"], [-8, -10, 7, 14, "#ffc531"], [8, -12, 7, 8, "#40c274"], [-7, 6, 6, 7, "#a864f0"], [7, 5, 6, 10, "#ff86b3"], [-6, -22, 8, 18, "#5fd0e0"], [6, -24, 8, 15, "#ef5350"]].forEach(([x, z, w, h, c]) => j.edificio(x as number, z as number, w as number, h as number, c as string));
    for (const [x, z, c] of [[1.9, -8, "#ffcf2b"], [-1.9, -13, "#ff5a4d"], [2, -19, "#4aa3ff"]] as [number, number, string][]) { j.caja(x, 0.25, z, 1.7, 0.7, 3.2, c); j.caja(x, 0.95, z - 0.2, 1.4, 0.6, 1.7, "#cdefff"); j.caja(x, 1.5, z - 0.2, 1.45, 0.1, 1.6, c); for (const dx of [-0.75, 0.75]) for (const dz of [-1, 1]) j.caja(x + dx, 0, z + dz, 0.3, 0.6, 0.6, "#22242e"); for (const dx of [-0.6, 0.6]) j.caja(x + dx, 0.55, z + 1.6, 0.32, 0.2, 0.05, "#fff3c0", false, true); }
    j.caja(1.9, 1.6, -8.2, 0.7, 0.26, 0.4, "#22242e"); j.letrero("TAXI", 1.9, 1.73, -7.98, 0.66, 0.24, "#22242e", "#ffe066"); for (let i = 0; i < 6; i++) j.caja(-2.5 + i, 0, -4.4, 0.55, 0.03, 1.8, "#f4f5f7"); for (const s of [-1, 1]) for (const z of [-3, -11, 3.4]) j.farol(s * 3.35, z, 3.4);
    // locales con toldo y anuncios luminosos
    for (const [x, z, n, c] of [[-4, -2, "PIZZA", "#ff4f4f"], [4, -4, "ARCADE", "#7c5cff"], [-4.5, -10, "TACOS", "#ff8a1f"], [4.5, -12, "GAMES", "#12a5a0"]] as [number, number, string, string][]) { const s = Math.sign(x), q = -s * Math.PI / 2; for (let i = 0; i < 6; i++) { const m = j.caja(x - s * 0.36, 2.35, z - 1.75 + i * 0.7, 1, 0.1, 0.7, i % 2 ? "#ffffff" : c); m.rotation.z = s * 0.38; } j.caja(x - s * 0.06, 0.2, z, 0.1, 2, 3.6, "#bfe9ff"); j.caja(x - s * 0.1, 0.2, z, 0.12, 1.9, 0.9, "#4c5160"); j.letrero(n, x - s * 0.2, 3.35, z, 3.6, 1, "#ffffff", c, q); }
    j.poster("pizza", -3.98, 5.6, -2, 2.2, "#ffd23f", "#ffffff", Math.PI / 2); j.poster("control", 3.98, 6, -4, 2.4, "#1a3cff", "#ffffff", -Math.PI / 2, true); j.caja(3.2, 0, -5.6, 0.14, 3.6, 0.14, "#2e3442"); j.caja(2.9, 2.7, -5.5, 0.5, 1.4, 0.4, "#22242e"); for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(["#38e06a", "#5b5130", "#5b2a2a"][i]).multiplyScalar(i ? 1 : 1.5) })); m.position.set(2.9, 2.98 + i * 0.42, -5.3); j.g.add(m); }
    for (const [x, z] of [[-3.4, -6.6], [3.5, -8.4], [-3.5, 1]]) { j.caja(x, 0.2, z, 0.9, 0.5, 0.9, "#a8703c"); j.caja(x, 0.6, z, 0.85, 0.75, 0.85, "#3fb452", true); } j.cil(-2.9, 0.2, -0.6, 0.2, 0.6, "#ff4f4f"); j.cil(-2.9, 0.78, -0.6, 0.22, 0.16, "#ff4f4f", 0.12); const g = j.fin(); return { g, luz: CIELO_J, anim: nubes(g, 20, "#ffffff", true) }; },
  cuarto: () => { const j = new Juguete(); j.piso(11.7, -5.2, 16, "#d39a62", "#c68a50"); j.caja(0, 0, 0.4, 5.6, 0.05, 6, "#5b3fd6"); j.caja(0, 0.02, 0.4, 4.7, 0.05, 5.1, "#7c5cff"); j.caja(0, 0.04, 0.4, 3.6, 0.05, 4, "#9a80ff");
    j.caja(0, 0, -5.2, 11, 6.4, 0.4, "#4b57c9"); j.caja(-5.4, 0, 5, 0.4, 6.4, 21, "#5a67dc"); j.caja(5.4, 0, 5, 0.4, 6.4, 21, "#5a67dc"); j.caja(0, 0, -4.96, 11, 0.4, 0.12, "#f4f5ff"); for (let i = 0; i < 9; i++) j.caja(-4.4 + i * 1.1, 0.4, -4.98, 0.06, 5, 0.06, "#5663d6");
    // escritorio, monitores, torre con luces y silla
    j.caja(-3.3, 1.2, -4, 3.4, 0.14, 1.5, "#f4f5f7"); for (const d of [-1.55, 1.55]) j.caja(-3.3 + d, 0, -4, 0.14, 1.2, 1.3, "#c9ccda"); j.caja(-3.3, 1.34, -4.4, 0.5, 0.12, 0.4, "#22242e"); j.poster("control", -3.55, 2.28, -4.42, 1.35, "#1a3cff", "#1b1d27", 0.08, true); j.poster("corazon", -2.05, 2.05, -4.3, 0.85, "#ff4fa3", "#1b1d27", -0.35, true);
    j.caja(-3.4, 1.34, -3.6, 1.2, 0.07, 0.4, "#ff4fa3", false, true); j.caja(-2.45, 1.34, -3.55, 0.2, 0.08, 0.28, "#ffffff"); j.caja(-4.75, 1.34, -3.95, 0.55, 1.15, 0.9, "#1b1d27"); for (let i = 0; i < 3; i++) j.caja(-4.46, 1.42 + i * 0.35, -3.95, 0.03, 0.27, 0.27, ["#ff3df0", "#49e0ff", "#7cff6b"][i], false, true);
    j.caja(-3.1, 0.62, -2.6, 0.95, 0.2, 0.9, "#22242e"); j.caja(-3.1, 0.8, -2.2, 0.9, 1.35, 0.2, "#7c5cff"); j.caja(-3.1, 1, -2.08, 0.4, 0.9, 0.06, "#22242e"); j.cil(-3.1, 0.1, -2.6, 0.07, 0.55, "#8b90a3"); j.caja(-3.1, 0, -2.6, 0.9, 0.12, 0.2, "#22242e"); j.caja(-3.1, 0, -2.6, 0.2, 0.12, 0.9, "#22242e");
    // cama, peluche y repisas
    j.caja(3.7, 0, -2.7, 2.6, 0.6, 4.3, "#ff5a4d"); j.caja(3.7, 0.6, -2.5, 2.5, 0.32, 3.7, "#fff1c9"); j.caja(3.7, 0.7, -1.7, 2.6, 0.3, 2.2, "#ffcf2b"); j.caja(3.7, 0.9, -4.2, 1.7, 0.4, 0.8, "#ffffff"); j.caja(3.7, 0.6, -4.85, 2.7, 1.5, 0.2, "#e0463b"); j.caja(4.2, 1.02, -3.3, 0.62, 0.6, 0.6, "#62d84e"); for (const s of [-0.14, 0.14]) j.caja(4.2 + s, 1.32, -2.99, 0.1, 0.14, 0.03, "#14301a");
    j.caja(0.55, 3.15, -4.75, 2.7, 0.12, 0.5, "#fffaf0"); j.libros(-0.7, 3.27, -4.75, 9, 3); j.caja(1.15, 3.27, -4.72, 0.42, 0.42, 0.42, "#ffd23f", true); j.cil(1.65, 3.27, -4.72, 0.13, 0.5, "#49e0ff", 0.18); j.poster("trofeo", -0.2, 4.55, -4.92, 1.05, "#ffcf2b"); j.poster("espada", 1.25, 4.6, -4.92, 1.05, "#ff5e57"); j.poster("cohete", 0.4, 2.2, -4.92, 1.15, "#2bd4c0"); j.poster("luna", 3.4, 3.75, -4.94, 1.9, "#141a55", "#fffaf0", 0, true);
    j.caja(3.4, 2.7, -4.86, 2.3, 0.14, 0.3, "#fffaf0"); j.planta(4.7, 0.6, 1.1); j.planta(-4.6, -0.6, 0.9); for (const [n, z, c] of [["estrella", -1.5, "#7c5cff"], ["fantasma", 2, "#22242e"]] as const) j.poster(n, -5.15, 3, z, 1.3, c, "#fffaf0", Math.PI / 2);
    j.caja(0, 5.7, -4.92, 10.4, 0.09, 0.1, "#ff3df0", false, true); for (const s of [-1, 1]) { j.caja(s * 5.12, 0.5, -4.92, 0.09, 5.2, 0.1, "#49e0ff", false, true); j.caja(s * 5.14, 5.7, 3, 0.1, 0.09, 16, "#ff3df0", false, true); }
    const col = ["#ffd23f", "#ff5e57", "#7cff6b", "#5ef2ff", "#ff8ad4"]; for (let i = 0; i < 17; i++) { const u = i / 16 - 0.5; j.caja(u * 9.4, 5.15 + u * u * 2.2 - Math.abs(Math.sin(u * 9.4)) * 0.22, -4.8, 0.13, 0.17, 0.13, col[i % 5], false, true); }
    const g = j.fin(); punto(g, -2.8, 2.4, -2.6, "#49b8ff", 10, 8); punto(g, 0, 5, -3, "#ff62e0", 12, 9); punto(g, 1.5, 4, 1.5, "#ffe0b0", 22, 14); return { g, interior: true, luz: { ...CIELO_J, solI: 1.7, hemi: ["#fff0dc", "#8f7bb0", 1.05], dir: [2, 4.5, 9] } }; },
  escuela: () => { const j = new Juguete(); j.caja(0, -0.52, 5, 13, 0.5, 22, "#e6c48c"); for (let x = -6; x <= 6; x++) for (let z = -3; z <= 9; z++) if ((x + z) % 2) j.caja(x, -0.5, z * 1 - 1.5, 0.98, 0.5, 0.98, "#d3a868");
    j.caja(0, 0, -5.2, 13, 6.2, 0.4, "#ffe3a3"); j.caja(-6.4, 0, 5, 0.4, 6.2, 21, "#ffd27a"); j.caja(6.4, 0, 5, 0.4, 6.2, 21, "#ffd27a"); j.caja(0, 0, -4.96, 13, 1.15, 0.12, "#4aa3ff"); j.caja(0, 1.15, -4.93, 13, 0.12, 0.16, "#fffaf0");
    j.caja(0, 1.55, -4.95, 6.4, 3, 0.14, "#a8703c"); j.caja(0, 1.72, -4.9, 6, 2.66, 0.16, "#2c6e4f"); j.letrero("2 + 2 = pez", -1.2, 3.75, -4.8, 3, 0.75, "#eafff2"); j.letrero("tarea: no tener tarea", 0.2, 2.2, -4.8, 4.6, 0.5, "#ffe98a"); j.poster("fantasma", 1.95, 3.35, -4.86, 1.2, "#2c6e4f", "#2c6e4f"); j.caja(0, 1.45, -4.7, 5.8, 0.09, 0.3, "#c98d55"); for (let i = 0; i < 4; i++) j.caja(-2 + i * 0.35, 1.54, -4.65, 0.22, 0.07, 0.07, ["#ffffff", "#ff8ad4", "#ffd23f", "#5ef2ff"][i]);
    const reloj = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.12, 32).rotateX(Math.PI / 2), solido({ color: "#ffffff" })); reloj.position.set(0, 5.3, -4.9); j.g.add(reloj); const aro = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.07, 10, 36), plastico("#e8453c")); aro.position.set(0, 5.3, -4.86); j.g.add(aro); j.caja(0, 5.3, -4.8, 0.06, 0.34, 0.03, "#22242e"); j.caja(0.12, 5.27, -4.8, 0.26, 0.06, 0.03, "#22242e");
    // escritorio del profe con manzana, librero, globo terráqueo y ventanas
    j.caja(-4.2, 0, -3.5, 2.6, 1.15, 1.2, "#a8703c"); j.caja(-4.2, 1.15, -3.5, 2.8, 0.13, 1.4, "#c98d55"); j.caja(-3.5, 1.28, -3.4, 0.32, 0.3, 0.32, "#ff3b3b"); j.caja(-3.5, 1.56, -3.4, 0.06, 0.14, 0.06, "#35b04a"); for (let i = 0; i < 4; i++) j.caja(-4.7, 1.28 + i * 0.13, -3.5, 0.75, 0.12, 0.55, ["#4aa3ff", "#ffcf2b", "#ff8ad4", "#40c274"][i]);
    j.caja(4.5, 0, -4.4, 2.6, 3.4, 0.9, "#a8703c"); for (let i = 0; i < 3; i++) { j.caja(4.5, 0.2 + i * 1.08, -4.2, 2.3, 0.9, 0.62, "#7d4f2a"); j.libros(3.45, 0.2 + i * 1.08, -4.02, 13, i * 5); } const tierra = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 18), plastico("#3f9dff")); tierra.position.set(4.9, 4.02, -4.3); j.g.add(tierra); j.cil(4.9, 3.4, -4.3, 0.28, 0.22, "#ffcf2b", 0.1); j.caja(4.75, 4.05, -3.95, 0.3, 0.3, 0.16, "#40c274");
    for (const s of [-1, 1]) for (const z of [-1, 3.4]) { j.caja(s * 6.18, 1.9, z, 0.1, 2.5, 2.7, "#fffaf0"); j.caja(s * 6.12, 2.05, z, 0.1, 2.2, 2.4, "#a8e4ff", false, true); j.caja(s * 6.06, 2.05, z, 0.1, 2.2, 0.1, "#fffaf0"); }
    for (const x of [-4.1, 4.1]) for (const z of [-0.6, 2.6, 5.8]) { j.caja(x, 1, z, 1.8, 0.14, 1.1, "#ffcf2b"); for (const d of [-0.7, 0.7]) j.caja(x + d, 0, z, 0.12, 1, 0.9, "#7b8294"); j.caja(x - 0.3, 1.14, z, 0.55, 0.1, 0.42, "#ff5a4d"); j.caja(x + 0.42, 1.14, z, 0.08, 0.05, 0.5, "#35b04a"); j.caja(x, 0.55, z + 1.05, 0.9, 0.12, 0.8, "#4aa3ff"); j.caja(x, 0.6, z + 1.42, 0.9, 0.95, 0.1, "#4aa3ff"); }
    const col = ["#ff5e57", "#ffd23f", "#40c274", "#ff8ad4", "#4aa3ff"]; for (let i = 0; i < 19; i++) { const u = i / 18 - 0.5, m = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.5, 3), plastico(col[i % 5])); m.position.set(u * 12, 5.75 - Math.cos(u * Math.PI) * 0.38, -4.75); m.rotation.set(Math.PI, 0, 0); j.g.add(m); }
    const g = j.fin(); punto(g, 0, 4.6, 1, "#fff0d0", 24, 16); return { g, interior: true, luz: { ...CIELO_J, solI: 1.9, hemi: ["#fff4e0", "#b89a78", 1.05], dir: [2, 4.5, 9] } }; },
  espacio: () => { const j = new Juguete(); j.caja(0, -0.5, -10, 44, 0.5, 56, "#8d86b8", true); for (let i = 0; i < 18; i++) { const x = (azar(i, 1) - 0.5) * 26, z = -22 + azar(i, 2) * 28; if (Math.abs(x) > 3.4) j.caja(x, 0, z, 1 + azar(i, 3) * 1.6, 0.5 + azar(i, 4) * 1.8, 1.4, "#a59ed0"); }
    const add = (geo: THREE.BufferGeometry, x: number, y: number, z: number, m: THREE.Material) => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); q.castShadow = true; j.g.add(q); return q; };
    for (const [x, z, r] of [[-3.6, -4.5, 1.5], [4.2, -8, 2.2], [3.4, 2.4, 1.1], [-5, -13, 2.6]]) { add(new THREE.TorusGeometry(r, 0.3, 10, 36).rotateX(Math.PI / 2), x, 0.05, z, plastico("#b8b1de")); add(new THREE.CircleGeometry(r, 36).rotateX(-Math.PI / 2), x, 0.13, z, plastico("#6a6398", 0.8)); }
    for (const [x, z, c, s] of [[-2.9, -1.8, "#49f2ff", 1], [2.7, -2.6, "#ff62e0", 1.15], [-6.4, -2.4, "#ff62e0", 1.6], [6.6, -5, "#49f2ff", 1.8], [-3.6, 3, "#8dff6b", 0.9]] as [number, number, string, number][]) for (let i = 0; i < 4; i++) { const m = add(new THREE.ConeGeometry(0.17 * s, (0.75 + azar(i, 3) * 0.8) * s, 5), x + (i - 1.5) * 0.24 * s, 0.4 * s, z + (i % 2) * 0.24, brilloso({ color: c, emissive: c, emissiveIntensity: acabado.tinta ? 0.4 : 0.75, roughness: 0.25 })); m.rotation.z = (1.5 - i) * 0.22; }
    // cohete, bandera y marcianos
    j.cil(-5.6, 1, -8, 1.1, 5, "#f4f6fb"); j.cil(-5.6, 6, -8, 1.1, 1.9, "#ff4f4f", 0.1); for (const d of [-1.2, 1.2]) j.caja(-5.6 + d, 0, -8, 0.5, 2.2, 1.4, "#ff4f4f"); j.cil(-5.6, 3.6, -6.95, 0.4, 0.8, "#58c7ff"); j.caja(-5.6, 2.4, -6.92, 1.3, 0.3, 0.12, "#ffcf2b"); j.cil(3.1, 0, -5.4, 0.06, 2.9, "#e9ebf0"); const ban = j.letrero("JF", 3.85, 2.45, -5.4, 1.45, 0.85, "#ffffff", "#6b38d8");
    const mar = [[4.6, -3.4], [5.5, -4.4], [-4.4, -5.6]].map(([x, z], i) => { const q = new THREE.Group(), p = (w: number, h: number, d: number, px: number, py: number, pz: number, c: string) => { const m = new THREE.Mesh(bloque(w, h, d, 3, Math.min(w, h, d) * 0.3), plastico(c)); m.position.set(px, py, pz); m.castShadow = true; q.add(m); }; p(0.62, 0.62, 0.52, 0, 0.5, 0, "#8dff6b"); p(0.26, 0.3, 0.08, 0, 0.6, 0.26, "#ffffff"); p(0.12, 0.16, 0.05, 0.02, 0.6, 0.31, "#1b1d27"); for (const s of [-1, 1]) { p(0.14, 0.24, 0.16, s * 0.16, 0.12, 0, "#5fd444"); p(0.05, 0.26, 0.05, s * 0.18, 0.93, 0, "#5fd444"); p(0.13, 0.13, 0.13, s * 0.18, 1.08, 0, "#ffd23f"); } q.position.set(x, 0, z); q.scale.setScalar(1.05 - i * 0.1); j.g.add(q); return q; });
    const ovni = new THREE.Group(); ovni.add(new THREE.Mesh(new THREE.SphereGeometry(0.75, 28, 16, 0, 6.3, 0, 1.6), brilloso({ color: "#9ff3ff", roughness: 0.1, transparent: true, opacity: 0.75, fog: false })), new THREE.Mesh(new THREE.SphereGeometry(1.6, 36, 12).scale(1, 0.24, 1), brilloso({ color: "#c9ccdf", roughness: 0.3, fog: false }))); for (let i = 0; i < 8; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(i % 2 ? "#ff62e0" : "#ffe066").multiplyScalar(1.5), fog: false })); m.position.set(Math.cos(i * 0.785) * 1.32, -0.13, Math.sin(i * 0.785) * 1.32); ovni.add(m); } j.g.add(ovni);
    const pl = (r: number, x: number, y: number, z: number, c: string) => { add(new THREE.SphereGeometry(r, 40, 28), x, y, z, brilloso({ color: c, roughness: 0.6, fog: false })).userData.linea = true; }; pl(6, 9, 9.5, -44, "#ff9a4d"); pl(2.1, -6.4, 9.4, -36, "#5ee0c8"); for (const [r, w, c] of [[8.4, 0.75, "#ffd9a0"], [10, 0.5, "#ffb87a"]] as [number, number, string][]) { const an = add(acabado.tinta ? new THREE.RingGeometry(r - w, r + w, 72) : new THREE.TorusGeometry(r, w, 2, 64), 9, 9.5, -44, brilloso({ color: c, fog: false, side: THREE.DoubleSide })); an.rotation.set(acabado.tinta ? -1.25 : 1.25, 0.3, 0); an.userData.linea = true; }
    const g = j.fin(); return { g, luz: { arriba: "#120b36", abajo: "#5a34ad", sol: "#ffffff", solI: 3, hemi: ["#b0a4ff", "#4a3f80", 1.1], niebla: [40, 120], estrellas: true }, anim: (t) => { mar.forEach((q, i) => { q.position.y = Math.abs(Math.sin(t * 5 + i * 1.3)) * 0.22; q.rotation.y = Math.sin(t * 1.4 + i) * 0.4 - Math.sign(q.position.x) * 0.5; }); ovni.position.set(Math.sin(t * 0.6) * 5, 5.6 + Math.sin(t * 1.7) * 0.4, -17); ovni.rotation.set(0.18, t * 1.8, Math.sin(t * 0.6) * 0.16); ban.rotation.y = Math.sin(t * 2.4) * 0.16; } }; },
  laboratorio: () => { const j = new Juguete(); j.caja(0, -0.52, 5, 13, 0.5, 22, "#a9bfd0"); for (let x = -6; x <= 6; x++) for (let z = -3; z <= 9; z++) if ((x + z) % 2) j.caja(x, -0.5, z - 1.5, 0.98, 0.5, 0.98, "#7f9db6");
    j.caja(0, 0, -5.2, 13, 6.2, 0.4, "#3aa3b8"); j.caja(-6.4, 0, 5, 0.4, 6.2, 21, "#338fa8"); j.caja(6.4, 0, 5, 0.4, 6.2, 21, "#338fa8"); j.caja(0, 0, -4.96, 13, 1.1, 0.12, "#c3d3de"); j.caja(0, 1.1, -4.93, 13, 0.12, 0.16, "#ffcf2b"); for (const y of [5.35, 5.75]) j.caja(0, y, -4.7, 12.6, 0.24, 0.24, y > 5.5 ? "#ffcf2b" : "#ff8a5c");
    j.caja(-0.3, 1.85, -4.95, 4.7, 2.75, 0.14, "#dfe8ef"); j.caja(-0.3, 1.98, -4.9, 4.44, 2.49, 0.14, "#1c3f7d"); j.letrero("E = mc²", -1.2, 3.9, -4.8, 2.1, 0.6, "#8fe9ff"); j.letrero("café + sueño = yo", -0.3, 2.5, -4.8, 3.9, 0.5, "#ffe066"); j.poster("foco", 1.15, 3.7, -4.86, 1.05, "#1c3f7d", "#1c3f7d"); j.letrero("PELIGRO\ngenio trabajando", 4.35, 5, -4.9, 2.9, 0.86, "#22242e", "#ffd23f");
    // mesa con matraces, tubos de ensayo y microscopio
    j.caja(-4.3, 0, -3.5, 3.3, 1.15, 1.3, "#d3dfe8"); j.caja(-4.3, 1.15, -3.5, 3.5, 0.12, 1.5, "#5b6b86"); for (let i = 0; i < 3; i++) { j.caja(-5.35 + i * 1.05, 0.62, -2.83, 0.9, 0.38, 0.06, "#aebfcc"); j.caja(-5.35 + i * 1.05, 0.78, -2.78, 0.3, 0.06, 0.06, "#5b6b86"); }
    for (const [x, z, s, c] of [[-5.4, -3.6, 1.15, "#ff62c0"], [-4.75, -3.2, 0.85, "#5fe07a"], [-3.1, -3.3, 1, "#ffb52e"]] as [number, number, number, string][]) { j.cil(x, 1.27, z, 0.32 * s, 0.46 * s, c, 0.11 * s); j.cil(x, 1.27 + 0.46 * s, z, 0.1 * s, 0.24 * s, "#dff4ff"); j.cil(x, 1.27 + 0.7 * s, z, 0.14 * s, 0.05, "#dff4ff"); }
    j.caja(-3.95, 1.27, -3.9, 0.95, 0.1, 0.24, "#a5673b"); j.caja(-3.95, 1.6, -3.9, 0.95, 0.07, 0.24, "#a5673b"); for (let i = 0; i < 4; i++) j.cil(-4.28 + i * 0.22, 1.3, -3.9, 0.07, 0.52, ["#4aa3ff", "#ff5e57", "#ffd23f", "#9d7bff"][i]);
    j.caja(-3.9, 1.27, -3.1, 0.5, 0.09, 0.42, "#22242e"); j.caja(-3.9, 1.36, -3.26, 0.12, 0.62, 0.12, "#f4f9fc"); { const m = j.caja(-3.9, 1.72, -3.08, 0.16, 0.5, 0.16, "#4a5568"); m.rotation.x = 0.4; }
    // cerebro en su tanque, cadena de ADN y repisa con frascos
    j.cil(4.5, 0, -3.5, 1.12, 0.45, "#5b6b86"); j.cil(4.5, 3.5, -3.5, 1.12, 0.36, "#5b6b86"); j.cil(4.5, 3.86, -3.5, 0.3, 0.7, "#8b97ad"); const vidrio = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 0.98, 3.05, 32, 1, true), new THREE.MeshBasicMaterial({ color: "#7dffb8", transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false })); vidrio.position.set(4.5, 1.97, -3.5); j.g.add(vidrio);
    const seso = new THREE.Mesh(planoSprite("cerebro", 1.15), new THREE.MeshBasicMaterial({ map: texSprite("cerebro"), alphaTest: 0.5, side: THREE.DoubleSide })); j.g.add(seso); const bur = new THREE.InstancedMesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshBasicMaterial({ color: "#d9ffe9" }), 22), o = new THREE.Object3D(); bur.frustumCulled = false; j.g.add(bur);
    const adn = new THREE.Group(); for (let i = 0; i < 11; i++) { const a = i * 0.58, y = i * 0.23; for (const s of [0, Math.PI]) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10), plastico(s ? "#ff5e8a" : "#4aa3ff")); m.position.set(Math.cos(a + s) * 0.42, y, Math.sin(a + s) * 0.42); adn.add(m); } const b = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.05, 0.05), plastico("#ffffff")); b.position.y = y; b.rotation.y = -a; adn.add(b); } adn.position.set(2.75, 0.62, -4.1); j.g.add(adn); j.cil(2.75, 0, -4.1, 0.55, 0.4, "#22242e", 0.42);
    for (const [y, k] of [[1.7, 0], [2.9, 3]]) { j.caja(-5, y, -4.8, 1.9, 0.1, 0.5, "#5b6b86"); for (let i = 0; i < 3; i++) { j.cil(-5.6 + i * 0.6, y + 0.1, -4.75, 0.2, 0.5, ["#ffd23f", "#9d7bff", "#5ef2ff", "#ff8a5c", "#7cff6b", "#ff8ad4"][i + k]); j.cil(-5.6 + i * 0.6, y + 0.6, -4.75, 0.21, 0.09, "#22242e"); } }
    for (const [n, x, z, c] of [["cohete", -1, -1.2, "#2b3a8c"], ["planeta", 1, -0.6, "#22242e"], ["calavera", -1, 2.4, "#ff5e57"], ["llave", 1, 3, "#2bb39a"]] as [string, number, number, string][]) j.poster(n, x * 6.15, 3, z, 1.5, c, "#fffaf0", (-x * Math.PI) / 2);
    const g = j.fin(); punto(g, 3.6, 2, -2.2, "#6dffb0", 14, 8); punto(g, 0, 4.8, 1, "#f2fbff", 12, 16); return { g, interior: true, luz: { ...CIELO_J, solI: 1.7, hemi: ["#eef8ff", "#7f98ac", 0.95], dir: [2, 4.5, 9] }, anim: (t) => { adn.rotation.y = t * 0.9; seso.position.set(4.5, 2 + Math.sin(t * 1.3) * 0.16, -3.5); seso.rotation.z = Math.sin(t * 0.9) * 0.12; for (let i = 0; i < 22; i++) { const u = (t * (0.24 + azar(i, 2) * 0.2) + azar(i, 1)) % 1, a = azar(i, 3) * 6.28; o.position.set(4.5 + Math.cos(a) * 0.72 * azar(i, 4) + Math.sin(t * 2 + i) * 0.04, 0.55 + u * 2.8, -3.5 + Math.sin(a) * 0.72); o.scale.setScalar(0.5 + azar(i, 5)); o.updateMatrix(); bur.setMatrixAt(i, o.matrix); } bur.instanceMatrix.needsUpdate = true; } }; },
  sala: () => { const j = new Juguete(); j.piso(13, -5.2, 16, "#cf9058", "#c1824b"); j.caja(0, 0, 0.4, 5.6, 0.05, 5.2, "#e8604f"); j.caja(0, 0.02, 0.4, 4.7, 0.05, 4.3, "#ffe1b0"); j.caja(0, 0.04, 0.4, 3.5, 0.05, 3.1, "#e8604f");
    j.caja(0, 0, -5.2, 13, 6.2, 0.4, "#7fcfb4"); j.caja(-6.4, 0, 5, 0.4, 6.2, 21, "#6fc2a6"); j.caja(6.4, 0, 5, 0.4, 6.2, 21, "#6fc2a6"); j.caja(0, 0, -4.96, 13, 0.5, 0.14, "#ffffff"); j.caja(0, 5.7, -4.94, 13, 0.24, 0.18, "#ffffff");
    // ventana con cortinas
    j.caja(-0.1, 1.85, -4.98, 3.5, 2.85, 0.14, "#ffffff"); j.caja(-0.1, 2, -4.93, 3.2, 2.55, 0.12, "#a5e4ff", false, true); j.caja(-0.1, 2, -4.85, 0.1, 2.55, 0.08, "#ffffff"); j.caja(-0.1, 3.22, -4.85, 3.2, 0.1, 0.08, "#ffffff"); for (const s of [-1, 1]) for (let i = 0; i < 3; i++) j.caja(-0.1 + s * (1.62 + i * 0.27), 1.45, -4.76 + (i % 2) * 0.06, 0.27, 3.45, 0.14, i % 2 ? "#ff9d6e" : "#ff8a5c"); j.caja(-0.1, 4.88, -4.7, 5.2, 0.12, 0.14, "#8a5a34"); j.planta(-0.9, -4.5, 0.75); j.planta(0.9, -4.55, 0.65);
    // sillón, tele, mesa con pizza y librero
    j.caja(-4.2, 0.22, -3.5, 3.1, 0.62, 1.5, "#4a7be0"); j.caja(-4.2, 0.5, -4.25, 3.1, 1.35, 0.42, "#3f6bd0"); for (const d of [-1.62, 1.62]) j.caja(-4.2 + d, 0.2, -3.5, 0.36, 1.02, 1.6, "#3f6bd0"); for (const d of [-0.72, 0.72]) j.caja(-4.2 + d, 0.84, -3.45, 1.38, 0.2, 1.35, "#5c8cf0"); for (const [x, c, r] of [[-5.1, "#ffd23f", 0.2], [-3.3, "#ff8ad4", -0.24]] as [number, string, number][]) { const m = j.caja(x, 1.04, -3.85, 0.7, 0.7, 0.24, c); m.rotation.z = r; }
    j.caja(4.4, 0, -4.2, 3.2, 0.82, 1, "#a5673b"); for (const d of [-0.78, 0.78]) j.caja(4.4 + d, 0.14, -3.68, 1.4, 0.54, 0.06, "#8a5a34"); j.poster("control", 4.3, 2, -4.3, 1.95, "#1a3cff", "#22242e", -0.16, true); j.caja(4.3, 0.82, -4.3, 0.7, 0.16, 0.4, "#22242e"); j.cil(5.6, 0.82, -4.2, 0.14, 0.42, "#ffcf2b", 0.18);
    j.caja(3.9, 0.52, -1.3, 1.9, 0.12, 1.1, "#a5673b"); for (const x of [-0.8, 0.8]) for (const z of [-0.42, 0.42]) j.caja(3.9 + x, 0, -1.3 + z, 0.12, 0.52, 0.12, "#8a5a34"); { const p = j.poster("pizza", 3.6, 0.69, -1.3, 0.8, "#fff3dc", "#e9cfa0"); p.rotation.set(-Math.PI / 2, 0, 0.3); } j.cil(4.5, 0.64, -1.15, 0.12, 0.28, "#ff5e57"); j.cil(4.5, 0.92, -1.15, 0.13, 0.04, "#ffffff");
    j.farol(-5.9, -1.4, 2.5); for (const [n, x, y, s, c] of [["corazon", -3.1, 4.1, 1, "#fff3dc"], ["sol", -4.6, 3.6, 1.35, "#bfeaff"], ["casa", 3.2, 4.4, 1.05, "#ffe1b0"], ["trofeo", 5, 4.2, 1.2, "#ff8a5c"]] as [string, number, number, number, string][]) j.poster(n, x, y, -4.93, s, c, "#8a5a34");
    for (const s of [-1, 1]) { j.caja(s * 6, 0, 2.4, 0.5, 3.4, 2.6, "#a5673b"); for (let i = 0; i < 3; i++) for (let k = 0; k < 9; k++) j.caja(s * 5.72, 0.2 + i * 1.08, 1.35 + k * 0.26, 0.3, 0.5 + azar(k, i) * 0.3, 0.22, ["#ff5e57", "#ffd23f", "#4aa3ff", "#40c274", "#ff8ad4", "#7c5cff", "#fffaf0"][Math.floor(azar(k, i + 5) * 7)]); j.planta(s * 5.6, 0.2, 1.1); }
    const g = j.fin(); punto(g, -5.4, 2.8, -1.2, "#ffd79a", 16, 9); punto(g, 0, 4.6, 1, "#fff0d0", 14, 16); return { g, interior: true, luz: { ...CIELO_J, solI: 1.75, hemi: ["#fff4e0", "#b89a78", 1], dir: [2, 4.5, 9] } }; },
  volcan: () => { const j = new Juguete(), [roca, cumbre] = acabado.tinta ? ["#8d5f80", "#ad7a94"] : ["#4a3444", "#5d4256"]; j.caja(0, -1.2, -8, 60, 0.6, 64, "#ff6a1a", false, true); for (let i = 0; i < 11; i++) j.caja(0, -0.5, 16 - i * 4.2, 5, 0.5, 4, ["#ffcf2b", "#4aa3ff", "#40c274", "#ff62c0"][i % 4], true);
    for (const [x, z, h] of [[-7, -4, 5], [7, -7, 7], [-9, -14, 9], [9, 3, 4], [-7, 6, 3], [6, -17, 6]]) { j.caja(x, -1, z, 3.4, h, 3.4, roca, true); j.caja(x, h - 1, z, 2, 1.2, 2, cumbre); } for (let i = 0; i < 9; i++) j.cil(0, i * 1.5 - 1, -36, 13 - i * 1.15, 1.6, i > 7 ? "#ff8a2a" : roca, 12 - i * 1.15);
    const g = j.fin(); punto(g, -4, 1, 0, "#ff7a2a", 30, 14); punto(g, 4, 1, -4, "#ff7a2a", 30, 14); return { g, luz: { arriba: acabado.tinta ? "#8a2f63" : "#3d1638", abajo: "#ff8748", sol: "#ffe0b8", solI: 2.7, hemi: ["#ffc4a0", "#b0502a", 1.2], niebla: [30, 80] } }; },
  plaza: () => { const j = new Juguete(); j.caja(0, -0.5, -6, 46, 0.5, 54, "#e9dcc0"); for (let x = -5; x <= 5; x++) for (let z = -5; z <= 4; z++) if ((x + z) % 2) j.caja(x * 2, 0, z * 2, 1.96, 0.03, 1.96, "#d8b98a");
    j.caja(0, 0, -13, 21, 7.4, 4, "#f2b630"); j.caja(0, 7.4, -13, 21.8, 0.6, 4.6, "#fff6e0"); j.caja(0, 8, -13, 5, 2.6, 3.4, "#f2b630"); j.caja(0, 10.6, -13, 5.6, 0.5, 4, "#fff6e0"); j.cil(0, 11.1, -13, 1.5, 1.7, "#d9553b", 0.15);
    const reloj = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.14, 32).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#ffffff" })); reloj.position.set(0, 9.3, -11.25); j.g.add(reloj); j.caja(0, 9.3, -11.15, 0.1, 0.55, 0.05, "#2e2622"); j.caja(0.2, 9.25, -11.15, 0.45, 0.1, 0.05, "#2e2622");
    for (let i = -3; i <= 3; i++) { const x = i * 2.85; j.caja(x, 0, -10.95, 1.8, 3.7, 0.12, "#a8452c"); const arco = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.12, 28).rotateX(Math.PI / 2), plastico("#a8452c", 0.5)); arco.position.set(x, 3.7, -10.95); j.g.add(arco); j.caja(x + 1.42, 0, -10.8, 0.42, 5.2, 0.42, "#fff6e0"); j.caja(x, 5.6, -10.95, 1.1, 1.2, 0.12, "#8fd3e8"); }
    for (const s of [-1, 1]) { j.arbol(s * 6.4, -4.5, "#2fa34d"); j.arbol(s * 7, 4, "#38b557"); j.caja(s * 4.3, 0, -2.4, 0.9, 0.7, 2.4, "#fffaf0"); j.caja(s * 4.3, 0.7, -2.4, 1, 0.14, 2.6, "#1f9d62"); j.cil(s * 3.6, 0, -6.6, 0.1, 4.2, "#2e2622"); j.caja(s * 3.6, 4.2, -6.6, 0.5, 0.6, 0.5, "#ffe9a8", false, true); }
    const col = ["#ff5e57", "#ffd23f", "#2fb4a0", "#ff8ad4", "#4aa3ff"], ban: THREE.Mesh[] = [];
    for (let f = 0; f < 3; f++) for (let i = 0; i < 15; i++) { const u = i / 14 - 0.5, m = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.72), solido({ color: col[(i + f) % 5], side: THREE.DoubleSide })); m.position.set(u * 13, 5.4 + f * 0.5 + u * u * 4.4, -3 - f * 3); ban.push(m); j.g.add(m); }
    const g = j.fin(), nb = nubes(g, 19, "#ffffff", true); return { g, luz: { ...CIELO_J, arriba: "#2b8fe6", abajo: "#ffeccb", sol: "#ffefcc" }, anim: (t) => { nb(t); ban.forEach((m, i) => { m.rotation.x = Math.sin(t * 3 + i * 0.7) * 0.28; }); } }; },
  cenote: () => { const j = new Juguete(); j.caja(0, -1.6, -8, 40, 0.5, 40, "#12b3cc"); j.caja(0, -1.2, 5, 7, 1.2, 15, "#e8cf9d", true); j.caja(0, -1.2, -3, 4.6, 0.7, 1.4, "#cdb282", true); j.caja(0, -1.2, -4.2, 4.6, 0.3, 1.2, "#b89c6c", true);
    for (let i = 0; i < 17; i++) { const a = Math.PI * (0.02 + (i / 16) * 0.96), x = Math.cos(a) * 11.5, z = -5 - Math.sin(a) * 11, h = 6 + azar(i, 1) * 3; j.caja(x, -1.6, z, 3.2, h, 3.2, i % 2 ? "#b9a98c" : "#a8977b"); for (let k = 0; k < 3; k++) j.caja(x * 0.97, k * 2.1 - 0.9 + azar(i, k + 4), z + 0.5, 2.5 + azar(i, k) * 0.9, 0.5, 2.8, k % 2 ? "#c9b998" : "#96866c"); j.caja(x, h - 1.6, z, 3.5, 0.7, 3.5, "#3faa4e", true); for (let k = 0; k < 3; k++) { const vx = x * 0.84 + (k - 1) * 0.9, vz = z + 1.7 * (z < -12 ? 1 : 0.4), l = 2 + azar(i, k) * 3; j.caja(vx, h - 1.6 - l, vz, 0.17, l, 0.17, "#2f9440"); for (let q = 0; q < l; q += 0.7) j.caja(vx + (q % 1.4 ? 0.13 : -0.13), h - 1.9 - q, vz + 0.08, 0.26, 0.2, 0.1, q % 2.1 > 1.4 ? "#ff8ad4" : "#4cc95f"); } }
    for (const s of [-1, 1]) { j.caja(s * 7.6, -1.6, 4, 4.4, 5, 14, "#b9a98c"); j.caja(s * 7.6, 3.4, 4, 4.8, 0.7, 14, "#3faa4e", true); for (const z of [-1.7, 3]) { j.cil(s * 2.95, 0, z, 0.12, 1.5, "#8a5a34"); j.caja(s * 2.95, 1.5, z, 0.42, 0.5, 0.42, "#ffd98a", false, true); j.caja(s * 2.95, 2, z, 0.54, 0.1, 0.54, "#8a5a34"); } j.planta(s * 3.05, 0.6, 1); }
    // nenúfares, piedras y rayos de sol que entran por la abertura
    const lirio = [[-2.6, -6], [1.9, -7.4], [3.8, -5.6], [-4.4, -8.6], [-1, -9.6], [4.8, -9.4]].map(([x, z], i) => { const q = new THREE.Group(), h = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.07, 26, 1, false, 0.3, 5.7), plastico("#37b257")); q.add(h); for (let k = 0; k < 6; k++) { const m = new THREE.Mesh(bloque(0.14, 0.26, 0.07, 2, 0.03), plastico(i % 2 ? "#ff8ad4" : "#ffffff")); m.position.set(Math.cos(k) * 0.13, 0.15, Math.sin(k) * 0.13); m.rotation.set(Math.sin(k) * 0.6, -k, -Math.cos(k) * 0.6); q.add(m); } q.position.set(x, -1.05, z); j.g.add(q); return q; });
    for (let i = 0; i < 9; i++) { const a = azar(i, 1) * 6.28; j.caja(Math.cos(a) * 8.2, -1.6, -5 + Math.sin(a) * 6.4, 1.3 + azar(i, 2), 0.9 + azar(i, 3) * 0.8, 1.2, "#8f8068"); } const ray = [-3.4, 0.4, 3.8].map((x, i) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1.8 + i * 0.3, 14, 24, 1, true), new THREE.MeshBasicMaterial({ color: "#fff6c8", transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); m.position.set(x, 5, -9 - i); m.rotation.z = 0.2; j.g.add(m); return m; });
    const ola = Array.from({ length: 12 }, (_, i) => { const m = j.caja(-8 + ((i * 5) % 17), -1.09, -5.6 - (i % 5) * 2.2, 1.9, 0.04, 0.16, "#c8fbff"); m.castShadow = false; return [m, m.position.x] as [THREE.Mesh, number]; });
    const g = j.fin(), nb = nubes(g, 17, "#ffffff", true); punto(g, 0, 1.4, -8, "#5ff0e0", 34, 18); return { g, luz: { ...CIELO_J, arriba: "#58c4f5", abajo: "#d2f8ff", hemi: ["#dcfbff", "#5fa8a4", 1.3] }, anim: (t) => { nb(t); lirio.forEach((q, i) => { q.position.y = -1.05 + Math.sin(t * 1.6 + i) * 0.04; q.rotation.y = t * 0.15 + i; }); ray.forEach((m, i) => { (m.material as THREE.MeshBasicMaterial).opacity = 0.1 + Math.sin(t * 0.9 + i * 2) * 0.05; }); ola.forEach(([m, x], i) => { m.position.x = x + Math.sin(t * 0.9 + i) * 0.5; m.scale.x = 0.7 + Math.sin(t * 1.3 + i * 2) * 0.35; }); } }; },
  playa: () => { const j = new Juguete(); j.caja(0, -0.5, 4, 40, 0.5, 26, "#ffe09a", true); j.caja(0, -0.52, -10.2, 80, 0.36, 3.4, "#ffeec2"); j.caja(0, -0.75, -31, 90, 0.5, 44, "#1ea4ee"); j.caja(0, -0.74, -12, 90, 0.52, 7, "#46cdf4");
    for (const [x, z] of [[-3.7, -4.4], [4.6, -7], [6, 5], [-7, 6], [-7, -6]]) { for (let i = 0; i < 6; i++) j.cil(x + i * i * 0.05, i * 0.72, z, 0.25 - i * 0.012, 0.78, i % 2 ? "#b57a45" : "#a2683a"); const cx = x + 1.35; for (let i = 0; i < 8; i++) { const a = i * 0.785, m = j.caja(cx + Math.cos(a) * 0.95, 4.2, z + Math.sin(a) * 0.95, 2.1, 0.13, 0.62, i % 2 ? "#35b04a" : "#4cc95f"); m.rotation.set(0, -a, -0.32, "YXZ"); } for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), plastico("#7d4f2a")); m.position.set(cx + Math.cos(i * 2) * 0.28, 3.98, z + Math.sin(i * 2) * 0.28); j.g.add(m); } }
    // sombrilla a rayas, toalla, castillo de arena, tablas, pelota y puesto de cocos
    j.cil(3, 0, -2.6, 0.07, 2.9, "#ffffff"); for (let i = 0; i < 12; i++) { const m = new THREE.Mesh(new THREE.ConeGeometry(1.75, 0.8, 4, 1, false, (i / 12) * 6.2832, 0.5236), plastico(i % 2 ? "#ffffff" : "#ff5a4d")); (m.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide; m.position.set(3, 3, -2.6); m.castShadow = true; j.g.add(m); } for (let i = 0; i < 5; i++) j.caja(3, 0, -3.3 + i * 0.46, 1.2, 0.07, 0.46, i % 2 ? "#ffffff" : "#4aa3ff"); j.caja(3, 0.05, -3.4, 0.8, 0.2, 0.36, "#ffcf2b");
    j.caja(-2.7, 0, -2.6, 1.7, 0.6, 1.2, "#f2c878"); for (const [x, z] of [[-3.45, -2.1], [-1.95, -2.1], [-3.45, -3.1], [-1.95, -3.1]]) { j.cil(x, 0, z, 0.3, 1.05, "#f7d48c"); j.cil(x, 1.05, z, 0.34, 0.45, "#f2c878", 0.03); } j.cil(-2.7, 0.6, -2.6, 0.36, 0.75, "#f7d48c"); j.cil(-2.7, 1.35, -2.6, 0.4, 0.5, "#f2c878", 0.03); j.caja(-2.7, 0, -1.98, 0.42, 0.42, 0.08, "#a87c3a"); j.caja(-2.58, 2.02, -2.6, 0.28, 0.2, 0.03, "#ff4f8b"); j.cil(-2.7, 1.8, -2.6, 0.02, 0.42, "#ffffff");
    for (const [x, c, d] of [[4.6, "#ff62c0", 0.12], [5.3, "#12c4b4", -0.06]] as [number, string, number][]) { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18).scale(0.36, 1.35, 0.08), plastico(c, 0.22)); m.position.set(x, 1.2, -3.8); m.rotation.z = d; m.castShadow = true; j.g.add(m); const r = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18).scale(0.09, 1.3, 0.095), plastico("#ffffff", 0.22)); r.position.copy(m.position); r.rotation.z = d; j.g.add(r); } const pel = new THREE.Mesh(new THREE.SphereGeometry(0.4, 28, 20), plastico("#ffffff", 0.2)); for (let i = 0; i < 6; i += 1) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.404, 10, 20, i * 1.0472, 0.5236), plastico(["#ff5e57", "#ffd23f", "#4aa3ff"][i % 3], 0.2)); pel.add(m); } pel.castShadow = true; j.g.add(pel);
    for (const s of [-1, 1]) { j.caja(s * 2.2, 0, 1.6 * s + 1, 0.3, 0.09, 0.3, "#ff8a5c"); for (let i = 0; i < 5; i++) { const m = j.caja(s * 2.2 + Math.cos(i * 1.257) * 0.22, 0, 1.6 * s + 1 + Math.sin(i * 1.257) * 0.22, 0.26, 0.08, 0.14, "#ff8a5c"); m.rotation.y = -i * 1.257; } }
    const barco = [[-5, -24, "#ff5a4d", 1], [7, -31, "#ffcf2b", 1.35]].map(([x, z, c, e]) => { const q = new THREE.Group(), p = (w: number, h: number, d: number, px: number, py: number, k: string) => { const m = new THREE.Mesh(bloque(w, h, d, 2, 0.08), plastico(k)); m.position.set(px, py, 0); q.add(m); return m; }; p(3.2, 0.6, 1.2, 0, 0.3, c as string); p(2.7, 0.22, 1, 0, 0.7, "#ffffff"); p(0.12, 3.4, 0.12, 0, 2.2, "#a2683a"); const v = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(1.7, 0), new THREE.Vector2(0, 2.7)]), vela = new THREE.Mesh(new THREE.ShapeGeometry(v), solido({ color: "#ffffff", side: THREE.DoubleSide })); vela.position.set(0.12, 1.1, 0); const v2 = vela.clone(); v2.scale.set(-0.75, 0.85, 1); v2.position.x = -0.12; q.add(vela, v2); q.position.set(x as number, -0.3, z as number); q.scale.setScalar(e as number); j.g.add(q); return q; });
    j.caja(-13, -0.4, -36, 12, 2.4, 6, "#40c274", true); j.caja(-14, 2, -36, 7, 1.8, 4, "#4fd083", true); j.caja(15, -0.4, -40, 9, 1.8, 6, "#40c274", true); const ola = Array.from({ length: 16 }, (_, i) => { const m = j.caja(-12 + ((i * 7) % 25), -0.27, -11.6 - (i % 6) * 2.6, 3 + azar(i, 1) * 1.6, 0.05, 0.2, "#eefcff"); m.castShadow = false; return [m, m.position.z, m.position.x] as [THREE.Mesh, number, number]; }), espuma = j.caja(0, -0.24, -9.4, 60, 0.07, 0.42, "#ffffff"); espuma.castShadow = false;
    const gav = Array.from({ length: 5 }, (_, i) => { const q = new THREE.Group(); for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.05, 0.2).translate(s * 0.27, 0, 0), solido({ color: "#ffffff" })); m.userData.s = s; q.add(m); } j.g.add(q); return q; });
    const g = j.fin(), nb = nubes(g, 15, "#ffffff", true); return { g, luz: { ...CIELO_J, abajo: "#d9f7ff", niebla: [44, 120] }, anim: (t) => { nb(t); pel.position.set(-2.4, 0.42 + Math.abs(Math.sin(t * 2.6)) * 0.55, 0.2); pel.rotation.set(t * 2, 0.4, t); barco.forEach((q, i) => { q.position.x += 0; q.rotation.z = Math.sin(t * 1.3 + i) * 0.05; q.position.y = -0.3 + Math.sin(t * 1.5 + i * 2) * 0.1; }); ola.forEach(([m, z, x], i) => { m.position.z = z + ((t * 0.7 + azar(i, 3) * 3) % 2.6); m.position.x = x + Math.sin(t * 0.5 + i) * 0.4; m.scale.x = 0.6 + Math.sin(t * 1.2 + i * 2) * 0.35; }); espuma.position.z = -9.3 + Math.sin(t * 1.2) * 0.42; gav.forEach((q, i) => { q.position.set(-7 + ((t * 1.1 + i * 3.4) % 15), 5.4 + Math.sin(t + i * 2) * 0.5 + (i % 3) * 0.8, -15 - i * 1.6); q.children.forEach((m) => { m.rotation.z = m.userData.s * Math.sin(t * 7 + i) * 0.55; }); }); } }; },
};
export const crearEscena = (craft: boolean, n: string) => { const M = craft ? CRAFT : BLOCKS; return conAmbiente(n, (M[n] ?? M[craft ? "pradera" : "parque"])()); };

// ------------------------------------------------------------------ carreras (parkour / obby): un salto cada T segundos
export const T_SALTO = 0.66;
export const PASO = 3.5;
type Punto = { x: number; y: number; z: number };
const pt = (i: number): Punto => ({ x: i < 1 ? 0 : (azar(i, 7) - 0.5) * 3.4, y: Math.round((ruido(i / 3, 4) - 0.3) * 5), z: -i * PASO });
export const recorrido = (t: number) => {
  const q = Math.max(0, t) / T_SALTO, i = Math.floor(q), u = q - i, a = pt(i), b = pt(i + 1), aire = clamp((u - 0.3) / 0.7), k = u < 0.3 ? u * 0.55 : lerp(0.165, 1, aire);
  return { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, suave(aire)) + Math.sin(aire * Math.PI) * 1.05, z: lerp(a.z, b.z, k), aire, giro: Math.atan2(b.x - a.x, b.z - a.z) };
};
const BIOMA: Record<string, string[]> = { pradera: ["pasto", "tronco", "hojas", "pasto"], aldea: ["adoquin", "tablas", "ladrillo", "libros"], cueva: ["piedra", "diamante", "oro", "adoquin"], infierno: ["roca", "obsidiana", "rubi", "roca"], nieve: ["nevado", "nieve", "nevado", "lanaAzul"], desierto: ["arena", "arenisca", "arena", "oro"], noche: ["pasto", "brillo", "lanaMor", "tronco"], casa: ["tablas", "libros", "lanaRoja", "vidrio"], cielo: ["lanaBla", "cerezo", "vidrio", "lanaAma"], piramide: ["arenisca", "piedra", "pasto", "arenisca"], cenote: ["piedra", "hojas", "arenisca", "vidrio"] };
const COLOR: Record<string, string[]> = { parque: ["#5cc84a", "#ffcf2b", "#ff62c0", "#4aa3ff"], ciudad: ["#ff6b4a", "#3f8cff", "#ffc531", "#c9ced8"], cuarto: ["#7c5cff", "#ff5a4d", "#fff1c9", "#49b0ff"], escuela: ["#ffd98a", "#2c9e6f", "#4aa3ff", "#ff5a4d"], espacio: ["#a59ed0", "#7c5cff", "#58c7ff", "#ff62c0"], volcan: ["#ffcf2b", "#ff7a2a", "#6a4560", "#ff4040"], playa: ["#ffe09a", "#2fb4f0", "#40c274", "#ff8a5c"], plaza: ["#f2b630", "#d9553b", "#2fb4a0", "#fff6e0"], cenote: ["#18b6c9", "#3faa4e", "#e8cf9d", "#58c4f5"], laboratorio: ["#8fd3e4", "#5fe07a", "#ffcf2b", "#ff62c0"], sala: ["#ff8a5c", "#7fcfb4", "#ffe1b0", "#4a7be0"] };
/** monedas en el aire de cada salto (desaparecen al tocarlas) y polvo al aterrizar */
const extrasCarrera = (g: THREE.Group, craft: boolean, n: number) => {
  const N = n * 3, geo = craft ? new THREE.BoxGeometry(0.25, 0.25, 0.07) : new THREE.CylinderGeometry(0.15, 0.15, 0.06, 20).rotateX(Math.PI / 2), mon = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: "#ffc928", emissive: "#a86400", emissiveIntensity: 0.55, roughness: 0.3 }), N);
  const P = 12, pol = new THREE.InstancedMesh(new THREE.BoxGeometry(0.13, 0.13, 0.13), new THREE.MeshBasicMaterial({ color: craft ? "#efe6d2" : "#ffffff", transparent: true, opacity: 0.85 }), P), o = new THREE.Object3D(); mon.frustumCulled = pol.frustumCulled = false; mon.castShadow = true; g.add(mon, pol);
  return (t: number) => {
    for (let i = 0; i < N; i++) { const tm = (Math.floor(i / 3) + 0.48 + (i % 3) * 0.17) * T_SALTO, r = recorrido(tm), d = t - tm; o.position.set(r.x, r.y + 0.75 + Math.max(0, d) * 5, r.z); o.rotation.set(0, t * 4 + i * 0.5, 0); o.scale.setScalar(d > 0.1 ? 0.0001 : d > -0.04 ? Math.max(0.0001, 1 - (d + 0.04) * 7) : 1); o.updateMatrix(); mon.setMatrixAt(i, o.matrix); }
    const k = Math.floor(t / T_SALTO), e = (t - k * T_SALTO) / 0.38, b = recorrido(k * T_SALTO + 0.001);
    for (let i = 0; i < P; i++) { const a = (i / P) * 6.28, v = 0.25 + e * (0.5 + azar(i, k) * 0.5); o.position.set(b.x + Math.cos(a) * v, b.y + 0.06 + e * (1 - e) * 1.2 * azar(i, k + 5), b.z + Math.sin(a) * v); o.rotation.set(a, e * 4, 0); o.scale.setScalar(k > 0 && e < 1 ? 1.2 * (1 - e) + 0.0001 : 0.0001); o.updateMatrix(); pol.setMatrixAt(i, o.matrix); }
    mon.instanceMatrix.needsUpdate = pol.instanceMatrix.needsUpdate = true;
  };
};
export const crearCarrera = (craft: boolean, shots: Shot[], total: number): Escena => {
  const n = Math.ceil(total / FPS / T_SALTO) + 16, shotDe = (i: number) => shots.find((s) => i * T_SALTO * FPS < s.b) ?? shots[shots.length - 1], g = new THREE.Group();
  if (craft) {
    const v = new Voxeles();
    for (let i = 0; i < n; i++) {
      const p = pt(i), b = BIOMA[shotDe(i).scene] ?? BIOMA.pradera, x = Math.round(p.x), m = b[i % 4], forma = i % 5;
      const [w, l] = i === 0 ? [2, 2] : forma === 0 ? [1, 1] : forma === 2 ? [0, 1] : forma === 3 ? [1, 0] : [0, 0]; v.caja(x - w, p.y - 1, p.z - l, x + w, p.y - 1, p.z + l, m);
      if (forma === 0) { v.caja(x, p.y - 3, p.z, x, p.y - 2, p.z, "tierra"); }
      for (const s of [-1, 1]) { if (azar(i, s + 20) > 0.42) continue; const ix = s * (7 + Math.round(azar(i, s) * 5)), iy = p.y - 4 + Math.round(azar(i, s + 3) * 7), r = 2 + Math.round(azar(i, s + 6)); for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) for (let dy = 0; dy < 4; dy++) if (Math.hypot(dx, dz) + dy * 0.8 < r + 0.4) v.set(ix + dx, iy - 1 - dy, p.z + dz, dy ? (dy > 1 ? "piedra" : "tierra") : b[0]); if (azar(i, s + 9) > 0.35) v.arbol(ix, iy, p.z, 4, i % 3 ? "hojas" : "cerezo"); }
    }
    for (let x = -26; x <= 26; x++) for (let z = 14; z > -n * PASO - 24; z--) { const s = shotDe(Math.max(0, -z / PASO)).scene; v.set(x, -11, z, s === "infierno" || s === "cueva" ? "lava" : "agua"); }
    g.add(v.malla()); return { g, luz: { ...DIA, niebla: [26, 78] }, anim: extrasCarrera(g, true, n) };
  }
  const j = new Juguete();
  for (let i = 0; i < n; i++) {
    const p = pt(i), c = COLOR[shotDe(i).scene] ?? COLOR.parque, w = i ? [2, 3, 1.6, 2.4][i % 4] : 5; j.caja(p.x, p.y - 0.5, p.z, w, 0.5, i ? 2 : 5, c[i % 4], w % 1 === 0);
    if (i % 6 === 3) j.caja(p.x, p.y - 1.6, p.z - PASO / 2, 1.1, 0.35, 0.8, "#ff2f3a", false, true);
    if (i % 5 === 4) for (const s of [-1, 1]) { j.caja(p.x + s * 1.9, p.y - 0.5, p.z, 0.16, 2.6, 0.16, "#ffffff"); j.caja(p.x + s * 2.35, p.y + 1.4, p.z, 0.8, 0.55, 0.08, c[(i + 1) % 4]); }
    for (const s of [-1, 1]) if (azar(i, s + 20) > 0.45) { const h = 5 + azar(i, s) * 11; j.caja(s * (8 + azar(i, s + 2) * 6), -11, p.z, 3, h, 3, c[(i + 2) % 4], true); }
  }
  j.caja(0, -11.5, (-n * PASO) / 2, 90, 0.5, n * PASO + 60, "#e8481c", false, true); const h = j.fin(); return { g: h, luz: { ...CIELO_J, niebla: [30, 85] }, anim: extrasCarrera(h, false, n) };
};
