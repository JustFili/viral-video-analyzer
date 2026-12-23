// Contrato con el Studio (studio/styles.py valida estos mismos valores antes de renderizar).
export type Estilo = "craft" | "blocks" | "craft_parkour" | "blocks_obby" | "caricatura";
export type Expr = "feliz" | "risa" | "sorpresa" | "miedo" | "enojo" | "triste" | "pensando" | "neutral" | "harto" | "llanto" | "guino";
export type Shot = {
  a: number; b: number;
  scene: string; action: string; expr: Expr; camera: string;
  buddy: string; props: string[];
  marca_text: string; marca_sub: string; marca_color: string;
  /** cómo entra la toma y qué pasa en ella */
  transition?: string; effect?: string;
  /** cómo entran las letras grandes; lo decide director.py para que el sonido coincida */
  entrada?: string;
  /** solo formatos de Zacilingua: sube (+) o baja (-) la imagen, en fracción de pantalla, y si mueve la boca */
  zona?: [number, number]; habla?: boolean; // qué franja deja libre la tarjeta de Zacilingua (0 arriba, 1 abajo)
};
export type Hero = { shirt: string; pants: string; hair: string; skin: string };
/** `elenco`: usa a un personaje de Zacilingua en vez de `hero`; `limpio`: cámara tranquila, para no competir con las tarjetas */
export type Spec = {
  style: Estilo; hero: Hero; totalFrames: number; shots: Shot[]; elenco?: string; limpio?: boolean; fps?: number;
  /** por cuadro (30 por segundo): qué tan abierta va la boca (0-9) y con qué letra */
  boca?: string; letra?: string;
  /** cuadros de las palabras con énfasis: ahí la cámara, la cara y las letras dan un golpe */
  golpes?: number[];
};
/** El guion se mide en cuadros de 1/30 s. A 60 fps se dibujan también los medios cuadros. */
export const FPS = 30;
export const esCraft = (e: Estilo) => e.startsWith("craft");
export const esTinta = (e: Estilo) => e === "caricatura";
/** cómo se construye lo que sigue: plástico de juguete, o colores planos con línea de tinta */
export const acabado = { tinta: false };
export const esCarrera = (e: Estilo) => e === "craft_parkour" || e === "blocks_obby";

export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const suave = (t: number) => { const x = clamp(t); return x * x * (3 - 2 * x); };
/** llega rápido y frena; para entradas */
export const frena = (t: number) => 1 - (1 - clamp(t)) ** 3;
/** resorte: se pasa un poco y regresa */
export const pop = (t: number) => { const x = clamp(t); return x >= 1 ? 1 : 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2; };
/** resorte que oscila antes de quedarse quieto; `t` en segundos */
export const resorte = (t: number, vel = 14, freno = 6) => (t <= 0 ? 0 : 1 - Math.exp(-freno * t) * Math.cos(vel * t));
/** aleatorio determinista: cada fotograma se dibuja en un proceso distinto y debe salir idéntico */
export const azar = (n: number, m = 0) => { const s = Math.sin(n * 127.1 + m * 311.7) * 43758.5453; return s - Math.floor(s); };
export const ruido = (x: number, z: number) => {
  const xi = Math.floor(x), zi = Math.floor(z), u = suave(x - xi), v = suave(z - zi);
  return lerp(lerp(azar(xi, zi), azar(xi + 1, zi), u), lerp(azar(xi, zi + 1), azar(xi + 1, zi + 1), u), v);
};
/** cuadro del guion que toca dibujar, a los cuadros por segundo que sea */
export const cuadro = (n: number, fps = FPS) => (n * FPS) / fps;
export const tomaEn = (shots: Shot[], f: number) => { const i = shots.findIndex((s) => f < s.b); return i < 0 ? shots.length - 1 : i; };

/** letras grandes de la toma: renglones, tamaño y hasta dónde bajan (px de 1920); la cámara les deja lugar */
export const ALTO_MARCA = 190;
const ANCHOS: [string, number][] = [["IJÍ¡!.,:'", 0.29], [" ", 0.18], ["-", 0.33], ["¿?", 0.4], ["EFLSTZÉ", 0.45], ["DGHNÑOQUÓÚÜ", 0.61], ["MW%", 0.82]];
/** ancho de un texto en la condensada, en veces su tamaño y con el borde incluido */
const anchoDe = (t: string) => 0.2 + [...t].reduce((n, q) => n + 0.012 + (ANCHOS.find(([l]) => l.includes(q))?.[1] ?? 0.54), 0);
export const marcaDe = (s: Shot) => {
  const t = s.marca_text.toUpperCase(), p = t.split(" "); let filas = [t];
  if (anchoDe(t) > 5.9 && p.length > 1) { let dif = 1e9; for (let i = 1; i < p.length; i++) { const a = p.slice(0, i).join(" "), b = p.slice(i).join(" "), d = Math.max(anchoDe(a), anchoDe(b)); if (d < dif) { dif = d; filas = [a, b]; } } }
  const largo = Math.max(...filas.map((x) => x.length)), tam = Math.min(filas.length > 1 ? 168 : 212, 940 / Math.max(...filas.map(anchoDe))), chico = Math.min(52, 1180 / Math.max(10, s.marca_sub.length));
  return { filas, largo, tam, chico, bajo: ALTO_MARCA + filas.length * tam * 0.98 + tam * 0.12 + (s.marca_sub ? chico * 1.36 + 34 : 0) };
};

export type Voz = { abre: number; letra: string; fuerza: number };
const nivel = (s: string, k: number) => (k < 0 || k >= s.length ? 0 : (s.charCodeAt(k) - 48) / 9);
/** boca en el cuadro `f`. Sin datos de voz, mueve la boca con un vaivén creíble. */
export const vozEn = (sp: Spec, f: number, habla = true): Voz => {
  if (!habla) return { abre: 0, letra: "-", fuerza: 0 };
  if (!sp.boca) { const t = f / FPS, q = clamp((Math.sin(t * 19) + Math.sin(t * 11.3) + 0.2) / 1.6); return { abre: q, letra: "aeoia"[Math.floor(t * 5.3) % 5], fuerza: 0.5 }; }
  const k = Math.floor(f), u = f - k; let fuerza = 0; for (let i = -6; i <= 6; i++) fuerza += nivel(sp.boca, k + i) / 13;
  return { abre: lerp(nivel(sp.boca, k), nivel(sp.boca, k + 1), u), letra: sp.letra?.[k] ?? "a", fuerza };
};
/** 0 a 1: sube justo antes de la palabra con énfasis y baja en medio segundo */
export const golpeEn = (sp: Spec, f: number) => {
  let m = 0; for (const g of sp.golpes ?? []) { const d = f - g; if (d > -2 && d < 15) m = Math.max(m, suave((d + 2) / 4) * (1 - suave((d - 3) / 12))); } return m;
};
/** cuántos énfasis lleva la toma: cada uno deja la cámara un poco más cerca */
export const pasosEn = (sp: Spec, s: Shot, f: number) => { let n = 0; for (const g of sp.golpes ?? []) if (g > s.a + 5 && g < s.b - 6) n += suave((f - g + 2) / 5); return n; };
