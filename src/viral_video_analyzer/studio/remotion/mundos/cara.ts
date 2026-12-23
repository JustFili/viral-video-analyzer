// Cara animada. Un solo juego de rasgos continuos para los dos acabados: tinta (juguete) y píxel (cubos).
// Los labios siguen la voz real, parpadea, mira a la cámara y las expresiones se funden en vez de saltar.
import * as THREE from "three";
import { Expr, Voz, azar, clamp, lerp, suave } from "./tipos";
import { lienzo, tono } from "./voxel";

export type Rasgos = {
  ojo: number; pupila: number; cierra: number; arco: number; medio: number; guino: number;
  cejaY: number; cejaA: number; cejaUna: number;
  curva: number; ancho: number; abre: number; dientes: number; ladeo: number;
  mx: number; my: number; rubor: number; tiembla: number; llora: number;
};
const B: Rasgos = { ojo: 1, pupila: 1, cierra: 0, arco: 0, medio: 0, guino: 0, cejaY: 0, cejaA: 0, cejaUna: 0, curva: 0.1, ancho: 0.5, abre: 0, dientes: 0, ladeo: 0, mx: 0, my: 0, rubor: 0, tiembla: 0, llora: 0 };
/** `cejaA` + = enojo, - = preocupación; `arco` = ojos ^^; `medio` = párpado a medias */
export const RASGOS: Record<Expr, Rasgos> = {
  neutral: B,
  feliz: { ...B, ojo: 1.04, cejaY: 0.2, curva: 0.95, ancho: 0.78, rubor: 0.8 },
  risa: { ...B, arco: 1, cejaY: 0.5, curva: 1, ancho: 1, abre: 0.72, dientes: 1, rubor: 1 },
  sorpresa: { ...B, ojo: 1.3, pupila: 0.62, cejaY: 1, curva: 0, ancho: 0.3, abre: 0.5 },
  miedo: { ...B, ojo: 1.34, pupila: 0.3, cejaY: 0.7, cejaA: -0.8, curva: -0.35, ancho: 0.8, abre: 0.36, dientes: 1, tiembla: 1 },
  enojo: { ...B, ojo: 0.98, pupila: 0.8, medio: 0.18, cejaY: -0.45, cejaA: 1, curva: -0.7, ancho: 0.6, dientes: 0.8 },
  triste: { ...B, ojo: 1.06, cejaY: 0.2, cejaA: -1, curva: -0.85, ancho: 0.42, my: 0.25 },
  pensando: { ...B, cejaY: 0.25, cejaUna: 0.7, curva: -0.1, ancho: 0.28, ladeo: 0.5, mx: 0.75, my: -0.7 },
  harto: { ...B, ojo: 1, medio: 0.52, cejaY: -0.15, curva: -0.12, ancho: 0.46 },
  llanto: { ...B, arco: -1, cejaY: 0.35, cejaA: -1, curva: -0.7, ancho: 0.8, abre: 0.5, llora: 1, tiembla: 0.4 },
  guino: { ...B, ojo: 1.04, guino: 1, cejaY: 0.25, cejaUna: 0.5, curva: 0.95, ancho: 0.7, ladeo: 0.2, rubor: 0.7 },
};
const CLAVES = Object.keys(B) as (keyof Rasgos)[];
export const mezclar = (a: Rasgos, b: Rasgos, k: number) => { if (k >= 1) return { ...b }; const r = {} as Rasgos; for (const c of CLAVES) r[c] = lerp(a[c], b[c], k); return r; };

