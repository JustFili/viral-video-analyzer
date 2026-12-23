// Personajes de tinta: el mismo esqueleto del muñeco de bloques, dibujado a mano encima del mundo 3D.
// Cada articulación se lleva a la pantalla y ahí se traza, así que actúa, gira y habla igual desde cualquier cámara.
import * as THREE from "three";
import { Hero, clamp, lerp } from "./tipos";
import { Cara, Gesto, gesto } from "./cara";
import { Articulado, Miembro, Pose, herramienta, pivote, postura } from "./cuerpo";
import { SIN_LINEA, TINTA } from "./contorno";
import { LADO, brillo, claro, estampa, mezcla, sombra } from "./estampas";
import { lienzo } from "./voxel";

type P2 = [number, number];
/** lugar en la hoja y cuántos píxeles mide ahí un metro */
type P3 = [number, number, number];
type G2 = CanvasRenderingContext2D;
const V = new THREE.Vector3(), { PI, sin, cos, abs, max, min, hypot, atan2 } = Math;

// ------------------------------------------------------------------ hoja
/** Hoja transparente del tamaño de la pantalla, puesta a la distancia de los personajes. Se dibuja un píxel por cada píxel del video. */
export class Lamina {
  malla: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>; g: G2; W = 0; H = 0; cam!: THREE.PerspectiveCamera;
  /** de dónde viene la luz, en pantalla */ luz: P2 = [0.6, -0.8];
  /** a qué distancia quedó la hoja */ fondo = 5;
  private c: HTMLCanvasElement; private tex: THREE.CanvasTexture; private tan = 1; private arr = new THREE.Vector3(); private ojo = new THREE.Vector3(); private fre = new THREE.Vector3(); private cerca = 1e9;
  constructor() {
    [this.c, this.g] = lienzo(8, 8); const t = (this.tex = new THREE.CanvasTexture(this.c)); t.userData.propia = true; t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
    this.malla = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.02, fog: false })); this.malla.frustumCulled = false; this.malla.layers.set(SIN_LINEA);
    // el revelado final le resta un poco de luz a todo (tono «neutral»): se la devolvemos para que cada color salga como se eligió
    this.malla.material.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace("#include <opaque_fragment>", "float mn = min(outgoingLight.r, min(outgoingLight.g, outgoingLight.b)); outgoingLight += mn < 0.04 ? sqrt(mn / 6.25) - mn : 0.04;\n#include <opaque_fragment>"); };
  }
  empezar(cam: THREE.PerspectiveCamera, alto: number, sol: THREE.Vector3) {
    const H = Math.round(alto), W = Math.round((H * 9) / 16), e = cam.matrixWorld.elements; if (H !== this.H) { this.c.width = this.W = W; this.c.height = this.H = H; this.tex.dispose(); }
    this.cam = cam; this.tan = Math.tan((cam.fov * PI) / 360); this.arr.set(e[4], e[5], e[6]); this.fre.set(-e[8], -e[9], -e[10]); this.ojo.set(e[12], e[13], e[14]); this.cerca = 1e9;
    const x = sol.x * e[0] + sol.y * e[1] + sol.z * e[2], y = sol.dot(this.arr), n = hypot(x, y) || 1; this.luz = [x / n, -y / n];
    this.g.setTransform(1, 0, 0, 1, 0, 0); this.g.clearRect(0, 0, W, H); this.g.lineCap = this.g.lineJoin = "round";
  }
  /** distancia a la cámara, medida hacia el fondo de la pantalla */
  hondo(v: THREE.Vector3) { return -V.copy(v).applyMatrix4(this.cam.matrixWorldInverse).z; }
  punto(v: THREE.Vector3): P3 {
    const z = max(0.3, this.hondo(v)); V.copy(v).project(this.cam); const x = V.x, y = V.y, k = this.H / (2 * z * this.tan); this.cerca = min(this.cerca, z);
    // lo dibujado abajo de este punto tapa el piso que se ve ahí, y ese piso está más cerca que el personaje
    V.set(x, y - (0.3 * k) / this.H, 0.5).unproject(this.cam).sub(this.ojo); const baja = -V.y / V.dot(this.fre), alto = this.ojo.y - 0.16; if (baja > 0 && alto > 0) this.cerca = min(this.cerca, alto / baja);
    return [(x * 0.5 + 0.5) * this.W, (0.5 - y * 0.5) * this.H, k];
  }
  /** cómo se ve girado un objeto: vuelta, cabeceo y ladeo respecto a quien mira */
  giro(o: THREE.Object3D) {
    const m = o.matrixWorld, z = new THREE.Vector3().setFromMatrixPosition(m).sub(this.ojo).negate().normalize(), x = new THREE.Vector3().crossVectors(this.arr, z).normalize(), y = new THREE.Vector3().crossVectors(z, x);
    const f = new THREE.Vector3().setFromMatrixColumn(m, 2).normalize(), u = new THREE.Vector3().setFromMatrixColumn(m, 1).normalize(), yaw = atan2(f.dot(x), f.dot(z)), pitch = Math.asin(clamp(f.dot(y), -1, 1));
    const r0 = x.clone().multiplyScalar(cos(yaw)).addScaledVector(z, -sin(yaw)), u0 = x.clone().multiplyScalar(-sin(yaw) * sin(pitch)).addScaledVector(y, cos(pitch)).addScaledVector(z, -cos(yaw) * sin(pitch));
    return { yaw, pitch, lado: atan2(u.dot(r0), u.dot(u0)) * cos(yaw) };
  }
  terminar(tinte: THREE.Color) {
    const m = this.malla, { cam } = this; m.visible = this.cerca < 1e8; if (!m.visible) return; const D = (this.fondo = max(0.3, this.cerca - 0.03)), h = 2 * D * this.tan;
    V.set(0, 0, -D).applyMatrix4(cam.projectionMatrix); const z = V.z, a = new THREE.Vector3(-1, -1, z).unproject(cam); m.position.set(1, 1, z).unproject(cam).add(a).multiplyScalar(0.5); m.quaternion.copy(cam.quaternion); m.scale.set((h * 9) / 16, h, 1);
    m.material.color.copy(tinte); this.tex.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ trazos
const entinta = (g: G2, w: number) => { g.strokeStyle = TINTA; g.lineWidth = w; g.stroke(); };
/** brazo o pierna: tubo con borde de tinta y sombra del lado contrario a la luz. `abre`: dónde empieza el borde, para que la manga nazca del torso sin costura */
const tubo = (g: G2, q: P2[], w: number, color: string, b: number, luz: P2, abre = 0) => {
  const [a, m, z = m] = q, e: P2 = q[2] ? [lerp(m[0], 2 * m[0] - (a[0] + z[0]) / 2, 0.72), lerp(m[1], 2 * m[1] - (a[1] + z[1]) / 2, 0.72)] : [(a[0] + m[0]) / 2, (a[1] + m[1]) / 2], traza = () => { g.beginPath(); g.moveTo(...a); g.quadraticCurveTo(...e, ...z); };
  if (abre) { const f: P2 = [lerp(e[0], z[0], abre), lerp(e[1], z[1], abre)]; g.beginPath(); g.moveTo(lerp(lerp(a[0], e[0], abre), f[0], abre), lerp(lerp(a[1], e[1], abre), f[1], abre)); g.quadraticCurveTo(...f, ...z); g.lineCap = "butt"; entinta(g, w + 2 * b); g.lineCap = "round"; } else { traza(); entinta(g, w + 2 * b); }
  traza(); g.strokeStyle = color; g.lineWidth = w; g.stroke();
  g.save(); g.translate(-luz[0] * w * 0.25, -luz[1] * w * 0.25); traza(); g.strokeStyle = sombra(color); g.lineWidth = w * 0.48; g.stroke(); g.restore();
};
const elipse = (g: G2, x: number, y: number, rx: number, ry: number, color: string, b = 0, giro = 0) => { g.beginPath(); g.ellipse(x, y, max(0.1, rx), max(0.1, ry), giro, 0, 7); if (b) { g.strokeStyle = TINTA; g.lineWidth = b * 2; g.stroke(); } g.fillStyle = color; g.fill(); };
/** relleno en dos tonos: la misma forma corrida hacia la luz deja una media luna de sombra */
const volumen = (g: G2, p: Path2D, color: string, luz: P2, corre: number, k = 0.3) => { g.save(); g.clip(p); g.fillStyle = sombra(color, k); g.fill(p); g.translate(luz[0] * corre, luz[1] * corre); g.fillStyle = color; g.fill(p); g.restore(); };
/** óvalo que puede ser más cuadrado (`n` alto) y más angosto abajo */
const ovalo = (a: number, b: number, nArriba = 2.05, nAbajo = 2.35, punta = 0.07) => {
  const p = new Path2D(); for (let i = 0; i <= 72; i++) { const t = (i / 72) * PI * 2, c = cos(t), s = sin(t), e = 2 / (s < 0 ? nArriba : nAbajo), y = Math.sign(s) * abs(s) ** e, x = Math.sign(c) * abs(c) ** e * (1 - punta * y); i ? p.lineTo(x * a, y * b) : p.moveTo(x * a, y * b); } p.closePath(); return p;
};

type Forma = "suelta" | "abierta" | "dedo" | "puno";
const MANO: Record<string, Forma> = { senalar: "dedo", pensar: "dedo", celebrar: "abierta", saltar: "abierta", asustado: "abierta", caer: "abierta", encoger: "abierta", explotar: "abierta", mostrar: "abierta", desmayo: "abierta", facepalm: "abierta", reir: "suelta", correr: "puno", caminar: "puno", picar: "puno", atacar: "puno", jugar: "puno", volar: "puno", acechar: "abierta" };
/** `ang`: hacia dónde sale del brazo; `s`: de qué lado va el pulgar */
const mano = (g: G2, x: number, y: number, ang: number, k: number, piel: string, forma: Forma, b: number, s: number) => {
  const r = 0.074 * k, dedos: [P2, P2, number][] = [], d = (a: number, y0: number, l: number, w = 0.044) => dedos.push([[r * 0.55, y0 * k], [r * 0.7 + cos(a) * l * k, y0 * k + sin(a) * l * k], w * k]);
  if (forma === "abierta") for (const [i, l] of [[-1.5, 0.082], [-0.5, 0.1], [0.5, 0.1], [1.5, 0.08]]) d(i * 0.3, i * 0.036, l); else if (forma === "dedo") { d(0, -0.026 * s, 0.135, 0.05); d(0.1, 0.022 * s, 0.03, 0.05); } else if (forma === "suelta") for (const i of [-1, 0, 1]) d(i * 0.1, i * 0.036, 0.052, 0.046);
  if (forma !== "puno") dedos.push([[0, -r * 0.4 * s], [r * 0.75, (-0.105 - (forma === "abierta" ? 0.02 : 0)) * k * s], 0.046 * k]);
  g.save(); g.translate(x, y); g.rotate(ang); const pinta = (c: string, m: number) => { g.strokeStyle = g.fillStyle = c; for (const [p, q, w] of dedos) { g.beginPath(); g.moveTo(...p); g.lineTo(...q); g.lineWidth = w + 2 * m; g.stroke(); } g.beginPath(); g.arc(r * 0.45, 0, r * (forma === "puno" ? 1.14 : 1) + m, 0, 7); g.fill(); };
  pinta(TINTA, b); pinta(piel, 0); if (forma === "puno") { g.strokeStyle = sombra(piel, 0.55); g.lineWidth = b * 0.7; for (const i of [-1, 0, 1]) { g.beginPath(); g.moveTo(r * 1.15, i * r * 0.46); g.lineTo(r * 1.5, i * r * 0.44); g.stroke(); } } g.restore();
};

// ------------------------------------------------------------------ gente
export type Traje = Hero & { tipo?: "zombi" | "esqueleto" | "robot" | "villano"; audifonos?: boolean; melena?: boolean; ojo?: string };
/** fleco: por dónde pasa la orilla del pelo alrededor de la cabeza [vuelta, altura] */
const ORILLA: P2[] = [[-3.142, -0.62], [-2.15, -0.56], [-1.68, -0.16], [-1.36, -0.24], [-1.17, 0.5], [-0.92, 0.4], [-0.66, 0.78], [-0.24, 0.36], [0.06, 0.82], [0.44, 0.44], [0.66, 0.76], [0.96, 0.4], [1.17, 0.52], [1.36, -0.24], [1.68, -0.16], [2.15, -0.56], [3.142, -0.62]];
const orilla = (f: number) => { let i = 1; while (ORILLA[i][0] < f && i < ORILLA.length - 1) i++; const [a, p] = ORILLA[i - 1], [b, q] = ORILLA[i], u = clamp((f - a) / (b - a)); return lerp(p, q, q < p ? u ** 1.5 : 1 - (1 - u) ** 1.5); };
/** mechones de la coronilla [lugar, ancho, alto] */
const MECHON: [number, number, number][] = [[-0.2, 0.2, 0.15], [0.05, 0.27, 0.31], [0.27, 0.2, 0.17]], PICOS: [number, number, number][] = [[-1.15, 0.3, 0.2], [-0.72, 0.32, 0.3], [-0.25, 0.32, 0.42], [0.2, 0.32, 0.44], [0.68, 0.32, 0.32], [1.12, 0.3, 0.2]];
const picoDe = (u: number, lista: [number, number, number][]) => max(0, ...lista.map(([c, w, h]) => { const d = (u - c) / w; return d < -1 || d > 0.55 ? 0 : h * (d < 0 ? (1 + d) ** 1.4 : 1 - d / 0.55); }));

const bulto = (geo: THREE.BufferGeometry, y = 0) => { const m = new THREE.Mesh(geo.translate(0, y, 0), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); m.castShadow = true; m.layers.set(SIN_LINEA); return m; };

export class Monito extends Articulado {
  private cara: Cara; private G!: Gesto; private p!: Pose; private T = 0.64;
  constructor(private h: Traje) {
    super(); const { L, T } = this;
    // cuerpo invisible: solo da la sombra del piso, en la misma pose
    const miembro = (x: number, y: number, alto: number, r: number): Miembro => { const m = alto / 2, geo = () => new THREE.CapsuleGeometry(r, m * 0.8, 3, 8), punta = pivote(0, -m * 0.86, 0), medio = pivote(0, -m, 0, bulto(geo(), -m / 2), punta); return { raiz: pivote(x, y, 0, bulto(geo(), -m / 2), medio), medio, punta }; };
    this.pI = miembro(-0.14, L, L, 0.08); this.pD = miembro(0.14, L, L, 0.08); this.bI = miembro(-0.35, T - 0.08, 0.6, 0.06); this.bD = miembro(0.35, T - 0.08, 0.6, 0.06);
    this.cabeza = pivote(0, T, 0, bulto(new THREE.SphereGeometry(0.36, 16, 12), 0.31)); this.cuerpo = pivote(0, L, 0, bulto(new THREE.CapsuleGeometry(0.24, 0.3, 4, 12), T / 2), this.bI.raiz, this.bD.raiz, this.cabeza);
    this.todo.add(this.pI.raiz, this.pD.raiz, this.cuerpo); this.root.add(this.todo); this.cara = new Cara(false, h);
  }
  cima(v: THREE.Vector3) { return this.cabeza.localToWorld(v.set(0, 0.32, 0)); }
  posar(p: Pose) {
    const { r, ras } = postura(p), cae = r.vuelta; r.vuelta = 0; // en papel uno se desmaya de lado, para que se le vea la cara
    this.articular(r, p.mira, p.pirueta); if (cae) { this.todo.rotation.z = cae; this.todo.position.x -= sin(-cae) * 0.98; this.todo.position.y += 0.16 * sin(-cae); }
    this.p = p; this.G = gesto(ras, p.voz, p.golpe ?? 0, p.t, p.semilla ?? 0, [(p.mira?.[0] ?? 0) * 0.5, 0]); this.cara.pintar(this.G);
  }
  dibujar(l: Lamina) {
    const { g } = l, { h, T, p, cuerpo } = this, W = new THREE.Vector3(); this.root.updateWorldMatrix(true, true);
    const en = (o: THREE.Object3D, x = 0, y = 0, z = 0) => l.punto(W.set(x, y, z).applyMatrix4(o.matrixWorld)), lejos = (o: THREE.Object3D, x = 0, y = 0, z = 0) => l.hondo(W.set(x, y, z).applyMatrix4(o.matrixWorld));
    const torso = l.giro(cuerpo), centro = lejos(cuerpo, 0, T / 2), cad = en(cuerpo, 0, 0.02), cue = en(cuerpo, 0, T), k = (cad[2] + cue[2]) / 2, b = 0.0165 * k, xy = (q: P3): P2 => [q[0], q[1]], hueso = h.tipo === "esqueleto";
    const manga = h.shirt, piel = h.skin, forma = MANO[p.accion] ?? (p.accion === "hablar" ? "suelta" : "suelta"), util = herramienta(p.accion);
    // piernas y zapatos
    const pierna = (m: Miembro, s: number) => {
      const a = en(cuerpo, s * 0.13, 0.04), r = en(m.medio), t = en(m.punta), q = t[2], pie = en(m.medio, 0, -0.29), dedo = en(m.medio, 0, -0.29, 0.15), dx = pie[0] - t[0], dy = pie[1] - t[1], n = hypot(dx, dy), ab: P2 = n > 0.012 * q ? [dx / n, dy / n] : [0, 1], fr = (dedo[0] - pie[0]) * ab[1] - (dedo[1] - pie[1]) * ab[0];
      tubo(g, [xy(a), xy(r), [lerp(r[0], t[0], 0.8), lerp(r[1], t[1], 0.8)]], (hueso ? 0.075 : 0.15) * q, h.pants, b, l.luz);
      const x0 = min(0, fr) - 0.092 * q, x1 = max(0, fr) + 0.092 * q, z = new Path2D(); z.roundRect(x0, -0.125 * q, x1 - x0, 0.135 * q, [0.075 * q, 0.075 * q, 0.028 * q, 0.028 * q]);
      g.save(); g.translate(pie[0], pie[1]); g.rotate(atan2(ab[1], ab[0]) - PI / 2); g.strokeStyle = TINTA; g.lineWidth = 2 * b; g.stroke(z); volumen(g, z, h.tipo ? sombra(h.pants, 0.25) : "#f6f7fb", l.luz, 0.04 * q, 0.22); g.clip(z); g.fillStyle = h.tipo ? sombra(h.pants, 0.5) : manga; g.fillRect(x0, -0.03 * q, x1 - x0, 0.05 * q); g.strokeStyle = TINTA; g.lineWidth = b * 0.7; g.beginPath(); g.moveTo(x0, -0.03 * q); g.lineTo(x1, -0.03 * q); g.stroke(); g.restore();
    };
    for (const [m, s] of ([[this.pI, -1], [this.pD, 1]] as [Miembro, number][]).sort((u, v) => lejos(v[0].punta) - lejos(u[0].punta))) pierna(m, s);
    // brazos: detrás o delante del torso, según dónde quedó la mano
    const brazo = (m: Miembro, s: number, frente = false) => {
      const a = en(cuerpo, s * 0.19, T - 0.12), e = en(m.medio), t = en(m.punta), q = t[2], ang = atan2(t[1] - e[1], t[0] - e[0]), w = (hueso ? 0.05 : 0.105) * lerp(k, q, 0.5), dir: P2 = [cos(ang), sin(ang)];
      const conUtil = util && util !== "control" && s > 0; if (conUtil) { const f = en(m.punta, 0, -0.1, 0.62), c = estampa(util), n = hypot(f[0] - t[0], f[1] - t[1]), v: P2 = n > 0.05 * q ? [(f[0] - t[0]) / n, (f[1] - t[1]) / n] : dir, lado = 1.02 * q * clamp(n / (0.5 * q), 0.72, 1.1); g.save(); g.translate(t[0] + dir[0] * 0.05 * q, t[1] + dir[1] * 0.05 * q); g.rotate(atan2(v[1], v[0]) + PI / 4); g.drawImage(c, (-lado * 26) / LADO, (-lado * 86) / LADO, lado, lado); g.restore(); }
      tubo(g, [xy(a), xy(e), xy(t)], w, manga, b, l.luz, frente && !hueso ? 0.16 : 0); if (!hueso) { g.beginPath(); g.moveTo(t[0] - dir[0] * 0.035 * q, t[1] - dir[1] * 0.035 * q); g.lineTo(t[0], t[1]); entinta(g, w * 1.16 + 2 * b); g.strokeStyle = claro(manga, 0.22); g.lineWidth = w * 1.16; g.stroke(); }
      mano(g, t[0] + dir[0] * 0.012 * q, t[1] + dir[1] * 0.012 * q, ang, q, piel, conUtil ? "puno" : p.accion === "bailar" && s < 0 ? "suelta" : p.accion === "pensar" && s < 0 ? "puno" : p.accion === "senalar" && s < 0 ? "puno" : p.accion === "volar" && s < 0 ? "abierta" : forma, b, s * (cos(torso.yaw) < 0 ? -1 : 1));
    };
    const brazos = ([[this.bI, -1], [this.bD, 1]] as [Miembro, number][]).map(([m, s]) => ({ m, s, z: lejos(m.punta) })).sort((u, v) => v.z - u.z), atras = brazos.filter((q) => q.z > centro - 0.05), adelante = brazos.filter((q) => q.z <= centro - 0.05);
    const cab = l.giro(this.cabeza), cc = en(this.cabeza, 0, 0.31), deEspaldas = cos(cab.yaw) < 0;
    if (h.tipo === "villano") this.capa(l, cad, cue, k, b, torso.yaw);
    if (h.melena && !deEspaldas) this.melena(l, cc, cab, b);
    for (const q of atras) brazo(q.m, q.s);
    this.torso(l, cad, cue, k, b, torso.yaw); if (h.melena && deEspaldas) this.melena(l, cc, cab, b);
    this.cabezota(l, cc, cab, b);
    if (util === "control") { const q = en(cuerpo, 0, 0.27, 0.42), w = 0.56 * q[2]; g.save(); g.translate(q[0], q[1]); g.rotate(torso.lado); g.drawImage(estampa(util), -w / 2, -w / 2, w, w); g.restore(); }
    for (const q of adelante) brazo(q.m, q.s, true);
  }
  private torso(l: Lamina, cad: P3, cue: P3, k: number, b: number, yaw: number) {
    const { g } = l, { h, p } = this, dx = cue[0] - cad[0], dy = cue[1] - cad[1], largo = max(0.12 * k, hypot(dx, dy)), ancho = lerp(1, 0.82, abs(sin(yaw))), wa = 0.272 * k * ancho, wb = 0.205 * k * ancho, c = h.shirt;
    // en su propio eje: la cadera en 0 y el cuello en -largo
    g.save(); g.translate(cad[0], cad[1]); g.rotate(atan2(dy, dx) + PI / 2); const f = atan2(dy, dx) + PI / 2, luz: P2 = [l.luz[0] * cos(f) + l.luz[1] * sin(f), -l.luz[0] * sin(f) + l.luz[1] * cos(f)];
    const s = new Path2D(); s.moveTo(-wb, -largo + 0.05 * k); s.bezierCurveTo(-wb - 0.045 * k, -largo * 0.62, -wa - 0.02 * k, -largo * 0.36, -wa, -0.02 * k); s.bezierCurveTo(-wa * 0.96, 0.085 * k, wa * 0.96, 0.085 * k, wa, -0.02 * k); s.bezierCurveTo(wa + 0.02 * k, -largo * 0.36, wb + 0.045 * k, -largo * 0.62, wb, -largo + 0.05 * k); s.bezierCurveTo(wb * 0.8, -largo - 0.05 * k, -wb * 0.8, -largo - 0.05 * k, -wb, -largo + 0.05 * k); s.closePath();
    g.strokeStyle = TINTA; g.lineWidth = 2.5 * b; g.stroke(s); volumen(g, s, c, luz, 0.085 * k); g.clip(s);
    const X = (ang: number, r = 1) => sin(yaw + ang) * wa * r, ve = (ang: number) => cos(yaw + ang) > 0.05, fr = max(0, cos(yaw));
    // pretina
    g.fillStyle = sombra(c, 0.24); g.beginPath(); g.rect(-wa * 1.2, -0.035 * k, wa * 2.4, 0.2 * k); g.fill(); g.strokeStyle = TINTA; g.lineWidth = b * 0.8; g.beginPath(); g.moveTo(-wa * 1.1, -0.045 * k); g.quadraticCurveTo(0, 0.0 * k, wa * 1.1, -0.045 * k); g.stroke();
    if (h.tipo === "esqueleto" && fr > 0.1) { g.strokeStyle = "#f4f1e8"; g.lineWidth = 0.034 * k; for (let i = 0; i < 4; i++) { const y = -largo * (0.82 - i * 0.18), w = wb * (1 - i * 0.1) * fr; g.beginPath(); g.moveTo(X(0) - w, y - 0.02 * k); g.quadraticCurveTo(X(0), y + 0.05 * k, X(0) + w, y - 0.02 * k); g.stroke(); } g.beginPath(); g.moveTo(X(0), -largo * 0.9); g.lineTo(X(0), -largo * 0.1); g.stroke(); }
    else if (h.tipo === "robot" && fr > 0.1) { const w = 0.27 * k * fr, x = X(0) - w / 2; g.fillStyle = "#2a3346"; g.beginPath(); g.roundRect(x, -largo * 0.68, w, 0.21 * k, 0.03 * k); entinta(g, 2 * b); g.fill(); ["#ff5a5a", "#ffd23f", "#58e08a"].forEach((q, i) => elipse(g, x + w * (0.22 + i * 0.28), -largo * 0.68 + 0.065 * k, 0.026 * k * fr, 0.026 * k, abs(sin(p.t * 5 + i * 2)) > 0.4 ? q : sombra(q, 0.6))); g.strokeStyle = "#5ad1ff"; g.lineWidth = 0.016 * k; g.beginPath(); for (let i = 0; i <= 12; i++) g.lineTo(x + w * (0.12 + i * 0.063), -largo * 0.68 + 0.15 * k + sin(p.t * 9 + i * 1.4) * 0.024 * k); g.stroke(); }
    else {
      if (fr > 0.08) { // bolsa de canguro y cordones
        const w = 0.175 * k * fr, x = X(0, 0.9), y = -largo * 0.17, q = new Path2D(); q.moveTo(x - w, y); q.lineTo(x - w * 0.97, y - 0.06 * k); q.quadraticCurveTo(x - w * 0.6, y - 0.075 * k, x - w * 0.52, y - 0.14 * k); q.lineTo(x + w * 0.52, y - 0.14 * k); q.quadraticCurveTo(x + w * 0.6, y - 0.075 * k, x + w * 0.97, y - 0.06 * k); q.lineTo(x + w, y); q.quadraticCurveTo(x, y + 0.03 * k, x - w, y); g.fillStyle = claro(c, 0.16); g.fill(q); g.strokeStyle = TINTA; g.lineWidth = b * 0.9; g.stroke(q);
      }
      for (const s2 of [-1, 1]) if (ve(s2 * 0.3) && !h.tipo) { const x = X(s2 * 0.3, 0.86), y = -largo * 0.93, z = sin(p.t * 5 + s2) * 0.008 * k, fin = y + 0.19 * k; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + z, y + 0.1 * k, x + z * 2, fin); entinta(g, 0.028 * k + b); g.strokeStyle = "#fffaf0"; g.lineWidth = 0.02 * k; g.stroke(); elipse(g, x + z * 2, fin + 0.012 * k, 0.017 * k, 0.022 * k, "#ffd23f", b * 0.6); }
      if (h.tipo === "zombi") { g.fillStyle = sombra(c, 0.5); for (const [x, y, w] of [[-0.12, 0.62, 0.07], [0.1, 0.36, 0.09], [0.02, 0.8, 0.05]]) { g.beginPath(); g.moveTo((x - w) * k, -largo * y); g.lineTo(x * k, -largo * y - 0.022 * k); g.lineTo((x + w) * k, -largo * y + 0.012 * k); g.lineTo(x * k, -largo * y + 0.03 * k); g.fill(); } }
    }
    g.restore();
    if (h.tipo !== "esqueleto" && h.tipo !== "robot") { // gorro de la sudadera: asoma a los lados del cuello
      const u: P2 = [dx / largo, dy / largo]; elipse(g, cue[0] + u[0] * 0.012 * k, cue[1] + u[1] * 0.012 * k, 0.265 * k * lerp(1, 0.85, abs(sin(yaw))), 0.098 * k, h.tipo === "villano" ? "#c01f3a" : claro(c, 0.13), b, f); elipse(g, cue[0] + u[0] * 0.035 * k, cue[1] + u[1] * 0.035 * k, 0.19 * k, 0.06 * k, sombra(c, 0.45), 0, f);
    }
  }
  private capa(l: Lamina, cad: P3, cue: P3, k: number, b: number, yaw: number) {
    const { g } = l, t = this.p.t, on = (i: number) => sin(t * 4 + i) * 0.03 * k, x = cue[0], y = cue[1], fin = cad[1] + 0.5 * k, q = new Path2D(), z = -sin(yaw) * 0.12 * k; q.moveTo(x - 0.19 * k, y - 0.02 * k); q.quadraticCurveTo(x - 0.46 * k, (y + fin) / 2, x - 0.44 * k + z + on(0), fin); for (let i = 0; i < 4; i++) q.quadraticCurveTo(x + (-0.33 + i * 0.22) * k + z, fin - 0.09 * k, x + (-0.22 + i * 0.22) * k + z + on(i + 1), fin + (i % 2 ? 0 : 0.03) * k); q.quadraticCurveTo(x + 0.46 * k, (y + fin) / 2, x + 0.19 * k, y - 0.02 * k); q.closePath();
    g.strokeStyle = TINTA; g.lineWidth = 2.4 * b; g.stroke(q); volumen(g, q, "#a3182f", l.luz, 0.06 * k, 0.4);
  }
  private melena(l: Lamina, c: P3, cab: { yaw: number; lado: number }, b: number) {
    const { g } = l, k = c[2], z = -sin(cab.yaw) * 0.08 * k, m = (i: number) => sin(this.p.t * 3 + i) * 0.014 * k, q = new Path2D(); q.moveTo(-0.38 * k, -0.08 * k); q.bezierCurveTo(-0.5 * k + z, 0.16 * k, -0.42 * k + z, 0.4 * k, -0.53 * k + z + m(0), 0.66 * k); for (let i = 0; i < 4; i++) q.quadraticCurveTo((-0.4 + i * 0.265) * k + z, 0.6 * k, (-0.265 + i * 0.265) * k + z + m(i), (i % 2 ? 0.69 : 0.73) * k); q.bezierCurveTo(0.42 * k + z, 0.4 * k, 0.5 * k + z, 0.16 * k, 0.38 * k, -0.08 * k); q.closePath();
    g.save(); g.translate(c[0], c[1]); g.rotate(cab.lado * 0.7); g.strokeStyle = TINTA; g.lineWidth = 2.4 * b; g.stroke(q); volumen(g, q, h2(this.h.hair), l.luz, 0.05 * k, 0.4); g.restore();
  }
  private cabezota(l: Lamina, c: P3, cab: { yaw: number; pitch: number; lado: number }, b: number) {
    const { g } = l, { h, p } = this, e = this.todo.scale, z = this.cabeza.scale.x, k = c[2], robot = h.tipo === "robot", hueso = h.tipo === "esqueleto", a = 0.362 * k * e.x * z * (robot ? 0.94 : 1), bb = 0.338 * k * e.y * z * (robot ? 0.92 : 1), yaw = cab.yaw, pitch = clamp(cab.pitch, -0.75, 0.75);
    const cy = cos(yaw), sy = sin(yaw), cp = cos(pitch), sp = sin(pitch), rot = (x: number, y: number, w: number): P3 => { const y1 = y * cp + w * sp, z1 = w * cp - y * sp; return [(x * cy + z1 * sy) * a, -y1 * bb, z1 * cy - x * sy]; }, esf = (f: number, y: number, r = 1) => rot(sin(f) * cos(y) * r, sin(y) * r, cos(f) * cos(y) * r);
    g.save(); g.translate(c[0], c[1]); g.rotate(cab.lado); const s = sin(cab.lado), q = cos(cab.lado), luz: P2 = [l.luz[0] * q + l.luz[1] * s, -l.luz[0] * s + l.luz[1] * q];
    const cara = robot ? ovalo(a, bb, 5.5, 5.5, 0) : hueso ? ovalo(a, bb, 2.05, 2.1, 0.2) : ovalo(a, bb), piel = h.skin;
    const lado = (s2: number) => { // audífono, oreja o tornillo
      const [x, y] = rot(s2 * 1.07, -0.06, 0), gr = abs(sy), w = lerp(0.055, 0.12, gr) * k, al = 0.138 * k, fuera = s2 * cy * 0.022 * k;
      if (h.audifonos) { g.beginPath(); g.roundRect(x - w, y - al, 2 * w, 2 * al, min(w, al) * 0.9); entinta(g, 2.2 * b); g.fillStyle = "#262a38"; g.fill(); elipse(g, x + fuera, y, w * lerp(0.62, 0.68, gr), al * 0.68, "#27e1f5", b * 0.8); elipse(g, x + fuera + luz[0] * w * 0.12, y + luz[1] * al * 0.2, w * 0.26, al * 0.3, "#c4fbff"); }
      else if (robot) { g.beginPath(); g.roundRect(x - w * 0.8, y - al * 0.6, 1.6 * w, 1.2 * al, 0.02 * k); entinta(g, 2 * b); g.fillStyle = "#59657a"; g.fill(); }
      else if (!hueso) { elipse(g, x * 0.96, y + 0.02 * k, lerp(0.05, 0.07, gr) * k, 0.075 * k, piel, b); g.strokeStyle = sombra(piel, 0.45); g.lineWidth = b * 0.8; g.beginPath(); g.arc(x * 0.97, y + 0.02 * k, 0.03 * k, s2 > 0 ? -1.2 : 2, s2 > 0 ? 1.4 : 4.4); g.stroke(); }
    };
    const orden = [-1, 1].sort((u, v) => rot(u, 0, 0)[2] - rot(v, 0, 0)[2]), detras = orden.filter((u) => rot(u, 0, 0)[2] < -0.16 || !h.audifonos), frente = orden.filter((u) => !detras.includes(u)); detras.forEach(lado);
    if (robot) { const [x, y] = rot(0, 1, 0), m = sin(p.t * 6) * 0.02 * k; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x, y - 0.1 * k, x + m, y - 0.17 * k); entinta(g, 0.03 * k + 2 * b); g.strokeStyle = "#8e9ab0"; g.lineWidth = 0.03 * k; g.stroke(); elipse(g, x + m, y - 0.2 * k, 0.052 * k, 0.052 * k, sin(p.t * 8) > 0 ? "#ff5a5a" : "#ffb3a0", b); }
    g.strokeStyle = TINTA; g.lineWidth = 2.6 * b; g.stroke(cara); volumen(g, cara, piel, luz, 0.075 * k, 0.24);
    const conPelo = !robot && !hueso, pelo = conPelo ? this.pelo(esf, a, bb) : null; g.save(); g.clip(cara);
    if (pelo) { g.save(); g.translate(0, 0.032 * k); g.fillStyle = sombra(piel, 0.34); g.fill(pelo); g.restore(); }
    const [fx, fy, fz] = esf(0, -0.13); if (hueso && fz > 0.1) { const n = esf(0, -0.26, 1); g.fillStyle = TINTA; g.beginPath(); g.moveTo(n[0], n[1] - 0.03 * k); g.lineTo(n[0] - 0.026 * k, n[1] + 0.02 * k); g.lineTo(n[0] + 0.026 * k, n[1] + 0.02 * k); g.fill(); }
    const rasgos = () => { if (fz <= 0.1) return; const d = 0.585 * k * z; g.save(); g.translate(fx * 0.86, fy * 0.9 + 0.006 * k); g.scale(max(0.3, abs(cy)) * e.x, max(0.4, cp) * e.y); g.drawImage(this.cara.tex.image as HTMLCanvasElement, -d / 2, -d / 2, d, d); g.restore(); };
    rasgos(); if (h.tipo === "zombi" && fz > 0.1) { const [x, y] = esf(0.55, 0.12); g.strokeStyle = sombra(piel, 0.7); g.lineWidth = b * 0.9; g.beginPath(); g.moveTo(x - 0.05 * k, y - 0.03 * k); g.lineTo(x + 0.05 * k, y + 0.03 * k); for (const u of [-0.5, 0, 0.5]) { g.moveTo(x + u * 0.08 * k + 0.014 * k, y + u * 0.05 * k - 0.024 * k); g.lineTo(x + u * 0.08 * k - 0.014 * k, y + u * 0.05 * k + 0.024 * k); } g.stroke(); }
    g.restore();
    if (pelo) { g.strokeStyle = TINTA; g.lineWidth = 2.3 * b; g.stroke(pelo); volumen(g, pelo, h2(h.hair), luz, 0.05 * k, 0.42); g.save(); g.clip(pelo); g.strokeStyle = claro(h2(h.hair), 0.34); g.lineWidth = 0.03 * k; const u = atan2(luz[1], luz[0]); g.beginPath(); g.ellipse(0, 0, a * 0.8, bb * 0.86, 0, u - 0.42, u + 0.2); g.stroke(); g.beginPath(); g.ellipse(0, 0, a * 0.8, bb * 0.86, 0, u + 0.32, u + 0.4); g.stroke(); g.restore(); }
    if (h.audifonos) { g.beginPath(); for (let i = 0; i <= 30; i++) { const t = (i / 30) * PI, [x, y] = rot(cos(t) * 1.09, sin(t) * 1.13 - 0.03, 0); i ? g.lineTo(x, y) : g.moveTo(x, y); } entinta(g, 0.052 * k + 2 * b); g.strokeStyle = "#27e1f5"; g.lineWidth = 0.052 * k; g.stroke(); g.strokeStyle = "#b8f8ff"; g.lineWidth = 0.014 * k; g.stroke(); }
    if (h.tipo === "villano") for (const s2 of [-1, 1]) { const [x, y] = rot(s2 * 0.62, 0.82, 0.1), w = 0.06 * k; g.beginPath(); g.moveTo(x - w, y + 0.03 * k); g.quadraticCurveTo(x + s2 * 0.02 * k, y - 0.09 * k, x + s2 * 0.13 * k, y - 0.17 * k); g.quadraticCurveTo(x + s2 * 0.12 * k, y - 0.03 * k, x + w, y + 0.05 * k); entinta(g, 2 * b); g.fillStyle = "#f2e2c4"; g.fill(); }
    frente.forEach(lado); g.restore();
  }
  /** contorno del pelo: la orilla que se alcanza a ver y, de regreso, la coronilla con sus mechones */
  private pelo(esf: (f: number, y: number, r?: number) => P3, a: number, bb: number) {
    const N = 150, aro = Array.from({ length: N }, (_, i) => { const f = -PI + (2 * PI * i) / N; return esf(f, orilla(f), 1.005); }), ini = aro.findIndex((q, i) => q[2] > 0 && aro[(i + N - 1) % N][2] <= 0), s = new Path2D(); if (ini < 0) return null;
    const ve: P3[] = []; for (let i = 0; i < N; i++) { const q = aro[(ini + i) % N]; if (q[2] <= 0) break; ve.push(q); } ve.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
    const A = atan2(ve[ve.length - 1][1] / bb, ve[ve.length - 1][0] / a), B0 = atan2(ve[0][1] / bb, ve[0][0] / a), B = B0 > A ? B0 - 2 * PI : B0, lista = this.h.tipo === "villano" ? PICOS : MECHON, giro = esf(0, 1.35)[0] / a, vivo = sin(this.p.t * 3.1) * 0.03 + (this.p.golpe ?? 0) * 0.06;
    for (let i = 0; i <= 90; i++) { const t = lerp(A, B, i / 90), r = 1.055 + picoDe(t + PI / 2 - giro * 0.5 - vivo, lista) * (this.h.tipo === "zombi" ? 0.6 : 1); s.lineTo(cos(t) * a * r, sin(t) * bb * r); } s.closePath(); return s;
  }
}
/** el pelo casi negro pierde sus trazos: se aclara un poco */
const h2 = (c: string) => (brillo(c) < 150 ? mezcla(c, "#6b4a5e", 0.25) : c);

