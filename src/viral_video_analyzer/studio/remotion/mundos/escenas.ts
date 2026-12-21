// Escenarios. El corredor |x| <= 2 queda libre: por ahí camina el personaje y se mueve la cámara (que mira hacia -z).
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { FPS, Shot, azar, clamp, lerp, ruido, suave } from "./tipos";
import { Voxeles } from "./voxel";
import { plastico } from "./kit";

export type Luz = { arriba: string; abajo: string; sol: string; solI: number; hemi: [string, string, number]; niebla: [number, number]; dir?: number[]; astro?: "sol" | "luna"; estrellas?: boolean };
export type Escena = { g: THREE.Group; luz: Luz; interior?: boolean; anim?: (t: number) => void };
const DIA: Luz = { arriba: "#3f8fea", abajo: "#c4e6ff", sol: "#fff1d0", solI: 3.4, hemi: ["#cfe6ff", "#8a8f6a", 1.7], niebla: [26, 85], astro: "sol" };
const NOCHE: Luz = { arriba: "#0c1440", abajo: "#38478f", sol: "#a9c0ff", solI: 1.9, hemi: ["#7d92e6", "#38406a", 1.5], niebla: [16, 60], astro: "luna", estrellas: true };
const punto = (g: THREE.Group, x: number, y: number, z: number, c: string, i = 14, d = 11) => { const l = new THREE.PointLight(c, i, d, 1.6); l.position.set(x, y, z); g.add(l); };
const nubes = (g: THREE.Group, y: number, color: string, redonda: boolean) => {
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.92, fog: false }), h = new THREE.Group();
  for (let i = 0; i < 16; i++) { const w = 4 + azar(i, 1) * 7, d = 3 + azar(i, 2) * 4; const m = new THREE.Mesh(redonda ? new RoundedBoxGeometry(w, 1.6, d, 3, 0.7) : new THREE.BoxGeometry(w, 1, d), mat); m.position.set((azar(i, 3) - 0.5) * 80, y + azar(i, 4) * 7, -26 - azar(i, 5) * 34); h.add(m); }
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
  parque: ["#ff8fc0", 0.08, 55, -0.5, 1.2], cuarto: ["#ffffff", 0.025, 40, 0.08, 0.5], escuela: ["#ffffff", 0.025, 40, 0.08, 0.5], espacio: ["#c9c2ff", 0.05, 70, 0.1, 0.6], volcan: ["#ffb14a", 0.07, 150, 1.6, 0.7], playa: ["#ffffff", 0.05, 45, 0.25, 1.6], plaza: ["#ffd23f", 0.08, 80, -0.55, 1.1], ciudad: ["#ffffff", 0.05, 40, 0.15, 1.4],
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
    const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d, 1) * 0.07), brillo ? new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(1.5) }) : plastico(c, 0.45)); m.position.set(x, y + h / 2, z); m.castShadow = !brillo; m.receiveShadow = true; this.g.add(m);
    if (studs) for (let i = 0.5; i < w; i++) for (let k = 0.5; k < d; k++) this.st.push([x - w / 2 + i, y + h, z - d / 2 + k, c]);
    return m;
  }
  cil(x: number, y: number, z: number, r: number, h: number, c: string, r2 = r) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, h, 24), plastico(c, 0.45)); m.position.set(x, y + h / 2, z); m.castShadow = m.receiveShadow = true; this.g.add(m); }
  arbol(x: number, z: number, c = "#35b04a") { this.cil(x, 0, z, 0.28, 1.6, "#a2683a"); this.caja(x, 1.4, z, 2.4, 1.2, 2.4, c, true); this.caja(x, 2.6, z, 1.6, 1, 1.6, c); this.caja(x, 3.5, z, 0.9, 0.7, 0.9, c); }
  edificio(x: number, z: number, w: number, h: number, c: string) { this.caja(x, 0, z, w, h, w, c); this.caja(x, h, z, w + 0.3, 0.4, w + 0.3, "#f4f5f7", true); for (let y = 1.2; y < h - 0.8; y += 1.6) for (let i = 0; i < 3; i++) { this.caja(x - w / 3.2 + i * (w / 3.2), y, z + w / 2, w * 0.2, 0.95, 0.12, "#bfe9ff"); this.caja(x - Math.sign(x) * w / 2, y, z - w / 3.2 + i * (w / 3.2), 0.12, 0.95, w * 0.2, "#bfe9ff"); } }
  fin() {
    const m = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.3, 0.3, 0.11, 16), plastico("#ffffff", 0.42), Math.max(1, this.st.length)), mx = new THREE.Matrix4(), c = new THREE.Color();
    this.st.forEach(([x, y, z, col], i) => { mx.setPosition(x, y + 0.055, z); m.setMatrixAt(i, mx); m.setColorAt(i, c.set(col)); }); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; if (this.st.length) this.g.add(m); return this.g;
  }
}
const CIELO_J: Luz = { arriba: "#2f93f2", abajo: "#bdeaff", sol: "#fff2d8", solI: 3, hemi: ["#d8ecff", "#9fb08a", 1.25], niebla: [30, 85], astro: "sol" };
const BLOCKS: Record<string, () => Escena> = {
  parque: () => { const j = new Juguete(); j.caja(0, -0.5, -8, 44, 0.5, 60, "#5cc84a", true); j.caja(0, 0, -4, 3, 0.05, 46, "#f0d79a");
    [[-5, -3], [5, -5], [-7, 5], [6, 4], [-5, -12], [6, -14]].forEach(([x, z], i) => j.arbol(x, z, i % 3 ? "#35b04a" : "#ff8fb8"));
    j.caja(3.4, 0, -1, 0.3, 0.6, 2.2, "#c23b3b"); j.caja(3.4, 0.6, -1, 0.9, 0.18, 2.4, "#ff5a4d"); j.caja(-10, 0, -19, 6, 4, 5, "#ffcf3f", true); j.caja(-10, 4, -19, 7, 1.2, 6, "#e8453c", true); j.caja(8, 0, -21, 7, 5, 6, "#4aa3ff", true); for (let i = 0; i < 6; i++) j.caja(-3.2, 0, -13 + i * 4, 0.25, 0.9, 3, "#ffffff");
    const g = j.fin(); return { g, luz: CIELO_J, anim: nubes(g, 16, "#ffffff", true) }; },
  ciudad: () => { const j = new Juguete(); j.caja(0, -0.5, -8, 6, 0.5, 60, "#4c5160"); for (let i = 0; i < 16; i++) j.caja(0, 0, -30 + i * 3.4, 0.25, 0.03, 1.6, "#ffe066"); for (const s of [-1, 1]) j.caja(s * 13, -0.5, -8, 20, 0.7, 60, "#c9ced8", true);
    [[-7, -2, 6, 9, "#ff6b4a"], [7, -4, 6, 12, "#3f8cff"], [-8, -10, 7, 14, "#ffc531"], [8, -12, 7, 8, "#40c274"], [-7, 6, 6, 7, "#a864f0"], [7, 5, 6, 10, "#ff86b3"], [-6, -22, 8, 18, "#5fd0e0"], [6, -24, 8, 15, "#ef5350"]].forEach(([x, z, w, h, c]) => j.edificio(x as number, z as number, w as number, h as number, c as string));
    j.caja(1.9, 0.25, -8, 1.7, 0.7, 3.2, "#ffcf2b"); j.caja(1.9, 0.95, -8.2, 1.4, 0.6, 1.7, "#cdefff"); for (const dx of [-0.75, 0.75]) for (const dz of [-1, 1]) j.caja(1.9 + dx, 0, -8 + dz, 0.3, 0.6, 0.6, "#22242e"); const g = j.fin(); return { g, luz: CIELO_J, anim: nubes(g, 20, "#ffffff", true) }; },
  cuarto: () => { const j = new Juguete(); j.caja(0, -0.5, 5, 11, 0.5, 22, "#c98d55"); j.caja(0, 0, 0, 5, 0.06, 5, "#7c5cff"); j.caja(0, 0, -5.2, 11, 6, 0.4, "#5fb7e8"); j.caja(-5.4, 0, 5, 0.4, 6, 21, "#79c8f0"); j.caja(5.4, 0, 5, 0.4, 6, 21, "#79c8f0");
    j.caja(-3.2, 0, -3.6, 3, 1.3, 1.5, "#f4f5f7"); j.caja(-3.2, 1.35, -3.9, 1.9, 1.15, 0.15, "#22242e"); j.caja(-3.2, 1.47, -3.8, 1.7, 0.92, 0.05, "#49e0ff", false, true); j.caja(-3.2, 1.3, -3.2, 1.2, 0.08, 0.4, "#ff4fa3");
    j.caja(3.6, 0, -2.6, 2.4, 0.7, 4, "#ff5a4d"); j.caja(3.6, 0.7, -2.4, 2.3, 0.3, 3.4, "#fff1c9"); j.caja(3.6, 0.9, -4, 1.5, 0.35, 0.8, "#ffffff"); j.caja(1, 3, -4.95, 1.4, 1.8, 0.1, "#ffcf2b"); j.caja(1, 3.4, -4.9, 0.8, 0.9, 0.1, "#e8453c"); j.caja(-1, 3.6, -4.95, 1, 1.2, 0.1, "#40c274"); j.caja(4.6, 0, 0.6, 0.9, 2.4, 1.6, "#ffcf2b", true);
    j.caja(0, 5.2, -4.9, 9, 0.1, 0.15, "#ff62c0", false, true); const g = j.fin(); punto(g, -2.6, 2.2, -2.4, "#49e0ff", 9, 8); punto(g, 1.5, 4, 0.5, "#ffe0b0", 20, 13); return { g, interior: true, luz: { ...CIELO_J, solI: 1.6, hemi: ["#fff0dc", "#a98a78", 1.1], dir: [2, 4.5, 9] } }; },
  escuela: () => { const j = new Juguete(); j.caja(0, -0.5, 5, 13, 0.5, 22, "#e0b878"); j.caja(0, 0, -5.2, 13, 6, 0.4, "#ffe9b8"); j.caja(-6.4, 0, 5, 0.4, 6, 21, "#ffd98a"); j.caja(6.4, 0, 5, 0.4, 6, 21, "#ffd98a"); j.caja(0, 1.5, -4.95, 7.4, 3.2, 0.14, "#a8703c"); j.caja(0, 1.7, -4.9, 7, 2.8, 0.16, "#2c6e4f");
    for (let i = 0; i < 4; i++) j.caja(-2.4 + i * 1.5, 3.4 - (i % 2) * 0.7, -4.78, 1, 0.09, 0.03, "#eafff2"); for (const x of [-4, 4]) for (const z of [-2, 1.4, 4.8]) { j.caja(x, 1, z, 1.8, 0.14, 1.1, "#4aa3ff"); for (const d of [-0.7, 0.7]) j.caja(x + d, 0, z, 0.12, 1, 0.12, "#7b8294"); j.caja(x, 1.14, z, 0.5, 0.1, 0.4, "#ff5a4d"); } j.caja(5.6, 0, -4, 1, 2.4, 1, "#40c274", true);
    const g = j.fin(); punto(g, 0, 4.6, 0, "#fff0d0", 26, 16); return { g, interior: true, luz: { ...CIELO_J, solI: 1.9, hemi: ["#fff4e0", "#b89a78", 1.1], dir: [2, 4.5, 9] } }; },
  espacio: () => { const j = new Juguete(); j.caja(0, -0.5, -4, 30, 0.5, 44, "#8d86b8", true); for (let i = 0; i < 16; i++) { const x = (azar(i, 1) - 0.5) * 24, z = -20 + azar(i, 2) * 26; if (Math.abs(x) > 3) j.caja(x, 0, z, 1 + azar(i, 3) * 1.6, 0.5 + azar(i, 4) * 1.6, 1.4, "#a59ed0"); }
    j.cil(-6, 1, -7, 1.1, 5, "#f4f6fb"); j.cil(-6, 6, -7, 1.1, 1.9, "#ff4f4f", 0.1); for (const d of [-1.2, 1.2]) j.caja(-6 + d, 0, -7, 0.5, 2.2, 1.4, "#ff4f4f"); j.cil(-6, 3.6, -5.95, 0.4, 0.8, "#58c7ff"); const g = j.fin();
    const pl = (r: number, x: number, y: number, z: number, c: string) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 40, 28), new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, fog: false })); m.position.set(x, y, z); g.add(m); return m; }; pl(7, 9, 15, -36, "#ff9a4d"); pl(2.6, -9, 14, -28, "#5ee0c8"); const an = new THREE.Mesh(new THREE.TorusGeometry(10, 0.9, 2, 60), new THREE.MeshStandardMaterial({ color: "#ffd9a0", fog: false })); an.position.set(9, 15, -36); an.rotation.set(1.25, 0.3, 0); g.add(an);
    return { g, luz: { arriba: "#120b36", abajo: "#4a2f92", sol: "#ffffff", solI: 3, hemi: ["#b0a4ff", "#4a3f80", 1.1], niebla: [40, 120], estrellas: true } }; },
  volcan: () => { const j = new Juguete(); j.caja(0, -1.2, -8, 60, 0.6, 64, "#ff6a1a", false, true); for (let i = 0; i < 11; i++) j.caja(0, -0.5, 16 - i * 4.2, 5, 0.5, 4, ["#ffcf2b", "#4aa3ff", "#40c274", "#ff62c0"][i % 4], true);
    for (const [x, z, h] of [[-7, -4, 5], [7, -7, 7], [-9, -14, 9], [9, 3, 4], [-7, 6, 3], [6, -17, 6]]) { j.caja(x, -1, z, 3.4, h, 3.4, "#4a3444", true); j.caja(x, h - 1, z, 2, 1.2, 2, "#5d4256"); } for (let i = 0; i < 9; i++) j.cil(0, i * 1.5 - 1, -36, 13 - i * 1.15, 1.6, i > 7 ? "#ff8a2a" : "#4a3444", 12 - i * 1.15);
    const g = j.fin(); punto(g, -4, 1, 0, "#ff7a2a", 30, 14); punto(g, 4, 1, -4, "#ff7a2a", 30, 14); return { g, luz: { arriba: "#3d1638", abajo: "#ff8748", sol: "#ffe0b8", solI: 2.7, hemi: ["#ffc4a0", "#b0502a", 1.2], niebla: [30, 80] } }; },
  plaza: () => { const j = new Juguete(); j.caja(0, -0.5, -6, 46, 0.5, 54, "#e9dcc0"); for (let x = -5; x <= 5; x++) for (let z = -5; z <= 4; z++) if ((x + z) % 2) j.caja(x * 2, 0, z * 2, 1.96, 0.03, 1.96, "#d8b98a");
    j.caja(0, 0, -13, 21, 7.4, 4, "#f2b630"); j.caja(0, 7.4, -13, 21.8, 0.6, 4.6, "#fff6e0"); j.caja(0, 8, -13, 5, 2.6, 3.4, "#f2b630"); j.caja(0, 10.6, -13, 5.6, 0.5, 4, "#fff6e0"); j.cil(0, 11.1, -13, 1.5, 1.7, "#d9553b", 0.15);
    const reloj = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.14, 32).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#ffffff" })); reloj.position.set(0, 9.3, -11.25); j.g.add(reloj); j.caja(0, 9.3, -11.15, 0.1, 0.55, 0.05, "#2e2622"); j.caja(0.2, 9.25, -11.15, 0.45, 0.1, 0.05, "#2e2622");
    for (let i = -3; i <= 3; i++) { const x = i * 2.85; j.caja(x, 0, -10.95, 1.8, 3.7, 0.12, "#a8452c"); const arco = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.12, 28).rotateX(Math.PI / 2), plastico("#a8452c", 0.5)); arco.position.set(x, 3.7, -10.95); j.g.add(arco); j.caja(x + 1.42, 0, -10.8, 0.42, 5.2, 0.42, "#fff6e0"); j.caja(x, 5.6, -10.95, 1.1, 1.2, 0.12, "#8fd3e8"); }
    for (const s of [-1, 1]) { j.arbol(s * 6.4, -4.5, "#2fa34d"); j.arbol(s * 7, 4, "#38b557"); j.caja(s * 4.3, 0, -2.4, 0.9, 0.7, 2.4, "#fffaf0"); j.caja(s * 4.3, 0.7, -2.4, 1, 0.14, 2.6, "#1f9d62"); j.cil(s * 3.6, 0, -6.6, 0.1, 4.2, "#2e2622"); j.caja(s * 3.6, 4.2, -6.6, 0.5, 0.6, 0.5, "#ffe9a8", false, true); }
    const col = ["#ff5e57", "#ffd23f", "#2fb4a0", "#ff8ad4", "#4aa3ff"], ban: THREE.Mesh[] = [];
    for (let f = 0; f < 3; f++) for (let i = 0; i < 15; i++) { const u = i / 14 - 0.5, m = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.72), new THREE.MeshLambertMaterial({ color: col[(i + f) % 5], side: THREE.DoubleSide })); m.position.set(u * 13, 5.4 + f * 0.5 + u * u * 4.4, -3 - f * 3); ban.push(m); j.g.add(m); }
    const g = j.fin(), nb = nubes(g, 19, "#ffffff", true); return { g, luz: { ...CIELO_J, arriba: "#2b8fe6", abajo: "#ffeccb", sol: "#ffefcc" }, anim: (t) => { nb(t); ban.forEach((m, i) => { m.rotation.x = Math.sin(t * 3 + i * 0.7) * 0.28; }); } }; },
  cenote: () => { const j = new Juguete(); j.caja(0, -1.6, -8, 40, 0.5, 40, "#18b6c9"); for (let i = 0; i < 9; i++) j.caja(-9 + (i * 5) % 18, -1.08, -6 - (i % 4) * 3, 2.6, 0.05, 0.3, "#c8fbff"); j.caja(0, -1.2, 5, 7, 1.2, 15, "#e8cf9d", true);
    for (let i = 0; i < 17; i++) { const a = Math.PI * (0.02 + (i / 16) * 0.96), x = Math.cos(a) * 11.5, z = -5 - Math.sin(a) * 11, h = 6 + azar(i, 1) * 3; j.caja(x, -1.6, z, 3.2, h, 3.2, i % 2 ? "#b9a98c" : "#a8977b"); j.caja(x, h - 1.6, z, 3.5, 0.7, 3.5, "#3faa4e", true); for (let k = 0; k < 2; k++) j.caja(x * 0.86 + (k - 0.5) * 1.1, h - 3.4 - azar(i, k) * 2, z + 1.4 * (z < -12 ? 1 : 0.4), 0.22, 3 + azar(i, k) * 2, 0.22, "#2f9440"); }
    for (const s of [-1, 1]) { j.caja(s * 7.6, -1.6, 4, 4.4, 5, 14, "#b9a98c"); j.caja(s * 7.6, 3.4, 4, 4.8, 0.7, 14, "#3faa4e", true); } j.cil(-2.9, 0, -1.4, 0.12, 1.3, "#8a5a34"); j.cil(2.9, 0, -1.4, 0.12, 1.3, "#8a5a34");
    const g = j.fin(); punto(g, 0, 2, -8, "#5ff0e0", 30, 18); return { g, luz: { ...CIELO_J, arriba: "#58c4f5", abajo: "#d2f8ff", hemi: ["#dcfbff", "#5fa8a4", 1.3] }, anim: nubes(g, 17, "#ffffff", true) }; },
  playa: () => { const j = new Juguete(); j.caja(0, -0.5, 4, 40, 0.5, 26, "#ffe09a", true); j.caja(0, -0.75, -30, 80, 0.5, 44, "#2fb4f0"); for (let i = 0; i < 5; i++) j.caja(-8 + i * 5, -0.26, -13 - (i % 3) * 5, 3.5, 0.06, 0.35, "#e4faff");
    for (const [x, z] of [[-5, -3], [6, -5], [6, 5], [-7, 6]]) { for (let i = 0; i < 5; i++) j.cil(x + i * 0.13, i * 0.85, z, 0.26, 0.9, i % 2 ? "#b57a45" : "#a2683a"); for (let i = 0; i < 6; i++) { const m = j.caja(x + 0.6 + Math.cos(i * 1.05) * 1, 4.1, z + Math.sin(i * 1.05) * 1, 2.1, 0.14, 0.7, "#35b04a"); m.rotation.y = -i * 1.05; } }
    j.cil(4, 0, -1.6, 0.07, 2.6, "#ffffff"); j.cil(4, 2.4, -1.6, 1.7, 0.7, "#ff5a4d", 0.1); j.caja(4, 0, -1.4, 1.1, 0.25, 2.2, "#4aa3ff"); j.caja(-10, -0.2, -25, 7, 2.4, 6, "#40c274", true); const g = j.fin(); return { g, luz: { ...CIELO_J, abajo: "#d9f7ff", niebla: [40, 110] }, anim: nubes(g, 15, "#ffffff", true) }; },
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
const COLOR: Record<string, string[]> = { parque: ["#5cc84a", "#ffcf2b", "#ff62c0", "#4aa3ff"], ciudad: ["#ff6b4a", "#3f8cff", "#ffc531", "#c9ced8"], cuarto: ["#7c5cff", "#ff5a4d", "#fff1c9", "#49b0ff"], escuela: ["#ffd98a", "#2c9e6f", "#4aa3ff", "#ff5a4d"], espacio: ["#a59ed0", "#7c5cff", "#58c7ff", "#ff62c0"], volcan: ["#ffcf2b", "#ff7a2a", "#6a4560", "#ff4040"], playa: ["#ffe09a", "#2fb4f0", "#40c274", "#ff8a5c"], plaza: ["#f2b630", "#d9553b", "#2fb4a0", "#fff6e0"], cenote: ["#18b6c9", "#3faa4e", "#e8cf9d", "#58c4f5"] };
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
