// Contrato con el Studio (studio/styles.py valida estos mismos valores antes de renderizar).
export type Estilo = "craft" | "blocks" | "craft_parkour" | "blocks_obby";
export type Expr = "feliz" | "risa" | "sorpresa" | "miedo" | "enojo" | "triste" | "pensando" | "neutral";
export type Shot = {
  a: number; b: number;
  scene: string; action: string; expr: Expr; camera: string;
  buddy: string; props: string[];
  marca_text: string; marca_sub: string; marca_color: string;
  /** solo formatos de Zacilingua: sube (+) o baja (-) la imagen, en fracción de pantalla, y si mueve la boca */
  dy?: number; habla?: boolean;
};
export type Hero = { shirt: string; pants: string; hair: string; skin: string };
/** `elenco`: usa a un personaje de Zacilingua en vez de `hero`; `limpio`: sin destello en los cortes */
export type Spec = { style: Estilo; hero: Hero; totalFrames: number; shots: Shot[]; elenco?: string; limpio?: boolean };
export const FPS = 30;
export const esCraft = (e: Estilo) => e.startsWith("craft");
export const esCarrera = (e: Estilo) => e === "craft_parkour" || e === "blocks_obby";

export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const suave = (t: number) => { const x = clamp(t); return x * x * (3 - 2 * x); };
/** aleatorio determinista: cada fotograma se dibuja en un proceso distinto y debe salir idéntico */
export const azar = (n: number, m = 0) => { const s = Math.sin(n * 127.1 + m * 311.7) * 43758.5453; return s - Math.floor(s); };
export const ruido = (x: number, z: number) => {
  const xi = Math.floor(x), zi = Math.floor(z), u = suave(x - xi), v = suave(z - zi);
  return lerp(lerp(azar(xi, zi), azar(xi + 1, zi), u), lerp(azar(xi, zi + 1), azar(xi + 1, zi + 1), u), v);
};
