// Piezas básicas de audio: osciladores, filtros, cuerdas, metales, percusión y reverberación. Todo son fórmulas, sin grabaciones ajenas.
export const SR = 44100, TAU = Math.PI * 2;
export const hz = (m) => 440 * 2 ** ((m - 69) / 12);
export const azarDe = (texto) => { let h = 2166136261; for (const c of String(texto)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const ran = azarDe("ruido"); export const RUIDO = Float32Array.from({ length: SR * 4 }, () => ran() * 2 - 1);
export const haz = (dur, f) => { const n = Math.max(1, Math.round(dur * SR)), x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = f(i / SR, i); return x; };
export const env = (t, dur, a, r) => Math.min(1, t / a) * Math.min(1, Math.max(0, (dur - t) / r));
export const sube = (a, b, k) => a * (b / a) ** Math.max(0, Math.min(1, k));
export const satura = (x, g) => { for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * g); return x; };
export const nivela = (x, pico = 0.9) => { let m = 1e-9; for (const v of x) m = Math.max(m, Math.abs(v)); for (let i = 0; i < x.length; i++) x[i] *= pico / m; return x; };
/** filtro de estado variable; `corte` puede ser función del tiempo. tipo: b (bajos), a (altos), m (banda) */
export const filtra = (x, corte, q = 0.7, tipo = "b") => {
  let lo = 0, ba = 0, g = 0; const y = new Float32Array(x.length), k = 1 / q, fijo = typeof corte === "number";
  for (let i = 0; i < x.length; i++) {
    if (i % 16 === 0 && (!fijo || !i)) g = Math.tan(Math.PI * Math.min(0.45, (fijo ? corte : corte(i / SR)) / SR));
    const hi = (x[i] - lo - (g + k) * ba) / (1 + g * (g + k)), v = g * hi + ba, w = g * v + lo; ba = g * hi + v; lo = g * v + w; y[i] = tipo === "b" ? w : tipo === "a" ? hi : v * k;
  } return y;
};
export const mezcla = (...xs) => { const y = new Float32Array(Math.max(...xs.map(([x, , en = 0]) => x.length + Math.round(en * SR)))); for (const [x, g = 1, en = 0] of xs) { const o = Math.round(en * SR); for (let i = 0; i < x.length; i++) y[o + i] += x[i] * g; } return y; };
export const aire = (dur, des = 0) => haz(dur, (_, i) => RUIDO[(i + Math.round(des * SR)) % RUIDO.length]);
/** onda con esquinas suavizadas para que no suene áspera */
const blep = (t, dt) => (t < dt ? ((t /= dt), t + t - t * t - 1) : t > 1 - dt ? ((t = (t - 1) / dt), t * t + t + t + 1) : 0);
export const sierra = (dur, f, fase = 0) => { let p = fase; const fijo = typeof f === "number"; return haz(dur, (t) => { const dt = (fijo ? f : f(t)) / SR; p = (p + dt) % 1; return 2 * p - 1 - blep(p, dt); }); };
export const cuadrada = (dur, f, ancho = 0.5) => { let p = 0; const fijo = typeof f === "number"; return haz(dur, (t) => { const dt = (fijo ? f : f(t)) / SR; p = (p + dt) % 1; return (p < ancho ? 1 : -1) + blep(p, dt) - blep((p + 1 - ancho) % 1, dt); }); };
export const seno = (dur, f, amp = () => 1) => { let p = 0; const fijo = typeof f === "number"; return haz(dur, (t) => { p += (TAU * (fijo ? f : f(t))) / SR; return Math.sin(p) * amp(t); }); };

// ---- instrumentos: (nota midi, duración, fuerza) ----
const cuerda = (f, dur, brillo, vida) => { const n = Math.max(2, Math.round(SR / f)), b = new Float32Array(n); let a = 0; for (let i = 0; i < n; i++) { a += brillo * (RUIDO[(i * 7 + n * 13) % RUIDO.length] - a); b[i] = a; } let k = 0, ant = 0; return haz(dur, () => { const v = b[k]; b[k] = (v * 0.5 + ant * 0.5) * vida; ant = v; k = (k + 1) % n; return v; }); };
export const INST = {
  pizz: (m, d, v) => { const x = nivela(cuerda(hz(m), Math.min(0.6, d + 0.3), 0.55, 0.994)); for (let i = 0; i < x.length; i++) x[i] *= Math.exp((-i / SR) * 8) * v; return x; },
  marimba: (m, d, v) => { const f = hz(m); return haz(0.7, (t) => v * (Math.sin(TAU * f * t) * Math.exp(-t * 7) + 0.3 * Math.sin(TAU * f * 3.93 * t) * Math.exp(-t * 22) + 0.1 * Math.sin(TAU * f * 9.2 * t) * Math.exp(-t * 60)) * Math.min(1, t * 700)); },
  campana: (m, d, v) => { const f = hz(m); return haz(1.3, (t) => v * 0.8 * Math.sin(TAU * f * t + 1.7 * Math.exp(-t * 5) * Math.sin(TAU * f * 3.5 * t)) * Math.exp(-t * 3.6) * Math.min(1, t * 900)); },
  piano: (m, d, v) => { const f = hz(m), L = d + 0.35; return haz(L, (t) => v * (Math.sin(TAU * f * t + 1.1 * v * Math.exp(-t * 3) * Math.sin(TAU * f * t)) + 0.16 * Math.sin(TAU * f * 14 * t) * Math.exp(-t * 26)) * Math.exp(-t * 1.7) * env(t, L, 0.004, 0.3) * (1 + 0.14 * Math.sin(TAU * 4.6 * t))); },
  colchon: (m, d, v) => { const f = hz(m), L = d + 0.25, x = mezcla([sierra(L, f * 0.996, 0.1), 0.33], [sierra(L, f, 0.4), 0.33], [sierra(L, f * 1.005, 0.7), 0.33]), y = filtra(x, 1150, 0.6); for (let i = 0; i < y.length; i++) y[i] *= v * env(i / SR, L, 0.16, 0.25); return y; },
  arco: (m, d, v) => { const f = hz(m), L = Math.max(0.1, d * 0.75), x = mezcla([sierra(L, f * 0.997), 0.5], [sierra(L, f * 1.004, 0.5), 0.5]), y = filtra(x, (t) => 900 + 2600 * Math.exp(-t * 14), 0.9); for (let i = 0; i < y.length; i++) y[i] *= v * env(i / SR, L, 0.012, 0.07); return y; },
  metal: (m, d, v) => { const f = hz(m), L = d + 0.12, x = mezcla([sierra(L, f * 0.998), 0.5], [sierra(L, f * 1.003, 0.3), 0.5]), y = filtra(x, (t) => 400 + 2700 * Math.min(1, t / 0.05) * Math.exp(-t * 2.2), 1); for (let i = 0; i < y.length; i++) y[i] *= v * env(i / SR, L, 0.02, 0.12); return y; },
  chip: (m, d, v) => { const f = hz(m), L = Math.max(0.06, d * 0.82), x = cuadrada(L, (t) => f * (1 + 0.006 * Math.sin(TAU * 6 * t) * Math.min(1, t * 5)), 0.25); for (let i = 0; i < x.length; i++) x[i] *= v * 0.6 * env(i / SR, L, 0.002, 0.02) * (0.55 + 0.45 * Math.exp((-i / SR) * 7)); return x; },
  cencerro: (m, d, v) => { const f = hz(m), x = filtra(mezcla([cuadrada(0.42, f), 0.5], [cuadrada(0.42, f * 1.4826), 0.42]), f * 2.6, 1.3, "m"); for (let i = 0; i < x.length; i++) { const t = i / SR; x[i] = Math.tanh(x[i] * 2.4) * v * (0.55 * Math.exp(-t * 26) + 0.45 * Math.exp(-t * 7)); } return x; },
  silbido: (m, d, v) => { const f = hz(m), L = d * 0.92 + 0.05, s = seno(L, (t) => f * (1 - 0.055 * Math.exp(-t * 34)) * (1 + 0.007 * Math.sin(TAU * 5.4 * t) * Math.min(1, t * 6))), a = filtra(aire(L), f, 9, "m"); for (let i = 0; i < s.length; i++) s[i] = (s[i] * 0.8 + a[i] * 0.2) * v * env(i / SR, L, 0.025, 0.06); return s; },
  triangulo: (m, d, v) => { const f = hz(m), L = Math.max(0.05, d * 0.9); return haz(L, (t) => { const p = (f * t) % 1; return v * (Math.round((4 * Math.abs(p - 0.5) - 1) * 8) / 8) * env(t, L, 0.002, 0.02); }); },
  bajo: (m, d, v) => { const f = hz(m), L = Math.max(0.08, d * 0.9), x = filtra(sierra(L, f), (t) => f * 2 + 700 * Math.exp(-t * 12), 0.8); return haz(L, (t, i) => v * (0.62 * Math.sin(TAU * f * t) + 0.5 * x[i]) * env(t, L, 0.005, 0.05) * (0.45 + 0.55 * Math.exp(-t * 4))); },
  sub: (m, d, v) => { const f = hz(m), L = d * 0.95 + 0.06; return satura(seno(L, (t) => f * (1 + 0.9 * Math.exp(-t * 42)), (t) => env(t, L, 0.003, 0.08) * Math.exp(-t * 1.5)), 2.1).map((q) => q * v * 0.75); },
};
// ---- percusión ----
export const BAT = {
  bombo: (g = 1) => haz(0.34, (t) => { const f = 46 + 125 * Math.exp(-t * 34); return g * (Math.sin(TAU * (46 * t + (125 / 34) * (1 - Math.exp(-t * 34)))) * Math.exp(-t * 9) + (f > 120 ? 0.2 * RUIDO[Math.floor(t * SR)] * Math.exp(-t * 300) : 0)); }),
  bomboDuro: (g = 1) => satura(BAT.bombo(1.6), 2.3).map((v) => v * g * 0.85),
  caja: (g = 1) => { const r = filtra(aire(0.22, 1), 1400, 0.7, "a"); return haz(0.22, (t, i) => g * (0.62 * r[i] * Math.exp(-t * 20) + 0.5 * Math.sin(TAU * 190 * t) * Math.exp(-t * 28))); },
  palma: (g = 1) => { const r = filtra(aire(0.24, 2), 1500, 1.4, "m"); return haz(0.24, (t, i) => g * 1.5 * r[i] * (t < 0.03 ? Math.exp(-(t % 0.0105) * 260) : Math.exp(-(t - 0.03) * 21))); },
  chasquido: (g = 1) => { const r = filtra(aire(0.12, 1.3), 2300, 3.5, "m"); return haz(0.12, (t, i) => g * 1.5 * r[i] * Math.exp(-t * 55)); },
  hat: (g = 1) => { const r = filtra(aire(0.05, 0.4), 7600, 0.8, "a"); return haz(0.05, (t, i) => g * 0.55 * r[i] * Math.exp(-t * 95)); },
  hatAbierto: (g = 1) => { const r = filtra(aire(0.26, 0.4), 7000, 0.8, "a"); return haz(0.26, (t, i) => g * 0.45 * r[i] * Math.exp(-t * 15)); },
  maraca: (g = 1) => { const r = filtra(aire(0.08, 0.9), 5200, 1.2, "m"); return haz(0.08, (t, i) => g * 0.8 * r[i] * Math.min(1, t / 0.022) * Math.exp(-t * 42)); },
  timbal: (g = 1) => haz(0.7, (t, i) => g * (Math.sin(TAU * (62 * t + 1.5 * (1 - Math.exp(-t * 22)))) * Math.exp(-t * 6.5) + 0.3 * RUIDO[i] * Math.exp(-t * 75))),
  tom: (g = 1, f = 130) => haz(0.32, (t) => g * Math.sin(TAU * (f * t + 1.1 * (1 - Math.exp(-t * 30)))) * Math.exp(-t * 11)),
  platillo: (g = 1) => { const r = filtra(aire(1.5, 2.2), 4600, 0.7, "a"); return haz(1.5, (t, i) => g * 0.5 * r[i] * Math.exp(-t * 3.6) * Math.min(1, t * 200)); },
  tic: (g = 1, alto = false) => haz(0.05, (t) => g * Math.sin(TAU * (alto ? 2350 : 1750) * t) * Math.exp(-t * 130)),
  ruidoChip: (g = 1, f = 0.4) => { let v = 0, c = 0; return haz(0.11, (t, i) => { if ((c += f) >= 1) { c -= 1; v = RUIDO[i * 5 % RUIDO.length]; } return g * 0.6 * v * Math.exp(-t * 34); }); },
  corazon: (g = 1) => mezcla([BAT.bombo(g)], [BAT.bombo(g * 0.7), 1, 0.17]),
};

export class Pista {
  constructor(n) { this.n = n; this.L = new Float32Array(n); this.R = new Float32Array(n); }
  suma(seg, x, g = 1, pan = 0) { const o = Math.round(seg * SR), a = ((pan + 1) * Math.PI) / 4, l = Math.cos(a) * 1.414 * g, r = Math.sin(a) * 1.414 * g; for (let i = Math.max(0, -o); i < x.length && o + i < this.n; i++) { this.L[o + i] += x[i] * l; this.R[o + i] += x[i] * r; } }
  /** suma un sonido que viaja de un lado a otro */
  cruza(seg, x, g, de, a) { const o = Math.round(seg * SR); for (let i = Math.max(0, -o); i < x.length && o + i < this.n; i++) { const p = ((de + ((a - de) * i) / x.length + 1) * Math.PI) / 4; this.L[o + i] += x[i] * Math.cos(p) * 1.414 * g; this.R[o + i] += x[i] * Math.sin(p) * 1.414 * g; } }
  /** cuarto con reverberación (ocho peines y cuatro pasatodo) */
  eco(cuanto, sala = 0.8, brillo = 0.35) {
    const C = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617], A = [556, 441, 341, 225];
    for (const [ch, ex] of [[this.L, 0], [this.R, 23]]) {
      const y = new Float32Array(this.n); for (const c of C) { const b = new Float32Array(c + ex); let k = 0, lp = 0; for (let i = 0; i < this.n; i++) { const o = b[k]; lp = o * (1 - brillo) + lp * brillo; b[k] = (this.L[i] + this.R[i]) * 0.018 + lp * sala; if (++k >= b.length) k = 0; y[i] += o; } }
      for (const c of A) { const b = new Float32Array(c + ex); let k = 0; for (let i = 0; i < this.n; i++) { const o = b[k], v = y[i]; b[k] = v + o * 0.5; y[i] = o - v; if (++k >= b.length) k = 0; } } this[ex ? "eR" : "eL"] = y;
    }
    for (let i = 0; i < this.n; i++) { this.L[i] += this.eL[i] * cuanto; this.R[i] += this.eR[i] * cuanto; } return this;
  }
  pico() { let m = 1e-9; for (let i = 0; i < this.n; i++) m = Math.max(m, Math.abs(this.L[i]), Math.abs(this.R[i])); return m; }
  rms() { let s = 0; for (let i = 0; i < this.n; i++) s += this.L[i] ** 2 + this.R[i] ** 2; return Math.sqrt(s / (2 * this.n)); }
  /** escribe WAV de 16 bits con tope suave */
  bytes(g = 1) {
    const b = Buffer.alloc(44 + this.n * 4); b.write("RIFF", 0); b.writeUInt32LE(36 + this.n * 4, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(this.n * 4, 40);
    const tope = (v) => { const a = Math.abs(v); return Math.sign(v) * (a < 0.7 ? a : 0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28)) * 32767; };
    for (let i = 0; i < this.n; i++) { b.writeInt16LE(tope(this.L[i] * g), 44 + i * 4); b.writeInt16LE(tope(this.R[i] * g), 46 + i * 4); } return b;
  }
}
