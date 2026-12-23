// Compositor: cada ambiente tiene acordes, patrones e instrumentos propios, y capas que entran según la intensidad de cada toma.
import { BAT, INST, Pista, SR, filtra } from "./sintesis.mjs";

const MAYOR = [0, 2, 4, 5, 7, 9, 11], MENOR = [0, 2, 3, 5, 7, 8, 10], ARMONICA = [0, 2, 3, 5, 7, 8, 11];
/** `prog`: grados de la escala por compás. `mel`: instrumento de la melodía. `ecos`: reverberación. `swing`: retraso del contratiempo */
export const AMBIENTES = {
  travieso: { bpm: 112, tono: 60, esc: MAYOR, prog: [[0, 5, 1, 4], [0, 3, 0, 4], [0, 5, 3, 4]], mel: ["silbido", "marimba"], ecos: 0.16, swing: 0.3 },
  fiesta: { bpm: 100, tono: 57, esc: MENOR, prog: [[0, 5, 2, 6], [0, 3, 5, 6], [5, 6, 0, 0]], mel: ["marimba", "campana"], ecos: 0.16, swing: 0, brillo: 1.1 },
  suspenso: { bpm: 96, tono: 50, esc: ARMONICA, prog: [[0, 0, 5, 4], [0, 5, 0, 4]], mel: ["pizz", "campana"], ecos: 0.42, swing: 0, brillo: 0.4 },
  epico: { bpm: 132, tono: 50, esc: MENOR, prog: [[0, 5, 2, 6], [0, 6, 5, 6]], mel: ["metal"], ecos: 0.38, swing: 0, brillo: 0.9 },
  phonk: { bpm: 134, tono: 53, esc: MENOR, prog: [[0, 0, 5, 6], [0, 5, 0, 6]], mel: ["cencerro"], ecos: 0.14, swing: 0, brillo: 1 },
  tierno: { bpm: 84, tono: 60, esc: MAYOR, prog: [[0, 4, 5, 3], [3, 4, 2, 5], [0, 5, 3, 4]], mel: ["campana", "piano"], ecos: 0.45, swing: 0.2 },
  retro: { bpm: 138, tono: 60, esc: MAYOR, prog: [[0, 4, 5, 3], [0, 5, 3, 4]], mel: ["chip"], ecos: 0.1, swing: 0 },
};
// ritmos de melodía: [paso de dieciseisavo, duración en pasos]
const RITMOS = {
  suelto: [[[0, 2], [3, 1], [4, 2], [8, 2], [11, 1], [12, 3]], [[0, 3], [4, 1], [6, 2], [10, 1], [12, 2]], [[2, 1], [4, 2], [6, 2], [10, 2], [12, 1], [14, 2]]],
  latino: [[[0, 3], [3, 3], [6, 2], [8, 3], [11, 3], [14, 2]], [[0, 3], [3, 3], [6, 2], [10, 2], [12, 4]], [[2, 1], [3, 3], [6, 2], [11, 3], [14, 2]]],
  lento: [[[0, 6], [8, 4], [12, 4]], [[0, 4], [6, 2], [8, 8]], [[4, 4], [8, 3], [12, 4]]],
  rapido: [[[0, 2], [2, 2], [4, 1], [6, 2], [8, 2], [10, 2], [12, 4]], [[0, 1], [2, 1], [3, 1], [6, 2], [8, 3], [12, 1], [14, 2]]],
};
const RITMO_DE = { travieso: "suelto", fiesta: "latino", suspenso: "lento", epico: "lento", phonk: "latino", tierno: "lento", retro: "rapido" };

/** ajusta un poco el tempo para que los cortes caigan lo más cerca posible de un tiempo */
export const cuadra = (bpm, cortes) => { let mejor = [1e9, bpm]; for (let b = bpm * 0.94; b <= bpm * 1.06; b += 0.25) { const p = 60 / b / 2; let e = Math.abs(b - bpm) * 0.0016 * cortes.length; for (const c of cortes) { const r = (c / p) % 1; e += Math.min(r, 1 - r) ** 2; } if (e < mejor[0]) mejor = [e, b]; } return mejor[1]; };