/** forma de la boca por letra: [ancho, apertura, redonda, dientes] */
const LETRA: Record<string, [number, number, number, number]> = {
  a: [1, 1, 0.25, 0.7], e: [1.12, 0.62, 0, 1], i: [1.18, 0.42, 0, 1], o: [0.66, 0.9, 1, 0], u: [0.48, 0.6, 1, 0],
  f: [0.9, 0.24, 0, 1], s: [1.05, 0.26, 0, 1], l: [0.95, 0.5, 0.1, 0.5], m: [0.9, 0, 0, 0], "-": [1, 0, 0, 0],
};
export type Gesto = { r: Rasgos; ancho: number; abre: number; redonda: number; dientes: number; parpado: number; t: number };
/** parpadeo cada 2 a 4 s, con dobles de vez en cuando */
const parpadeo = (t: number, sem: number) => {
  const c = 2.7 + azar(sem, 40) * 0.9, k = Math.floor(t / c), en = 0.4 + azar(k, sem + 41) * (c - 1.1), d = t - k * c - en;
  const uno = (x: number) => (x > 0 && x < 0.16 ? 1 - Math.abs(x / 0.08 - 1) : 0); return Math.max(uno(d), azar(k, sem + 42) > 0.72 ? uno(d - 0.24) : 0);
};
/** junta expresión, voz, énfasis y mirada en lo que se dibuja en este instante */
export const gesto = (base: Rasgos, voz: Voz, golpe: number, t: number, sem = 0, mira: [number, number] = [0, 0]): Gesto => {
  const r = { ...base }, q = LETRA[voz.letra] ?? LETRA.a, v = clamp(voz.abre * 1.15);
  r.cejaY += golpe * 0.45; if (r.arco === 0) r.ojo *= 1 + golpe * 0.09;
  const salto = Math.floor(t * 1.1 + sem), vago = suave((t * 1.1 + sem - salto) * 7);
  r.mx = clamp(r.mx + mira[0] + lerp(azar(salto - 1, 8) - 0.5, azar(salto, 8) - 0.5, vago) * 0.3, -1, 1); r.my = clamp(r.my + mira[1] + lerp(azar(salto - 1, 9) - 0.5, azar(salto, 9) - 0.5, vago) * 0.16, -1, 1);
  const abre = Math.max(r.abre * (1 - v * 0.35), v * q[1] * (0.62 + 0.38 * Math.max(r.ancho, 0.5)));
  return { r, ancho: lerp(r.ancho, clamp(r.ancho * 0.45 + 0.42) * q[0], Math.min(1, v * 2.4)), abre, redonda: Math.max(v * q[2], r.ancho < 0.35 && r.abre > 0.3 ? 1 : 0), dientes: Math.max(r.dientes, q[3] * v), parpado: r.arco ? 0 : parpadeo(t, sem), t };
};

