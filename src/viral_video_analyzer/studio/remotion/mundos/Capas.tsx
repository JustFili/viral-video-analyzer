// Lo que va encima del 3D: letras grandes, subtítulos, transiciones y líneas de velocidad. Funciones puras del cuadro `f`.
import React from "react";
import { ALTO_MARCA, FPS, Shot, Spec, azar, clamp, esCarrera, frena, golpeEn, marcaDe, pop, resorte, suave, tomaEn } from "./tipos";
import negra from "./OpenSans-ExtraBold.ttf";
import condensada from "./OpenSans-CondensedExtraBold.ttf";

export const CONDENSADA = "'JF Condensada', 'Arial Black', sans-serif", NEGRA = "'JF Negra', 'Arial Black', sans-serif";
let lista: Promise<unknown> | null = null;
/** la tipografía del canal viaja con el motor: no depende de lo que tenga instalado el equipo */
export const cargarLetras = () => (lista ??= Promise.all([["JF Negra", negra], ["JF Condensada", condensada]].map(([n, u]) => new FontFace(n, `url(${u})`).load().then((x) => document.fonts.add(x)))));

const TINTA = "#17121c", lleno: React.CSSProperties = { position: "absolute", inset: 0 };
const aclara = (hex: string, k: number) => { const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k))); return `rgb(${c.join(",")})`; };
const ENTRADAS = ["salta", "cae", "sello", "lado", "gira"] as const;
export const Marca: React.FC<{ s: Shot; i: number; f: number; golpe: number }> = ({ s, i, f, golpe }) => {
  const g = i ? f - s.a - 3 : 60 + f; if (!s.marca_text || g < 0) return null; // el gancho ya está puesto en el primer cuadro: es lo que se ve al deslizar
  const { filas, largo, tam, chico } = marcaDe(s), modo = s.entrada ?? ENTRADAS[(i * 3 + s.marca_text.length) % 5], c = s.marca_color || "#ffd23f";
  const sale = clamp((s.b - f) / 4), giro = (i % 2 ? 1 : -1) * 2.6, sello = modo === "sello", bloque = i ? (sello ? 1 + 1.5 * (1 - frena(g / 5)) : 1) : 1 + 0.1 * (1 - frena(f / 7)), tiembla = sello && g > 4 ? Math.exp(-(g - 4) / 4) * 12 : 0, paso = Math.min(0.55, 5 / s.marca_text.length); let n = 0;
  const capa = (relleno: boolean) => filas.map((fila, y) => (
    <div key={y} style={{ whiteSpace: "pre", height: tam * 0.98, lineHeight: `${tam * 0.98}px` }}>
      {[...fila].map((q) => {
        const k = n++ % s.marca_text.length, u = (g - k * paso) / FPS; let tr = "";
        if (modo === "salta") tr = `translateY(${(1 - resorte(u, 17, 9)) * 90}px) scale(${clamp(resorte(u, 17, 9), 0, 1.4)})`; else if (modo === "cae") tr = `translateY(${(1 - resorte(u, 15, 8)) * -260}px) rotate(${(1 - resorte(u, 15, 8)) * -14}deg)`;
        else if (modo === "lado") tr = `translateX(${(1 - resorte(u, 13, 8)) * (i % 2 ? 700 : -700)}px) skewX(${(1 - resorte(u, 13, 8)) * 24}deg)`; else if (modo === "gira") tr = `rotateY(${(1 - frena(u / 0.26)) * 100}deg) scale(${pop(u / 0.24)})`;
        const vivo = Math.sin(f * 0.13 + k * 0.6) * 3.2 + golpe * Math.sin(f * 1.7 + k) * 4;
        return <span key={k} style={{ display: "inline-block", minWidth: q === " " ? tam * 0.2 : undefined, transform: `translateY(${vivo}px) ${tr}`, opacity: sello || u > 0 ? 1 : 0, ...(relleno ? { position: "relative", color: c } : { color: TINTA, WebkitTextStroke: `${tam * 0.2}px ${TINTA}`, textShadow: `0 ${tam * 0.055}px 0 ${TINTA}, 0 ${tam * 0.1}px 0 ${TINTA}` }) }}>{q}{relleno && q !== " " && <span style={{ position: "absolute", left: 0, top: 0, color: aclara(c, 0.58), clipPath: "inset(-10% -10% 49% -10%)" }}>{q}</span>}</span>;
      })}
    </div>
  ));
  const fondo = capa(false); n = 0; const frente = capa(true), sub = (g - 4 - largo * 0.4) / FPS;
  return (
    <div style={{ position: "absolute", top: ALTO_MARCA, left: 40, right: 40, textAlign: "center", fontFamily: CONDENSADA, fontWeight: 800, fontSize: tam, letterSpacing: tam * 0.012, transform: `translate(${azar(Math.floor(f), 3) * tiembla}px, ${azar(Math.floor(f), 5) * tiembla}px) rotate(${giro}deg) scale(${Math.max(0.001, bloque * (1 + golpe * 0.09) * pop(sale))})`, opacity: sello && i ? clamp(g / 2) : 1 }}>
      <div style={{ position: "relative" }}><div>{fondo}</div><div style={lleno}>{frente}</div></div>
      {s.marca_sub && sub > 0 && <div style={{ width: "fit-content", margin: `${tam * 0.12}px auto 0`, lineHeight: 1.36, padding: "2px 30px 8px", borderRadius: 18, background: TINTA, color: "#fff", fontFamily: NEGRA, fontSize: chico, letterSpacing: 0, transform: `scale(${clamp(resorte(sub, 16, 9), 0, 1.2)}, ${clamp(resorte(sub, 16, 9), 0, 1.2)})` }}>{s.marca_sub}</div>}
    </div>
  );
};