// ------------------------------------------------------------------ animales
const PELAJE: Record<string, [string, string]> = { gato: ["#f0a04b", "#fff1de"], perro: ["#c98d55", "#fff0dc"], dragon: ["#8b46d9", "#ffc93b"], gelatina: ["#62d84e", "#c9ffb8"] };
export class Animalito {
  root = new THREE.Group(); private p!: Pose; private y = 0; private cab = new THREE.Group();
  constructor(private tipo: string) { this.root.add(bulto(new THREE.SphereGeometry(tipo === "gelatina" ? 0.4 : 0.3, 16, 12), 0.36), this.cab); this.cab.add(bulto(new THREE.SphereGeometry(tipo === "gelatina" ? 0.1 : 0.27, 16, 12))); }
  cima(v: THREE.Vector3) { return this.cab.localToWorld(v.set(0, 0.1, 0)); }
  posar(p: Pose) { this.p = p; const s = p.t + (p.semilla ?? 0), mueve = p.accion === "correr" || p.accion === "caminar"; this.y = this.tipo === "dragon" ? 0.62 + sin(s * 4) * 0.13 : this.tipo === "gelatina" ? 0 : abs(sin(s * (mueve ? 9 : p.accion === "saltar" || p.accion === "celebrar" ? 7 : 2.4))) * (mueve || p.accion !== "escuchar" ? 0.13 : 0.02); this.cab.position.set(0, this.y + (this.tipo === "gelatina" ? 0.5 : 0.84), 0.1); }
  dibujar(l: Lamina) {
    this.root.updateWorldMatrix(true, true); const { g } = l, { p, tipo } = this, W = new THREE.Vector3(), t = p.t + (p.semilla ?? 0), pies = l.punto(W.set(0, 0, 0).applyMatrix4(this.root.matrixWorld)), k = pies[2], b = 0.0165 * k, [c1, c2] = PELAJE[tipo], yaw = l.giro(this.root).yaw, Y = (y: number) => pies[1] - (y + this.y) * k, X = (x: number) => pies[0] + x * k, sy = sin(yaw), malo = p.expr === "enojo";
    const parpa = (t % 3.1 < 0.12 ? 0.12 : 1) * (p.expr === "sorpresa" || p.expr === "miedo" ? 1.2 : 1), feliz = p.expr === "risa" || p.expr === "feliz";
    const ojos = (x: number, y: number, sep: number, rx: number, ry: number) => { for (const s of [-1, 1]) { const ex = x + s * sep; elipse(g, ex, y, rx, ry * parpa, TINTA); if (parpa > 0.5) { elipse(g, ex - rx * 0.28, y - ry * 0.36, rx * 0.42, ry * 0.34, "#ffffff"); elipse(g, ex + rx * 0.3, y + ry * 0.4, rx * 0.2, ry * 0.16, "#ffffff"); } if (malo) { g.beginPath(); g.moveTo(ex - s * rx * 1.5, y - ry * 0.75); g.lineTo(ex + s * rx * 1.5, y - ry * 1.55); entinta(g, b * 2.1); } } };
    const forma = (q: Path2D, c: string, corre = 0.05, m = 2.4) => { g.strokeStyle = TINTA; g.lineWidth = m * b; g.stroke(q); volumen(g, q, c, l.luz, corre * k, 0.28); };
    if (tipo === "gelatina") {
      const q = sin(t * 6), w = 0.47 * (1 - q * 0.09) * k, al = 0.84 * (1 + q * 0.14) * k, x = pies[0], y = pies[1] - max(0, q) * 0.3 * k, s = new Path2D(); s.moveTo(x - w, y); s.bezierCurveTo(x - w * 1.08, y - al * 0.7, x - w * 0.72, y - al, x, y - al); s.bezierCurveTo(x + w * 0.72, y - al, x + w * 1.08, y - al * 0.7, x + w, y); s.quadraticCurveTo(x, y + 0.05 * k, x - w, y); s.closePath();
      g.save(); g.globalAlpha = 0.86; forma(s, c1, 0.09); g.restore(); g.save(); g.clip(s); elipse(g, x - w * 0.45, y - al * 0.74, w * 0.2, al * 0.1, c2, 0, -0.6); for (const [u, v, r] of [[0.5, 0.2, 0.035], [-0.6, 0.35, 0.026], [0.62, 0.52, 0.02]]) elipse(g, x + w * u, y - al * v, r * k, r * k, c2); g.restore(); const fx = x + sy * w * 0.4; ojos(fx, y - al * 0.52, 0.12 * k, 0.05 * k, 0.074 * k); this.boca(g, fx, y - al * 0.3, k, b, feliz, malo); return;
    }
    const cola = sin(t * (feliz ? 12 : 5)) * 0.16, hx = X(sy * 0.13), hy = Y(0.86), paso = p.accion === "correr" || p.accion === "caminar" ? sin(t * 13) * 0.07 : 0, r = tipo === "gato" ? 0.3 : 0.29;
    if (tipo === "dragon") for (const s of [-1, 1]) { const al = sin(t * 11) * 0.22, q = new Path2D(), x = X(s * 0.16), y = Y(0.52), px = X(s * 0.74), py = Y(0.72 + al); q.moveTo(x, y - 0.08 * k); q.quadraticCurveTo(X(s * 0.42), py - 0.1 * k, px, py); q.quadraticCurveTo(X(s * 0.6), py + 0.1 * k, X(s * 0.52), py + 0.26 * k); q.quadraticCurveTo(X(s * 0.42), py + 0.18 * k, X(s * 0.34), Y(0.36) + 0.02 * k); q.quadraticCurveTo(X(s * 0.27), Y(0.42), x, y + 0.12 * k); q.closePath(); forma(q, c2, 0.03, 2); g.beginPath(); g.moveTo(x, y); g.lineTo(px, py); g.moveTo(x, y); g.lineTo(X(s * 0.52), py + 0.26 * k); entinta(g, b * 0.8); }
    tubo(g, [[X(-sy * 0.1 + 0.16), Y(0.16)], [X(0.44 + cola * 0.4), Y(0.16)], [X(0.42 + cola), Y(tipo === "dragon" ? 0.05 : 0.52)]], (tipo === "perro" ? 0.085 : 0.075) * k, c1, b, l.luz); if (tipo === "gato") elipse(g, X(0.42 + cola), Y(0.53), 0.043 * k, 0.05 * k, c2, b * 0.8);
    const cu = new Path2D(); cu.moveTo(X(-0.13), Y(0.66)); cu.bezierCurveTo(X(-0.27), Y(0.42), X(-0.3), Y(0.04), X(-0.17), Y(0.03)); cu.quadraticCurveTo(X(0), Y(0), X(0.17), Y(0.03)); cu.bezierCurveTo(X(0.3), Y(0.04), X(0.27), Y(0.42), X(0.13), Y(0.66)); cu.closePath(); forma(cu, c1, 0.06); g.save(); g.clip(cu); elipse(g, X(sy * 0.1), Y(0.3), 0.13 * k, 0.23 * k, c2); if (tipo === "dragon") { g.strokeStyle = sombra(c2, 0.3); g.lineWidth = b * 0.8; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(X(sy * 0.1 - 0.13), Y(0.16 + i * 0.1)); g.quadraticCurveTo(X(sy * 0.1), Y(0.13 + i * 0.1), X(sy * 0.1 + 0.13), Y(0.16 + i * 0.1)); g.stroke(); } } g.restore();
    for (const s of [-1, 1]) { const y = Y(0.02 + max(0, paso * s)); tubo(g, [[X(s * 0.105), Y(0.26)], [X(s * 0.11), y]], 0.095 * k, c1, b, l.luz); elipse(g, X(s * 0.112), y, 0.072 * k, 0.05 * k, c2, b); }
    g.save(); g.translate(hx, hy); g.rotate(sin(t * 2.1) * 0.07 + sin(t * 1.3) * 0.04);
    for (const s of [-1, 1]) { const o = new Path2D(); if (tipo === "gato") { o.moveTo(s * 0.27 * k, -0.06 * k); o.quadraticCurveTo(s * 0.33 * k, -0.24 * k, s * 0.255 * k, -0.4 * k); o.quadraticCurveTo(s * 0.13 * k, -0.33 * k, s * 0.06 * k, -0.22 * k); o.closePath(); forma(o, c1, 0.02); const i = new Path2D(); i.moveTo(s * 0.235 * k, -0.17 * k); i.lineTo(s * 0.24 * k, -0.33 * k); i.lineTo(s * 0.13 * k, -0.24 * k); i.closePath(); g.fillStyle = "#ffb3bd"; g.fill(i); }
      else if (tipo === "dragon") { o.moveTo(s * 0.21 * k, -0.17 * k); o.quadraticCurveTo(s * 0.32 * k, -0.3 * k, s * 0.27 * k, -0.45 * k); o.quadraticCurveTo(s * 0.14 * k, -0.38 * k, s * 0.09 * k, -0.24 * k); o.closePath(); forma(o, c2, 0.02); } }
    const ca = ovalo(r * k, 0.265 * k, 2.1, 2.5, -0.05); forma(ca, c1, 0.06, 2.6); g.save(); g.clip(ca); const nx = sy * 0.14 * k; if (tipo === "gato") { g.strokeStyle = sombra(c1, 0.35); g.lineWidth = 0.032 * k; for (const u of [-0.075, 0, 0.075]) { g.beginPath(); g.moveTo(nx * 0.7 + u * k, -0.27 * k); g.lineTo(nx * 0.7 + u * 0.8 * k, (u ? -0.18 : -0.15) * k); g.stroke(); } } else if (tipo === "perro") elipse(g, nx + 0.13 * k, -0.06 * k, 0.12 * k, 0.15 * k, sombra(c1, 0.32), 0, 0.2); g.restore();
    elipse(g, nx, 0.1 * k, (tipo === "gato" ? 0.13 : 0.155) * k, (tipo === "gato" ? 0.085 : 0.11) * k, c2, tipo === "gato" ? 0 : b * 0.9); ojos(nx * 0.9, -0.03 * k, 0.125 * k, 0.045 * k, 0.066 * k);
    if (tipo === "dragon") for (const s of [-1, 1]) elipse(g, nx + s * 0.05 * k, 0.045 * k, 0.014 * k, 0.02 * k, TINTA); else elipse(g, nx, (tipo === "gato" ? 0.055 : 0.035) * k, (tipo === "gato" ? 0.026 : 0.042) * k, (tipo === "gato" ? 0.019 : 0.03) * k, tipo === "gato" ? "#ff7d92" : TINTA, b * 0.7);
    this.boca(g, nx, 0.105 * k, k * 0.85, b, feliz, malo); if (tipo === "gato") { g.beginPath(); for (const s of [-1, 1]) for (const u of [-0.5, 0.5]) { g.moveTo(nx + s * 0.16 * k, 0.085 * k + u * 0.04 * k); g.lineTo(nx + s * 0.34 * k, 0.07 * k + u * 0.12 * k + sin(t * 7) * 0.006 * k); } entinta(g, b * 0.75); }
    if (tipo === "perro") for (const s of [-1, 1]) { const o = new Path2D(), m = sin(t * 6 + s) * 0.02 * k; o.moveTo(s * 0.16 * k, -0.235 * k); o.bezierCurveTo(s * 0.36 * k, -0.28 * k, s * 0.42 * k + m, -0.02 * k, s * 0.34 * k + m, 0.1 * k); o.quadraticCurveTo(s * 0.25 * k, 0.13 * k, s * 0.245 * k, -0.06 * k); o.closePath(); forma(o, sombra(c1, 0.3), 0.02); }
    g.restore();
  }
  private boca(g: G2, x: number, y: number, k: number, b: number, feliz: boolean, malo: boolean) {
    if (malo) { g.beginPath(); for (let i = 0; i <= 6; i++) g.lineTo(x + (i / 3 - 1) * 0.085 * k, y + 0.03 * k + (i % 2 ? 0.02 : -0.006) * k); entinta(g, b * 1.4); return; }
    if (feliz) { g.beginPath(); g.moveTo(x - 0.062 * k, y + 0.012 * k); g.quadraticCurveTo(x, y + 0.03 * k, x + 0.062 * k, y + 0.012 * k); g.quadraticCurveTo(x + 0.05 * k, y + 0.105 * k, x, y + 0.108 * k); g.quadraticCurveTo(x - 0.05 * k, y + 0.105 * k, x - 0.062 * k, y + 0.012 * k); g.closePath(); entinta(g, b * 1.7); g.fillStyle = "#6b1626"; g.fill(); elipse(g, x, y + 0.082 * k, 0.03 * k, 0.02 * k, "#ff6b7d"); return; }
    g.beginPath(); g.moveTo(x - 0.055 * k, y + 0.012 * k); g.quadraticCurveTo(x - 0.028 * k, y + 0.05 * k, x, y + 0.014 * k); g.quadraticCurveTo(x + 0.028 * k, y + 0.05 * k, x + 0.055 * k, y + 0.012 * k); entinta(g, b * 1.4);
  }
}