export const componer = ({ animo, bpm, total, tramos, cortes = [], az, n }) => {
  const A = AMBIENTES[animo] ?? AMBIENTES.travieso, B = cuadra(bpm || A.bpm, cortes), paso = 60 / B / 4, compas = paso * 16, prog = A.prog[Math.floor(az() * A.prog.length)], tono = A.tono + Math.floor(az() * 5) - 2, mel = A.mel[Math.floor(az() * A.mel.length)];
  const seco = new Pista(n), bombea = new Pista(n), bombos = [], cache = new Map();
  const nivel = (t) => tramos.find((q) => t < q.b)?.n ?? 2, grado = (g, oct = 0) => tono + A.esc[((g % 7) + 7) % 7] + 12 * (Math.floor(g / 7) + oct);
  const toca = (p, i, t, m, d, v, pan = 0) => { if (t >= total || nivel(t) < 0) return; const k = `${i}${m}|${d.toFixed(3)}|${v.toFixed(2)}`; let x = cache.get(k); if (!x) cache.set(k, (x = INST[i](m, d, v))); p.suma(t, x, 1, pan); };
  const pega = (t, x, g = 1, pan = 0) => { if (t < total && nivel(t) >= 0) seco.suma(t, x, g, pan); }, patea = (t, x, g = 1) => { if (t < total && nivel(t) >= 0) { seco.suma(t, x, g); bombos.push(t); } };
  // frase de cuatro compases: idea, respuesta, idea otra vez y cierre
  const ritmos = RITMOS[RITMO_DE[animo] ?? "suelto"], idea = () => { const r = ritmos[Math.floor(az() * ritmos.length)]; let g = [0, 2, 4][Math.floor(az() * 3)]; return r.map(([a, l]) => { g += [-2, -1, -1, 1, 1, 2][Math.floor(az() * 6)]; g = Math.max(-1, Math.min(7, g)); return [a, l, a % 8 === 0 ? [0, 2, 4, 7][Math.round(Math.max(0, Math.min(6, g)) / 2.4)] : g]; }); };
  const m1 = idea(), m2 = idea(), cierre = m2.slice(0, -1).concat([[12, 4, 0]]), frase = [m1, m2, m1, cierre];
  const D = Object.fromEntries(Object.entries(BAT).map(([k, f]) => [k, f()])), ticA = BAT.tic(1, true);
  for (let c = 0; c * compas < total; c++) {
    const t0 = c * compas, g = prog[c % 4], acorde = [0, 2, 4].map((q) => grado(g + q)), en = (p) => t0 + p * paso + (p % 4 === 2 ? A.swing * paso : 0), N = (p) => nivel(en(p)), baja = grado(g) - 24, ultimo = c % 4 === 3;
    const canta = (oct, v, minimo) => { for (const [p, l, q] of frase[c % 4]) if (N(p) >= minimo) toca(seco, mel, en(p), grado(g + q, oct), l * paso, v * (p % 8 ? 0.82 : 1), 0.18); };
    if (animo === "fiesta") {
      for (const p of [0, 4, 8, 12]) if (N(p) >= 1) patea(en(p), D.bomboDuro, 0.5); for (const p of [3, 6, 11, 14]) if (N(p) >= 1) pega(en(p), D.caja, 0.62, -0.05); if (N(8) >= 2) for (let p = 0; p < 16; p += 2) { pega(en(p), D.maraca, p % 4 ? 0.7 : 0.4, 0.35); pega(en(p), D.hat, 0.4, -0.35); }; if (ultimo && N(12) >= 2) for (const [p, f] of [[12, 1], [13, 0.8], [14, 1.1], [15, 1.3]]) pega(en(p), BAT.tom(0.5, 170 * f), 0.7, -0.3);
      for (const [p, l] of [[0, 3], [3, 3], [6, 2], [8, 3], [11, 3], [14, 2]]) if (N(p) >= 1) toca(bombea, "sub", en(p), p === 11 ? baja + 7 : baja + (p === 14 ? 12 : 0), l * paso, 0.55);
      for (const p of [2, 6, 10, 14]) if (N(p) >= 2) acorde.forEach((m, i) => toca(bombea, "piano", en(p), m + 12, paso, 0.42, (i - 1) * 0.4)); acorde.forEach((m, i) => { if (N(0) >= 0) toca(bombea, "colchon", t0, m, compas, 0.2, (i - 1) * 0.6); }); canta(1, 0.72, 2);
    } else if (animo === "suspenso") {
      for (let p = 0; p < 16; p += 2) if (N(p) >= 0) pega(en(p), p % 4 ? D.tic : ticA, 0.3, p % 4 ? 0.3 : -0.3); toca(bombea, "colchon", t0, baja + 12, compas, 0.42, -0.2); toca(bombea, "colchon", t0, baja + 19, compas, 0.26, 0.3); for (const p of [0, 8]) if (N(p) >= 1) patea(en(p), BAT.corazon(1), 0.6);
      for (let p = 0; p < 16; p += 2) if (N(p) >= 2) toca(seco, "pizz", en(p), [acorde[0], acorde[2], acorde[1], acorde[2]][(p / 2) % 4], paso * 2, p % 8 ? 0.42 : 0.62, p % 4 ? 0.4 : -0.4); if (N(0) >= 3) { for (const p of [0, 6, 8, 14]) pega(en(p), D.timbal, 0.6); for (let p = 0; p < 16; p++) toca(seco, "arco", en(p), acorde[0] + 24, paso, 0.09, 0.5); } canta(1, 0.36, 1);
    } else if (animo === "epico") {
      for (let p = 0; p < 16; p++) if (N(p) >= 1) toca(seco, "arco", en(p), [acorde[0], acorde[0], acorde[2], acorde[0], acorde[1], acorde[0], acorde[2], acorde[1]][p % 8], paso, p % 4 ? 0.32 : 0.5, p % 2 ? 0.35 : -0.35); for (const [p, v] of [[0, 1], [6, 0.6], [8, 0.8], [11, 0.55], [14, 0.7]]) if (N(p) >= 2) (p ? pega : patea)(en(p), D.timbal, 0.8 * v); if (N(4) >= 3) for (const p of [4, 12]) pega(en(p), D.caja, 0.45);
      acorde.forEach((m, i) => toca(bombea, "colchon", t0, m, compas, 0.26, (i - 1) * 0.7)); toca(bombea, "bajo", t0, baja, compas, 0.42); if (N(0) >= 2 && c % 4 === 0) pega(t0, D.platillo, 0.4, 0.2); if (N(0) >= 3) [baja + 12, baja + 19, baja + 24].forEach((m) => toca(seco, "metal", t0, m, paso * 6, 0.3)); canta(0, 0.42, 2); if (ultimo && N(12) >= 2) for (let p = 12; p < 16; p++) pega(en(p), D.timbal, 0.35 + (p - 12) * 0.15);
    } else if (animo === "phonk") {
      for (const p of [0, 3, 8, 10]) if (N(p) >= 1) patea(en(p), D.bomboDuro, 0.5); if (N(4) >= 1) for (const p of [4, 12]) pega(en(p), D.palma, 0.9); for (let p = 0; p < 16; p += 2) if (N(p) >= 2) pega(en(p), D.hat, 0.95, 0.3); if (ultimo && N(14) >= 2) for (let k = 0; k < 6; k++) pega(en(14) + (k * paso) / 3, D.hat, 0.35 + k * 0.05, 0.3);
      for (const [p, l] of [[0, 3], [3, 5], [8, 2], [10, 6]]) if (N(p) >= 1) toca(bombea, "sub", en(p), baja + (p === 10 ? 3 : 0), l * paso, 0.6); acorde.forEach((m, i) => toca(bombea, "colchon", t0, m, compas, N(0) ? 0.17 : 0.4, (i - 1) * 0.6)); canta(1, 0.95, 1);
    } else if (animo === "tierno") {
      for (const [p, l] of [[0, 7], [8, 6]]) acorde.concat(acorde[0] + 11 + (A.esc === MAYOR && g % 7 !== 0 && g % 7 !== 3 ? -1 : 0)).forEach((m, i) => toca(seco, "piano", en(p) + i * 0.014, m, l * paso, p ? 0.24 : 0.32, (i - 1.5) * 0.3)); if (N(0) >= 1) { toca(seco, "bajo", t0, baja + 12, paso * 7, 0.4); toca(seco, "bajo", en(8), baja + 19, paso * 5, 0.32); }
      if (N(0) >= 2) { patea(t0, D.bombo, 0.5); patea(en(10), D.bombo, 0.36); for (const p of [4, 12]) pega(en(p), D.chasquido, 0.36); for (let p = 0; p < 16; p += 2) pega(en(p), D.maraca, 0.16, 0.4); } canta(1, 0.34, 1);
    } else if (animo === "retro") {
      if (N(0) === 0) for (const p of [0, 4, 8, 12]) toca(seco, "triangulo", en(p), acorde[(p / 4) % 3], paso * 4, 0.4, p % 8 ? 0.3 : -0.3);
      for (let p = 0; p < 16; p++) if (N(p) >= 1) toca(seco, "chip", en(p), acorde[p % 3] + (p % 6 > 2 ? 12 : 0), paso, 0.13, p % 2 ? 0.5 : -0.5); for (let p = 0; p < 16; p += 2) if (N(p) >= 1) toca(seco, "triangulo", en(p), baja + 12 + (p % 4 ? 12 : 0), paso * 2, 0.55); for (const p of [0, 6, 8]) if (N(p) >= 2) patea(en(p), D.bombo, 0.6); if (N(4) >= 2) for (const p of [4, 12]) pega(en(p), D.ruidoChip, 0.6); for (let p = 2; p < 16; p += 4) if (N(p) >= 2) pega(en(p), BAT.ruidoChip(0.4, 0.95), 0.6, 0.2); canta(1, 0.34, 1);
    } else { // travieso
      for (const [p, m] of [[0, baja + 12], [8, baja + 7]]) if (N(p) >= 0) toca(seco, "pizz", en(p), m, paso * 3, 1); for (const p of [4, 12]) { if (N(p) >= 1) acorde.forEach((m, i) => toca(seco, "pizz", en(p), m, paso, 0.44, (i - 1) * 0.5)); if (N(p) >= 1) pega(en(p), D.chasquido, 0.55, 0.1); } if (N(0) >= 2) { patea(t0, D.bombo, 0.62); patea(en(8), D.bombo, 0.5); for (let p = 2; p < 16; p += 4) pega(en(p), D.maraca, 0.36, 0.35); } if (N(6) >= 3) for (const p of [6, 14]) acorde.forEach((m, i) => toca(seco, "marimba", en(p), m + 12, paso, 0.26, (1 - i) * 0.4));
      canta(1, 0.36, 1); if (ultimo && N(14) >= 2) for (const [p, f] of [[13, 1.3], [14, 1.1], [15, 0.9]]) pega(en(p), BAT.tom(0.5, 200 * f), 0.6, -0.25);
    }
  }
  // cuando la historia sube, avisa con un barrido y entra con platillo
  for (let i = 1; i < tramos.length; i++) { const a = tramos[i - 1], b = tramos[i]; if (b.n >= 2 && a.n < b.n) seco.suma(b.a, D.platillo, a.n < 0 ? 0.7 : 0.42, -0.2); }
  if (A.brillo) for (const q of [seco, bombea]) for (const ch of [q.L, q.R]) { const alto = filtra(ch, 1900, 0.7, "a"); for (let i = 0; i < n; i++) ch[i] += alto[i] * A.brillo; }
  bombea.eco(A.ecos * 0.8); seco.eco(A.ecos); const m = new Pista(n);
  let g = 1, k = 0; for (let i = 0; i < n; i++) { while (k < bombos.length && bombos[k] * SR <= i) { g = Math.min(g, 0.5); k++; } g += (1 - g) * 0.00013; m.L[i] = seco.L[i] + bombea.L[i] * g; m.R[i] = seco.R[i] + bombea.R[i] * g; }
  // silencios (cuadro congelado) y respiros
  let v = 1; for (let i = 0; i < n; i++) { const q = nivel(i / SR), meta = i / SR > total ? 0 : q < 0 ? 0 : q === 0 ? 0.62 : q === 1 ? 0.84 : 1; v += (meta - v) * (meta < v && q < 0 ? 0.004 : 0.0006); m.L[i] *= v; m.R[i] *= v; } return { pista: m, bpm: B };
};