/** bloques que tapan la pantalla justo en el corte y se abren en la escena nueva */
const Bloques: React.FC<{ spec: Spec; i: number; f: number }> = ({ spec, i, f }) => {
  const s = spec.shots[i], sig = spec.shots[i + 1], entra = i > 0 && s.transition === "bloques" ? 1 - (f - s.a) / 9 : 0, sale = sig?.transition === "bloques" ? 1 - (s.b - f) / 7 : 0, k = Math.max(entra, sale); if (k <= 0) return null;
  const c = (entra > sale ? s : sig).marca_color || "#6b38d8", dir = (entra > sale ? i : i + 1) % 2 ? 1 : -1;
  return <svg viewBox="0 0 9 16" preserveAspectRatio="none" style={{ ...lleno, width: "100%", height: "100%" }}>{Array.from({ length: 144 }, (_, n) => { const x = n % 9, y = Math.floor(n / 9), orden = ((dir > 0 ? x : 8 - x) + y * 0.5) / 15.5, q = suave((k * 1.7 - (entra > sale ? 1 - orden : orden) * 0.7) / 1); if (q <= 0) return null; const t = q * 1.03; return <g key={n}><rect x={x + 0.5 - t / 2} y={y + 0.5 - t / 2} width={t} height={t} fill={aclara(c, (azar(n, 3) - 0.5) * 0.5)} /><rect x={x + 0.5 - t / 2} y={y + 0.5 - t / 2} width={t} height={t * 0.14} fill="#fff" opacity={0.28} /></g>; })}</svg>;
};
const Rapidez: React.FC<{ f: number; fuerza: number }> = ({ f, fuerza }) => (
  <svg viewBox="0 0 1080 1920" style={{ ...lleno, width: "100%", height: "100%" }}>{Array.from({ length: 22 }, (_, i) => { const k = Math.floor(f / 2.5), a = azar(i, k) * 6.283, x = Math.cos(a), y = Math.sin(a) * 1.6, r = 560 + azar(i, k + 7) * 170, w = 0.006 + azar(i, k + 3) * 0.013, x2 = Math.cos(a - w), y2 = Math.sin(a - w) * 1.6, x3 = Math.cos(a + w), y3 = Math.sin(a + w) * 1.6, R = 1100; return <path key={i} d={`M${540 + x * r} ${960 + y * r}L${540 + x2 * R} ${960 + y2 * R}L${540 + x3 * R} ${960 + y3 * R}Z`} fill="#fff" opacity={fuerza} />; })}</svg>
);

/** subtítulos del canal, solo para la vista previa: en el video final los quema ffmpeg con el mismo estilo */
export type Sub = { a: number; b: number; w: { t: string; a: number; b: number; x?: boolean }[] };
export const Subs: React.FC<{ subs: Sub[]; f: number }> = ({ subs, f }) => {
  const s = subs.find((q) => f >= q.a && f < q.b); if (!s) return null; const g = f - s.a, e = [0.5, 0.88, 1.06, 1.15, 1.02, 1][Math.min(5, Math.floor(g))];
  return <div style={{ position: "absolute", left: 40, right: 40, top: 1290, textAlign: "center", fontFamily: NEGRA, fontWeight: 800, fontSize: 105 * Math.min(1, 14.3 / s.w.map((w) => w.t).join(" ").length), lineHeight: 1.1, color: "#fff", WebkitTextStroke: `20px ${TINTA}`, paintOrder: "stroke fill", transform: `translateY(-50%) scale(${e})`, whiteSpace: "nowrap" }}>{s.w.map((w, i) => { const on = f >= w.a && f < (s.w[i + 1]?.a ?? s.b); return <span key={i} style={{ color: on ? "#ffd12e" : "#fff" }}>{w.t}{i < s.w.length - 1 ? " " : ""}</span>; })}</div>;
};

export const Capas: React.FC<{ spec: Spec; f: number; subs?: Sub[] }> = ({ spec, f, subs }) => {
  const i = tomaEn(spec.shots, f), s = spec.shots[i], golpe = golpeEn(spec, f), veloz = esCarrera(spec.style) ? 0.26 : s.effect === "velocidad" ? 0.55 : 0;
  return <>{veloz > 0 && <Rapidez f={f} fuerza={veloz} />}<Marca s={s} i={i} f={f} golpe={golpe} /><Bloques spec={spec} i={i} f={f} />{subs && <Subs subs={subs} f={f} />}</>;
};