const TINTA = "#1b1420";
/** dibujo en un cuadro de 512: el personaje de juguete */
export const caraTinta = (g: CanvasRenderingContext2D, G: Gesto, ceja = TINTA) => {
  const { r, t } = G, k = g.canvas.width / 512; g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, 512, 512); g.lineCap = g.lineJoin = "round";
  const tx = r.tiembla * Math.sin(t * 61) * 3.4, ty = r.tiembla * Math.cos(t * 53) * 2.2; g.translate(tx, ty);
  if (r.rubor > 0.05) for (const s of [-1, 1]) { const d = g.createRadialGradient(256 + s * 158, 268, 2, 256 + s * 158, 268, 44); d.addColorStop(0, `rgba(255,92,112,${0.5 * r.rubor})`); d.addColorStop(1, "rgba(255,92,112,0)"); g.fillStyle = d; g.fillRect(256 + s * 158 - 50, 218, 100, 100); }
  for (const s of [-1, 1]) {
    const cx = 256 + s * 92 + r.mx * 9, cy = 196 + r.my * 8, guina = r.guino > 0.5 && s > 0, alto = 55 * r.ojo * (1 - G.parpado * 0.94), an = 40 * r.ojo * (1 + G.parpado * 0.14);
    g.strokeStyle = TINTA; g.lineWidth = 19;
    if (Math.abs(r.arco) > 0.5 || guina) { // ojos cerrados: ^ de alegría o al revés, de llanto
      const h = (guina ? 1 : r.arco) * 34; g.beginPath(); g.moveTo(cx - 40, cy + h * 0.55); g.quadraticCurveTo(cx, cy - h * 1.15, cx + 40, cy + h * 0.55); g.stroke();
    } else {
      g.save(); g.beginPath(); g.ellipse(cx, cy, an, Math.max(5, alto), 0, 0, 7); g.fillStyle = r.pupila < 0.97 ? "#ffffff" : TINTA; g.fill();
      if (r.pupila < 0.97) { g.lineWidth = 11; g.stroke(); } g.clip();
      const px = cx + r.mx * an * 0.34, py = cy + r.my * alto * 0.3, q = clamp(r.pupila * 0.98); g.fillStyle = TINTA; if (r.pupila < 0.97) { g.beginPath(); g.ellipse(px, py, an * q, alto * q, 0, 0, 7); g.fill(); }
      if (G.parpado < 0.6) { g.fillStyle = "#ffffff"; g.beginPath(); g.ellipse(px - 11 * q, py - 21 * q * r.ojo, 14 * q, 17 * q, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(px + 13 * q, py + 22 * q * r.ojo, 7 * q, 8.5 * q, 0, 0, 7); g.fill(); }
      g.restore();
      if (r.medio > 0.05) { const y = cy - alto + alto * 2 * r.medio; g.save(); g.globalCompositeOperation = "destination-out"; g.fillRect(cx - an - 14, cy - alto - 16, an * 2 + 28, y - cy + alto + 16); g.restore(); g.lineWidth = 17; g.beginPath(); g.moveTo(cx - an - 3, y + (r.cejaA > 0.2 ? s * -9 : 0)); g.lineTo(cx + an + 3, y + (r.cejaA > 0.2 ? s * 9 : 0) * 0); g.stroke(); }
    }
    const by = 112 - r.cejaY * 24 - (s > 0 ? r.cejaUna * 26 : 0) - (r.ojo - 1) * 40, inc = r.cejaA * 21; g.strokeStyle = ceja; g.lineWidth = 20; g.beginPath();
    g.moveTo(cx - s * 34, by + inc + 2); g.quadraticCurveTo(cx, by - 9 + (r.cejaA > 0.3 ? 9 : 0), cx + s * 40, by - inc + 4); g.stroke();
    if (r.llora > 0.3) { g.fillStyle = "#6fd0ff"; const x = cx - 17, y0 = cy + 22; g.beginPath(); g.roundRect(x, y0, 34, 290, 14); g.fill(); g.fillStyle = "#c9f0ff"; for (let i = 0; i < 4; i++) { const y = y0 + ((t * 330 + i * 74 + (s > 0 ? 30 : 0)) % 290); g.beginPath(); g.roundRect(x + 7, y, 9, 30, 4); g.fill(); } }
  }
  // boca: elipse doblada sobre una parábola; el mismo trazo da sonrisa, «o» o mueca
  const w = 26 + G.ancho * 82, bx = 256 + r.ladeo * 44 + r.mx * 5, by = 338 + (G.redonda ? 6 : 0), comba = r.curva * (1 - G.redonda * 0.75) * 34, ab = G.abre * (G.redonda ? 62 : 70), y = (x: number) => by + comba * (0.55 - (x / w) ** 2) * 1.35;
  g.strokeStyle = TINTA; g.lineWidth = 17;
  if (ab < 6) { g.beginPath(); for (let i = 0; i <= 20; i++) { const x = -w + (2 * w * i) / 20; i ? g.lineTo(bx + x, y(x)) : g.moveTo(bx + x, y(x)); } g.stroke(); }
  else {
    const arriba = lerp(0.62, 0.1, clamp(r.curva)) * (1 - G.redonda) + G.redonda * 0.95, abajo = lerp(1.02, 1.3, clamp(r.curva)) * (1 - G.redonda) + G.redonda * 1.02;
    const labio = new Path2D(); for (let i = 0; i <= 44; i++) { const a = (i / 44) * Math.PI * 2, x = Math.cos(a) * w, sn = Math.sin(a), q = Math.sign(sn) * Math.abs(sn) ** 0.8; labio.lineTo(bx + x, y(x) + q * ab * (sn < 0 ? arriba : abajo)); } labio.closePath(); g.fillStyle = "#4a0f1d"; g.fill(labio);
    g.save(); g.clip(labio); g.fillStyle = "#ff6b7d"; g.beginPath(); g.ellipse(bx, by + ab * abajo + comba * 0.4, w * 0.62, ab * 0.62, 0, 0, 7); g.fill();
    if (G.dientes > 0.3 && !(G.redonda > 0.6)) { g.fillStyle = "#ffffff"; const h = Math.min(ab * 0.55, 25); g.beginPath(); for (let i = 0; i <= 20; i++) { const x = -w + (2 * w * i) / 20, u = Math.sqrt(Math.max(0, 1 - (x / w) ** 2)) ** 0.8; g.lineTo(bx + x, y(x) - u * ab * arriba); } for (let i = 20; i >= 0; i--) { const x = -w + (2 * w * i) / 20, u = Math.sqrt(Math.max(0, 1 - (x / w) ** 2)) ** 0.8; g.lineTo(bx + x, y(x) - u * ab * arriba + h + 5); } g.fill(); if (r.tiembla > 0.5 || r.cejaA > 0.8) { g.fillRect(bx - w, by - 60, w * 2, 160); g.lineWidth = 6; g.strokeStyle = "#8b7480"; for (let x = -w + 22; x < w; x += 24) { g.beginPath(); g.moveTo(bx + x, by - 60); g.lineTo(bx + x, by + 100); g.stroke(); } g.beginPath(); g.moveTo(bx - w, by + 6); g.lineTo(bx + w, by + 6); g.stroke(); g.strokeStyle = TINTA; g.lineWidth = 17; } }
    g.restore(); g.stroke(labio);
  }
};

