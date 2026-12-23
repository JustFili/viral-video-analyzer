// Uso: node sonido.mjs plan.json → musica.wav y efectos.wav. Los tiempos del plan los calcula director.py.
import fs from "node:fs";
import path from "node:path";
import { Pista, SR, azarDe, filtra } from "./sintesis.mjs";
import { componer } from "./musica.mjs";
import { efecto } from "./efectos.mjs";

/** qué tan presente está la voz (0 a 1) en cada muestra de la mezcla, con 10 ms de anticipo para no comerse el arranque de la palabra */
const presencia = (ruta, n) => {
  const b = fs.readFileSync(ruta); let p = 12, sr = SR, ch = 1, x = new Int16Array(0);
  while (p + 8 <= b.length) { const id = b.toString("latin1", p, p + 4), L = b.readUInt32LE(p + 4); if (id === "fmt ") { ch = b.readUInt16LE(p + 10); sr = b.readUInt32LE(p + 12); } if (id === "data") x = new Int16Array(b.buffer.slice(b.byteOffset + p + 8, b.byteOffset + p + 8 + (Math.min(L, b.length - p - 8) & ~1))); p += 8 + L + (L & 1); }
  const paso = Math.round(sr * 0.005) * ch, niv = []; for (let i = 0; i < x.length; i += paso) { let s = 0; const fin = Math.min(x.length, i + paso); for (let k = i; k < fin; k++) s += x[k] * x[k]; niv.push(Math.max(0, Math.min(1, (10 * Math.log10(s / (fin - i) / 32768 ** 2 + 1e-9) + 44) / 16))); }
  const y = new Float32Array(n); let v = 0; for (let i = 0; i < n; i++) { const q = niv[Math.floor(i / SR / 0.005) + 2] ?? 0; v += (q - v) * (q > v ? 0.008 : 0.00025); y[i] = v; } return y;
};
const cfg = JSON.parse(fs.readFileSync(process.argv[2], "utf8")), total = cfg.total / 30, n = Math.ceil((total + 0.4) * SR), az = azarDe(cfg.semilla ?? "short");
const tramos = (cfg.musica?.length ? cfg.musica : [{ a: 0, b: cfg.total, n: 2 }]).map((q) => ({ a: q.a / 30, b: q.b / 30, n: q.n }));
const { pista, bpm } = componer({ animo: cfg.animo, bpm: cfg.bpm, total, tramos, cortes: (cfg.cortes ?? []).map((c) => c / 30), az, n });
const fx = new Pista(n), eco = new Pista(n); let lado = 1;
for (const e of cfg.sonidos ?? []) { const s = efecto(e.s, e.d, az), g = s.g * (e.v ?? 1), t = e.t - s.antes; lado = -lado; if (s.cruza) fx.cruza(t, s.x, g, -0.8 * lado, 0.8 * lado); else fx.suma(t, s.x, g, e.s === "bombo" || e.s === "sello" ? 0 : 0.16 * lado); if (s.eco) eco.suma(t, s.x, g * s.eco); }
eco.eco(1, 0.82); for (let i = 0; i < n; i++) { fx.L[i] += eco.eL[i] * 0.8; fx.R[i] += eco.eR[i] * 0.8; }
// mientras hay voz, los efectos ceden solo entre 900 y 5200 Hz: conservan el golpe grave y el brillo sin tapar consonantes
if (cfg.voz && fs.existsSync(cfg.voz)) { const v = presencia(cfg.voz, n); for (const c of [fx.L, fx.R]) { const m = filtra(filtra(c, 900, 0.7, "a"), 5200, 0.7, "b"); for (let i = 0; i < n; i++) c[i] -= 0.8 * v[i] * m[i]; } }
fs.writeFileSync(path.join(cfg.out, "musica.wav"), pista.bytes(Math.min(0.115 / Math.max(1e-6, pista.rms()), 0.95 / pista.pico()))); fs.writeFileSync(path.join(cfg.out, "efectos.wav"), fx.bytes(0.8));
console.log(`Música «${cfg.animo}» a ${bpm.toFixed(0)} bpm y ${(cfg.sonidos ?? []).length} efectos`);