// ------------------------------------------------------------------ objetos
const texturas = new Map<string, THREE.Texture>();
export const texEstampa = (n: string) => { let t = texturas.get(n); if (!t) { t = new THREE.CanvasTexture(estampa(n)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; texturas.set(n, t); } return t; };
/** plano para una estampa que mide `lado` sin contar su margen */
export const planoEstampa = (lado = 1) => new THREE.PlaneGeometry((lado * LADO) / 100, (lado * LADO) / 100);
/** objeto del guion, recortado como estampa */
export const crearEstampa = (n: string) => { const g = new THREE.Group(), m = new THREE.Mesh(planoEstampa(1.16), new THREE.MeshBasicMaterial({ map: texEstampa(n), transparent: true, alphaTest: 0.05, side: THREE.DoubleSide, fog: false })); m.layers.set(SIN_LINEA); m.castShadow = true; g.add(m); return g; };

// ------------------------------------------------------------------ reparto
const GENTE: Record<string, Traje> = {
  amigo: { shirt: "#f2a516", pants: "#3b4a6b", hair: "#7a3f1d", skin: "#c98a5e" }, amiga: { shirt: "#ff6fa8", pants: "#4a5aa8", hair: "#f3c64a", skin: "#ffd2ae", melena: true },
  zombi: { shirt: "#3f8f96", pants: "#4b4590", hair: "#3f6e36", skin: "#8cc96b", tipo: "zombi" }, esqueleto: { shirt: "#3a3550", pants: "#f4f1e8", hair: "#d8dade", skin: "#f7f4ea", tipo: "esqueleto" },
  robot: { shirt: "#8fa0bd", pants: "#5d6a82", hair: "#5ad1ff", skin: "#c6d2e4", tipo: "robot" }, villano: { shirt: "#3a3052", pants: "#2b2638", hair: "#c01f3a", skin: "#d9c9e8", tipo: "villano" },
};
export type Dibujo = { root: THREE.Group; posar(p: Pose): void; cima(v: THREE.Vector3): THREE.Vector3; dibujar(l: Lamina): void };
export const heroeTinta = (h: Hero): Dibujo => new Monito({ ...h, audifonos: true });
export const compaTinta = (tipo: string): Dibujo | null => (GENTE[tipo] ? new Monito(GENTE[tipo]) : PELAJE[tipo] ? new Animalito(tipo) : null);