/** cara de 16x16: mismo gesto, contado con píxeles */
export const caraPixel = (g: CanvasRenderingContext2D, G: Gesto, h: { skin: string; hair: string }, ojo = "#2f6fd0") => {
  const { r, t } = G, P = (x: number, y: number, c: string) => { if (x >= 0 && x < 16 && y >= 0 && y < 16) { g.fillStyle = c; g.fillRect(x, y, 1, 1); } };
  const tx = r.tiembla > 0.5 && Math.sin(t * 50) > 0 ? 1 : 0, piel = (x: number, y: number) => tono(h.skin, 0.95 + azar(x, y) * 0.08);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) P(x, y, y < 3 || (y < 5 && (x < 3 || x > 12 || azar(x, 3) > 0.45)) || (y < 8 && (x < 1 || x > 14)) ? tono(h.hair, 0.85 + azar(x, y) * 0.35) : piel(x, y));
  const grande = r.ojo > 1.2, y0 = grande ? 6 : 7, y1 = 9, cerrado = G.parpado > 0.45, vx = r.mx > 0.3 ? 1 : r.mx < -0.3 ? -1 : 0;
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? 3 : 9, guina = r.guino > 0.5 && s > 0, dentro = (i: number) => (s < 0 ? i : 3 - i); // i: 0 = orilla, 3 = junto a la nariz
    if (r.arco > 0.5 || guina) { P(x0, 8, "#2a1a1c"); P(x0 + 1, 7, "#2a1a1c"); P(x0 + 2, 7, "#2a1a1c"); P(x0 + 3, 8, "#2a1a1c"); }
    else if (r.arco < -0.5) { P(x0, 7, "#2a1a1c"); P(x0 + 1, 8, "#2a1a1c"); P(x0 + 2, 8, "#2a1a1c"); P(x0 + 3, 7, "#2a1a1c"); }
    else if (cerrado) for (let i = 0; i < 4; i++) P(x0 + i, 8, tono(h.skin, 0.62));
    else for (let y = y0 + (r.medio > 0.4 ? 1 : 0); y <= y1; y++) for (let i = 0; i < 4; i++) {
      const col = dentro(i), ini = clamp((s < 0 ? 2 : 0) + vx + (r.pupila < 0.5 && s < 0 ? 0 : 0), 0, 2), en = i >= ini && i < ini + (r.pupila < 0.5 ? 1 : 2), alto = r.my < -0.4 ? y <= y1 - 1 : r.pupila < 0.5 ? y === 8 : !(grande && y === y0);
      P(x0 + i, y, en && alto ? (r.pupila < 0.5 ? "#16233f" : y === y0 + (grande ? 1 : 0) ? tono(ojo, 0.72) : ojo) : col >= 0 ? "#ffffff" : "#ffffff");
    }
    if (r.medio > 0.4 && !cerrado) for (let i = 0; i < 4; i++) P(x0 + i, y0, tono(h.skin, 0.72));
    const cy = 5 - (r.cejaY + (s > 0 ? r.cejaUna : 0) > 0.55 ? 1 : 0) + (r.cejaY < -0.3 ? 1 : 0);
    for (let i = 0; i < 4; i++) P(x0 + i, cy + (r.cejaA > 0.5 ? (dentro(i) >= 2 ? 1 : 0) - (r.cejaY < -0.3 ? 1 : 0) : r.cejaA < -0.5 ? (dentro(i) >= 2 ? -1 : 0) + 0 : 0), tono(h.hair, 0.66));
    if (r.rubor > 0.4) { P(s < 0 ? 1 : 14, 10, "#ee8f83"); P(s < 0 ? 2 : 13, 10, "#ee8f83"); }
    if (r.llora > 0.3) for (let y = 9; y < 16; y++) P(x0 + 1 + (s < 0 ? 0 : 1), y, (y + Math.floor(t * 14)) % 3 ? "#6fd0ff" : "#d7f4ff");
  }
  const an = Math.round(clamp((G.ancho * 4.4 + 1) * (G.redonda > 0.5 ? 0.75 : 1), 1, 5)), al = Math.round(clamp(G.abre * 4.4, 0, 4)), bx = 8 + (r.ladeo > 0.3 ? 1 : 0) + tx, M = "#4a1b1f";
  if (al < 1) { const c = r.curva; for (let x = -an; x < an; x++) { const orilla = x === -an || x === an - 1; P(bx + x, 12 + (c > 0.4 ? (orilla ? -1 : 0) : c < -0.4 ? (orilla ? 1 : 0) : 0), M); } }
  else for (let y = 0; y < al; y++) for (let x = -an; x < an; x++) {
    const orilla = x === -an || x === an - 1; if (orilla && al > 1 && (y === al - 1 || (y === 0 && r.curva < 0.5))) continue;
    P(bx + x, 11 + y, orilla || G.redonda > 0.5 ? M : y === 0 && G.dientes > 0.3 ? "#ffffff" : r.dientes > 0.6 && r.curva < 0 ? ((x + y) % 2 ? "#ffffff" : M) : y === al - 1 && al > 1 ? "#e2606d" : M);
  }
};

/** textura propia de cada personaje; solo se vuelve a pintar cuando algo cambió */
export class Cara {
  tex: THREE.CanvasTexture; private g: CanvasRenderingContext2D; private antes = "";
  constructor(private pixel: boolean, private h: { skin: string; hair: string }, private ojo?: string) {
    const [c, g] = lienzo(pixel ? 16 : 768, pixel ? 16 : 768); this.g = g; this.tex = new THREE.CanvasTexture(c); this.tex.userData.propia = true; this.tex.colorSpace = THREE.SRGBColorSpace;
    if (pixel) { this.tex.magFilter = THREE.NearestFilter; this.tex.minFilter = THREE.NearestFilter; this.tex.generateMipmaps = false; } else this.tex.anisotropy = 8;
  }
  pintar(G: Gesto) {
    const k = JSON.stringify([G.ancho, G.abre, G.redonda, G.dientes, G.parpado, ...CLAVES.map((c) => G.r[c])].map((v) => Math.round(v * 40))) + (G.r.tiembla || G.r.llora ? G.t.toFixed(3) : ""); if (k === this.antes) return; this.antes = k;
    if (this.pixel) caraPixel(this.g, G, this.h, this.ojo); else caraTinta(this.g, G, tono(this.h.hair, 0.5)); this.tex.needsUpdate = true;
  }
}
