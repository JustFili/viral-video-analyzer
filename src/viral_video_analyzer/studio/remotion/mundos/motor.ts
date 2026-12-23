// El director: decide qué se ve, desde dónde y cómo entra cada toma. Todo depende solo del cuadro `f`,
// así que sirve igual para el video final (cada cuadro en un proceso distinto) y para la vista en vivo del Studio.
import * as THREE from "three";
import { FPS, Shot, Spec, acabado, azar, clamp, esCarrera, esCraft, esTinta, frena, golpeEn, lerp, marcaDe, pasosEn, resorte, ruido, suave, tomaEn, vozEn } from "./tipos";
import { Actor, crearCompa, crearHeroe, crearObjeto } from "./kit";
import { Escena, Luz, T_SALTO, crearCarrera, crearEscena, recorrido } from "./escenas";
import { Efectos, Vista, texAura } from "./fx";
import { LENTE0, Lente } from "./lente";
import { apartar } from "./contorno";
import { Lamina } from "./tinta";

const cielo = (l: Luz) => {
  const c = document.createElement("canvas"); c.width = 4; c.height = 512; const g = c.getContext("2d")!, d = g.createLinearGradient(0, 0, 0, 512);
  d.addColorStop(0, l.arriba); d.addColorStop(0.28, l.arriba); d.addColorStop(0.5, l.abajo); d.addColorStop(1, l.abajo); g.fillStyle = d; g.fillRect(0, 0, 4, 512);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
};
const VEL: Record<string, number> = { caminar: 1.4, correr: 3.4 };
/** cuánto sube la cabeza en cada acción */
const SALTO: Record<string, number> = { celebrar: 0.42, bailar: 0.16, saltar: 0.95, mostrar: 1.1 };
const MALOS = new Set(["zombi", "esqueleto", "villano", "dragon"]), CHICOS = new Set(["gato", "perro", "gelatina"]);
/** qué tanto voltea a ver a la cámara en cada acción */
const ATIENDE: Record<string, number> = { pensar: 0.35, llorar: 0.25, desmayo: 0, facepalm: 0.2, volar: 0.5, picar: 0.8, atacar: 0.7, caer: 0.3, jugar: 0.45, mostrar: 0.5 };
const GLOBO: Record<string, string> = { sorpresa: "exclama", miedo: "gota", enojo: "vena", pensando: "pregunta", triste: "gota", risa: "chispa", guino: "chispa" };
const ESPEJO: Record<string, Shot["expr"]> = { risa: "risa", feliz: "feliz", sorpresa: "sorpresa", miedo: "miedo", triste: "triste", llanto: "triste", enojo: "miedo", harto: "harto", pensando: "neutral" };
const BLANDO: Record<string, number> = { primer_plano: 1, frente: 0.62, orbita: 0.6, holandesa: 0.6, giro: 0.45, baja: 0.35, vertigo: 0.25, cenital: 0.25, lejos: 0 };
type Efecto = NonNullable<Shot["effect"]>;

export type Cuadro = { i: number; s: Shot; lente: Lente };

export class Mundo {
  root = new THREE.Group(); private craft: boolean; private carrera: boolean; private tinta: boolean; private escenas = new Map<string, Escena & { fondo: THREE.Texture }>();
  private heroe: Actor; private compas = new Map<string, Actor | null>(); private objetos = new Map<string, { o: THREE.Group; aura: THREE.Mesh }>(); private fx: Efectos;
  private sol = new THREE.DirectionalLight(); private contra = new THREE.DirectionalLight(); private frente = new THREE.DirectionalLight("#fff6ec"); private hemi = new THREE.HemisphereLight(); private reflector = new THREE.SpotLight("#fff3d6", 0, 14, 0.42, 0.55, 1.1); private cono: THREE.Mesh;
  private domo: THREE.Mesh; private astro: THREE.Mesh; private halo: THREE.Sprite; private estrellas = new THREE.Group(); private niebla = new THREE.Fog("#ffffff", 10, 60);
  /** la hoja donde se dibujan los personajes de tinta, y cuántos píxeles de alto tiene la imagen que se está haciendo */
  private lamina: Lamina | null = null; alto = 1920;
  constructor(public spec: Spec) {
    const craft = (this.craft = esCraft(spec.style)); this.carrera = esCarrera(spec.style); acabado.tinta = this.tinta = esTinta(spec.style); this.fx = new Efectos(craft); this.root.add(this.fx.g);
    this.heroe = crearHeroe(craft, spec.hero, spec.elenco); this.root.add(this.heroe.root); this.preparar();
    const s = this.sol; s.castShadow = true; s.shadow.mapSize.set(2048, 2048); s.shadow.bias = -0.0006; s.shadow.normalBias = 0.03; s.shadow.radius = craft ? 1.6 : this.tinta ? 1 : 4;
    Object.assign(s.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 60 }); this.root.add(s, s.target, this.contra, this.contra.target, this.frente, this.frente.target, this.hemi, this.reflector, this.reflector.target);
    this.cono = new THREE.Mesh(new THREE.ConeGeometry(1.75, 6, 40, 1, true).translate(0, -3, 0), new THREE.MeshBasicMaterial({ color: "#fff1cf", transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); this.root.add(this.cono);
    this.domo = new THREE.Mesh(new THREE.SphereGeometry(160, 32, 24), new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, depthWrite: false })); this.domo.renderOrder = -10;
    this.astro = new THREE.Mesh(craft ? new THREE.PlaneGeometry(11, 11) : new THREE.CircleGeometry(6, 40), new THREE.MeshBasicMaterial({ fog: false }));
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: brillo(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); this.halo.renderOrder = -9;
    const e = new THREE.InstancedMesh(this.tinta ? estrellita() : new THREE.PlaneGeometry(0.7, 0.7), new THREE.MeshBasicMaterial({ color: "#ffffff", fog: false }), 900), q = new THREE.Object3D();
    for (let i = 0; i < 900; i++) { const a = azar(i, 1) * 6.28, h = 0.08 + azar(i, 2) * 1.2; q.position.set(Math.cos(a) * Math.cos(h) * 140, Math.sin(h) * 140, Math.sin(a) * Math.cos(h) * 140); q.lookAt(0, 0, 0); q.scale.setScalar(0.6 + azar(i, 3) * 1.4); q.updateMatrix(); e.setMatrixAt(i, q.matrix); }
    e.frustumCulled = false; this.estrellas.add(e); this.root.add(this.domo, this.astro, this.halo, this.estrellas); if (this.tinta) { apartar(this.root); this.lamina = new Lamina(); this.root.add(this.lamina.malla); }
  }
  /** crea de antemano todo lo que pide el guion, para que ningún corte se trabe */
  preparar() { for (const s of this.spec.shots) { this.escena(s.scene); this.compa(s.buddy); s.props.forEach((p) => this.objeto(p)); } }
  private escena(n: string) {
    const k = this.carrera ? "carrera" : n, hit = this.escenas.get(k); if (hit) return hit; const e = this.carrera ? crearCarrera(this.craft, this.spec.shots, this.spec.totalFrames) : crearEscena(this.craft, n), x = { ...e, fondo: cielo(e.luz) };
    this.escenas.set(k, x); this.root.add(e.g); return x;
  }
  private compa(n: string) { if (!this.compas.has(n)) { const c = crearCompa(this.craft, n); this.compas.set(n, c); if (c) this.root.add(c.root); } return this.compas.get(n)!; }
  private objeto(n: string) {
    const hit = this.objetos.get(n); if (hit) return hit; const o = crearObjeto(this.craft, n), aura = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: texAura(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    this.root.add(o, aura); const x = { o, aura }; this.objetos.set(n, x); return x;
  }
  /** encuadre de la toma, sin temblores ni transiciones */
  private camara(s: Shot, lado: number, p: number, dt: number, z: number, centro: number, dos: boolean) {
    const cp = new THREE.Vector3(), mira = new THREE.Vector3(centro, 1.22, z), e = suave(p), k = dos ? 1.12 : 1; let fov = 40, roll = 0;
    if (s.camera === "orbita") { const a = lado * lerp(-0.85, 0.42, e); cp.set(centro + Math.sin(a) * 5.3 * k, 1.95, z + Math.cos(a) * 5.3 * k); }
    else if (s.camera === "baja") { cp.set(centro + lado * 1.1, 0.32, z + lerp(4.9, 4.15, p) * k); mira.y = 1.42; fov = 46; }
    else if (s.camera === "cenital") { cp.set(centro + lado * 1.3, lerp(6, 4.7, e), z + 4.5 * k); mira.y = 1.3; }
    else if (s.camera === "primer_plano") { cp.set(centro * 0.42 + lado * lerp(0.66, 0.2, p), 1.72, z + lerp(3.35, 2.75, e)); mira.set(centro * 0.42, 1.47, z); }
    else if (s.camera === "lejos") { cp.set(centro + lado * lerp(2.6, 1.6, e), lerp(3.6, 2.8, e), z + lerp(9.6, 7.4, e)); mira.y = 1.55; }
    else if (s.camera === "vertigo") { const d = lerp(3.3, 9.5, e); cp.set(centro + lado * 0.3, 1.55, z + d); mira.y = 1.38; fov = (2 * Math.atan((dos ? 1.9 : 1.22) / d) * 180) / Math.PI; }
    else if (s.camera === "giro") { const a = lado * (lerp(-1.35, 0.05, frena(dt / 1.2)) + dt * 0.05); cp.set(centro + Math.sin(a) * 4.9 * k, 1.75, z + Math.cos(a) * 4.9 * k); }
    else if (s.camera === "holandesa") { cp.set(centro + lado * lerp(1.5, 1.1, e), 0.95, z + lerp(4.7, 3.9, e) * k); mira.y = 1.35; fov = 44; roll = lado * lerp(-0.13, -0.2, e); }
    else cp.set(centro + lado * lerp(1.25, 0.42, e), 1.66, z + lerp(5.9, 4.8, e) * k);
    if (s.action === "caer") mira.y += 0.25; else if (s.action === "volar") mira.y += 0.55; else if (s.action === "saltar") mira.y += 0.35; else if (s.action === "mostrar") mira.y += 0.4; else if (s.action === "desmayo") { const k2 = suave((dt - 0.45) / 0.6); mira.y -= 0.6 * k2; cp.y += 1.7 * k2; mira.z -= 0.5 * k2; }
    return { cp, mira, fov, roll };
  }
  /** acomoda la toma sola: la cabeza queda entre las letras grandes y los subtítulos, y caben los objetos y el acompañante (`socio`: a qué distancia está) */
  private encuadra(s: Shot, cp: THREE.Vector3, mira: THREE.Vector3, fov: number, base: THREE.Vector3, caido: number, socio: number) {
    const techo = s.marca_text ? 1 - (2 * marcaDe(s).bajo) / 1920 : 0.8;
    const fre = new THREE.Vector3().subVectors(mira, cp).normalize(), der = new THREE.Vector3().crossVectors(fre, new THREE.Vector3(0, 1, 0)).normalize(), arr = new THREE.Vector3().crossVectors(der, fre), tan = Math.tan((fov * Math.PI) / 360);
    const enY = (y: number) => { const v = new THREE.Vector3(base.x, base.y + y, base.z).sub(cp); return v.dot(arr) / (Math.max(0.5, v.dot(fre)) * tan); }, alza = s.action === "mostrar" && !this.carrera ? 1.12 : 0;
    if (this.spec.limpio) { // Zacilingua: la cabeza, con todo y salto, cabe en la franja que deja libre la tarjeta
      const [a, b] = s.zona ?? [0.3, 0.96], ya = 1 - 2 * (a + 0.012), yb = 1 - 2 * b, cima = enY((this.craft ? 2.27 : 2.2) + (SALTO[s.action] ?? 0.04)), k = Math.max(0.88, (cima - enY(0.95)) / (ya - yb));
      return { fov: (Math.atan(tan * k) * 360) / Math.PI, sube: Math.min(ya - cima / k, (ya + yb) / 2 - (cima + enY(0)) / (2 * k)), techo };
    }
    const alto = enY(lerp((this.craft ? 2.13 : 2.05) + alza, 0.9, caido)), bajo = enY(lerp(this.craft ? 1.36 : 1.21, 0.1, caido)), hueco = Math.min(techo - 0.03 + 0.26, s.props.length && !alza ? 0.62 : 2);
    const enX = (x: number, z: number, medio: number) => { const v = new THREE.Vector3(base.x + x, base.y + 1.5, base.z + z).sub(cp); return (Math.abs(v.dot(der)) + medio) / (Math.max(0.5, v.dot(fre)) * tan * 0.5625 * 0.98); };
    const k = Math.max(1, (alto - bajo) / hueco, this.carrera ? 0 : enX(0, 0, 0.5), socio && s.camera !== "primer_plano" ? enX(socio, -0.3, 0.38) : 0);
    return { fov: (Math.atan(tan * k) * 360) / Math.PI, sube: Math.max(-0.5, Math.min(0, techo - 0.03 - alto / k)), techo };
  }
  /** movimiento y desenfoque alrededor de cada corte */
  private corte(i: number, f: number, l: Lente) {
    const { shots, limpio } = this.spec, s = shots[i], sig = shots[i + 1], m = { yaw: 0, zoom: 1, tiembla: 0 };
    const va = (tipo: string, k: number, sale: boolean, dir: number) => {
      if (k <= 0) return; const q = k * k;
      if (tipo === "barrido") { m.yaw += (sale ? -1 : 1) * dir * q * 0.8; l.barrido[0] += q * 0.36; }
      else if (tipo === "zoom") { m.zoom *= sale ? 1 - 0.42 * q : 1 + 0.5 * q; l.radial += q * 0.5; }
      else if (tipo === "glitch") l.glitch = Math.max(l.glitch, sale ? k * 0.4 : k);
      else if (tipo === "destello") { if (!sale) { l.luz += q * 2.6; m.zoom *= 1 + 0.08 * q; } }
      else if (tipo === "corte" && !sale && !limpio) { m.zoom *= 1 + 0.09 * q; m.tiembla += q * 0.5; l.aberr += q * 0.006; }
    };
    if (i > 0) va(s.transition ?? "corte", 1 - clamp((f - s.a) / 8), false, i % 2 ? 1 : -1);
    if (sig) va(sig.transition ?? "corte", 1 - clamp((s.b - f) / 5), true, (i + 1) % 2 ? 1 : -1);
    else if (!limpio) va("zoom", 1 - clamp((s.b - f) / 6), true, 1); // el final empuja hacia el inicio: al repetirse parece otro corte
    return m;
  }
  /** en «congelar» el mundo casi se detiene y la voz sigue */
  private congela(s: Shot) { const g = (this.spec.golpes ?? []).find((q) => q > s.a + 8 && q < s.b - 14); return s.effect === "congelar" ? g ?? s.a + (s.b - s.a) * 0.42 : Infinity; }

  actualizar(fr: number, cam: THREE.PerspectiveCamera, scene: THREE.Scene): Cuadro {
    const { spec, heroe, fx } = this, { shots } = spec, i = tomaEn(shots, fr), s = shots[i], efecto: Efecto = s.effect ?? "ninguno", hielo = this.congela(s), f = fr > hielo ? hielo + (fr - hielo) * 0.03 : fr;
    const t = f / FPS, dt = (f - s.a) / FPS, dr = (fr - s.a) / FPS, p = clamp((fr - s.a) / Math.max(1, s.b - s.a)), esc = this.escena(s.scene), clave = this.carrera ? "carrera" : s.scene, l = LENTE0(); l.tiempo = fr / FPS; l.tinta = this.tinta;
    for (const [k, e] of this.escenas) e.g.visible = k === clave; esc.anim?.(t); fx.empezar();
    const g = golpeEn(spec, fr), voz = vozEn(spec, f, s.habla ?? true), m = this.corte(i, fr, l), conCompa = s.buddy !== "ninguno" && !this.carrera, malo = MALOS.has(s.buddy), lado = i % 2 ? -1 : 1;
    const H = heroe.root, pos = new THREE.Vector3(), base = new THREE.Vector3(); let cp: THREE.Vector3, mira: THREE.Vector3, fov: number, roll = 0, tiembla = m.tiembla + g * 0.12; const previa = i > 0 && shots[i - 1].scene === s.scene ? shots[i - 1] : null, k7 = (f - s.a) / 7;
    const antes = previa && k7 < 1 ? { accion: previa.action, expr: previa.expr, d: (f - previa.a) / FPS, k: k7 } : undefined;
    if (this.carrera) {
      const r = recorrido(t), prom = new THREE.Vector3(); for (let k = -5; k <= 5; k++) { const q = recorrido(t + k * 0.13); prom.add(new THREE.Vector3(q.x, q.y, q.z)); } prom.multiplyScalar(1 / 11);
      pos.set(r.x, r.y, r.z); base.set(prom.x, prom.y, r.z); H.position.copy(pos); H.rotation.y = r.giro; const salto = Math.floor(t / T_SALTO), aire = r.aire > 0 && r.aire < 1, v = i % 5; // detrás, lateral, de frente, a ras de suelo, desde arriba
      if (v === 0) { cp = new THREE.Vector3(prom.x * 0.6 + 0.5, prom.y + 3.3, r.z + 5.2 - p * 0.6); mira = new THREE.Vector3(prom.x, prom.y + 1, r.z - 2.6); fov = 58; }
      else if (v === 1) { cp = new THREE.Vector3(prom.x + 3.7, prom.y + 1.9, r.z + 3.1 - p * 1.4); mira = new THREE.Vector3(prom.x, prom.y + 1.1, r.z - 0.2); fov = 54; }
      else if (v === 2) { cp = new THREE.Vector3(prom.x - 1.4, prom.y + 1.9, r.z - 4.9); mira = new THREE.Vector3(prom.x, prom.y + 1.15, r.z + 0.5); fov = 50; }
      else if (v === 3) { cp = new THREE.Vector3(prom.x + 1.2, prom.y + 0.55, r.z - 4.5); mira = new THREE.Vector3(prom.x, prom.y + 1.35, r.z); fov = 56; roll = -0.12; }
      else { cp = new THREE.Vector3(prom.x - 2.1, prom.y + 4.9, r.z + 3.7); mira = new THREE.Vector3(prom.x, prom.y + 0.7, r.z - 1.5); fov = 56; }
      const ang = Math.atan2(cp.x - pos.x, cp.z - pos.z) - r.giro, cara = v === 2 || v === 3 ? clamp(Math.atan2(Math.sin(ang), Math.cos(ang)), -0.8, 0.8) : 0, pir = aire && salto > 0 && azar(salto, 31) > 0.7 ? suave((r.aire - 0.12) / 0.72) : 0;
      heroe.posar({ t, accion: aire ? "brinco" : "correr", d: aire ? r.aire : 9, expr: s.expr, voz, golpe: g, mira: [cara, 0], pirueta: pir }); fx.polvo((t % T_SALTO) + 0.02, new THREE.Vector3(r.x, recorrido(salto * T_SALTO + 0.01).y, r.z), 0.8); fov += Math.sin(clamp(r.aire) * Math.PI) * 2.5;
    } else {
      const vel = (VEL[s.action] ?? 0) * (esc.interior ? 0.4 : 1), z = vel * dt - (vel ? 1.5 : 0), apretado = conCompa && s.props.length > 0 && !CHICOS.has(s.buddy), centro = conCompa ? -lado * (apretado ? 0.3 : 0.52) : 0; pos.set(0, 0, z); base.copy(pos); H.position.copy(pos);
      const c = this.camara(s, lado, p, dr, z, centro, conCompa); ({ cp, mira, fov, roll } = c); if (apretado) fov *= 1.16;
      if (esc.interior) { cp.x = clamp(cp.x, -4.1, 4.1); cp.y = Math.min(cp.y, 4.8); }
      const ang = Math.atan2(cp.x - pos.x, cp.z - pos.z), at = ATIENDE[s.action] ?? 1, cuerpo = vel ? 0 : clamp(ang * 0.42, -0.6, 0.6) + Math.sin(t * 0.8) * 0.05; H.rotation.y = cuerpo;
      heroe.posar({ t, d: dt, accion: s.action, expr: s.expr, voz, golpe: g, antes, mira: [clamp(ang - cuerpo, -0.85, 0.85) * at, -clamp(Math.atan2(cp.y - 1.55, Math.hypot(cp.x - pos.x, cp.z - pos.z)), -0.5, 0.7) * at] });
      if (s.action === "correr") fx.polvo(dt % 0.2417, pos, 0.5); else if (s.action === "saltar") { const u = dt % 0.8; fx.polvo(u > 0.68 ? u - 0.68 : dt > 0.8 ? u + 0.12 : -1, pos, 0.75); } else if (s.action === "caer") { fx.polvo(dt - 0.62, pos, 1.7); tiembla += dt > 0.62 ? Math.exp(-(dt - 0.62) * 7) : 0; } else if (s.action === "desmayo") { fx.polvo(dt - 0.97, new THREE.Vector3(pos.x, 0, pos.z - 0.8), 1.3); tiembla += dt > 0.97 ? Math.exp(-(dt - 0.97) * 9) * 0.6 : 0; }
      else if (s.action === "picar" || s.action === "atacar") { const T = s.action === "picar" ? 0.52 : 0.62, u = ((t % T) / T - 0.62 + 1) % 1; tiembla += Math.exp(-u * 9) * 0.16; }
    }
    this.compas.forEach((c, k) => {
      if (!c) return; c.root.visible = k === s.buddy; if (!c.root.visible) return; const mudo = { abre: 0, letra: "-", fuerza: 0.12 };
      if (this.carrera) { const r = recorrido(t + (i % 5 === 0 || i % 5 === 4 ? 0.72 : -0.78)), a = r.aire > 0 && r.aire < 1; c.root.position.set(r.x, r.y, r.z); c.root.rotation.y = r.giro; c.posar({ t, d: a ? r.aire : 9, accion: a ? "brinco" : "correr", expr: malo ? "enojo" : "risa", voz: mudo, semilla: 3 }); return; }
      const cerca = s.camera === "primer_plano", x = -lado * (cerca ? 0.98 : 1.16), mueve = s.action === "correr" || s.action === "caminar", acecha = malo && !mueve; c.root.position.set(x, 0, pos.z - (cerca ? 0.75 : 0.3) - (acecha ? lerp(1.5, 0.15, suave(dt / 1.6)) : 0)); c.root.rotation.y = -Math.sign(x) * (malo ? 0.62 : 0.5);
      const igual = ["celebrar", "bailar", "reir", "asustado", "saltar"].includes(s.action); c.posar({ t, d: dt, accion: mueve ? s.action : malo ? "acechar" : igual ? s.action : k === "gelatina" ? "saltar" : "escuchar", expr: malo ? "enojo" : ESPEJO[s.expr] ?? "feliz", voz: mudo, semilla: 3, mira: [Math.sign(x) * -0.2, 0] });
    });
    const marco = this.encuadra(s, cp, mira, fov, base, s.action === "desmayo" && !this.carrera ? suave((dr - 0.45) / 0.6) : 0, conCompa ? -lado * 1.16 : 0); fov = marco.fov;
    // énfasis: cada palabra fuerte acerca un poco más la cámara y la sacude
    if (!spec.limpio) { fov *= 1 - Math.min(3, pasosEn(spec, s, fr)) * 0.055 - g * 0.045; l.aberr += g * 0.0035; }
    if (efecto === "explosion") { fx.explosion(dt - 0.05, new THREE.Vector3(pos.x, pos.y + 0.8, pos.z - 1.7), 1.15); tiembla += Math.exp(-dt * 3.2) * 1.5; l.luz += Math.exp(-dt * 16) * 2.2; }
    else if (efecto === "terremoto") { tiembla += 0.62 * clamp(dt * 5); roll += (ruido(t * 7, 9) - 0.5) * 0.05; }
    else if (efecto === "velocidad") l.radial += 0.03;
    if (s.action === "explotar") { fx.explosion(dt - 0.35, heroe.cima(new THREE.Vector3()).add(new THREE.Vector3(0, 0.45, 0)), 0.42); tiembla += dt > 0.35 ? Math.exp(-(dt - 0.35) * 5) * 0.8 : 0; }
    if (fr > hielo) { const h = fr - hielo; l.gris = suave(h / 3); l.luz += 2.4 * (1 - clamp(h / 5)) ** 2; fov *= 1 - 0.13 * frena(h / 26); }
    const vivo = spec.limpio ? 0.35 : 1, rt = l.tiempo; cp.x += (ruido(rt * 0.75, 1) - 0.5) * 0.12 * vivo; cp.y += (ruido(rt * 0.85, 5) - 0.5) * 0.09 * vivo; roll += (ruido(rt * 0.6, 9) - 0.5) * 0.016 * vivo; // pulso de cámara en mano
    if (tiembla > 0.002) { const q = Math.min(1.6, tiembla) * 0.085; cp.x += (ruido(rt * 34, 11) - 0.5) * 2 * q; cp.y += (ruido(rt * 37, 13) - 0.5) * 2 * q; roll += (ruido(rt * 31, 17) - 0.5) * q * 0.5; }
    fov = clamp(fov * m.zoom, 8, 95); cam.position.copy(cp); cam.fov = fov; cam.near = 0.1; cam.far = 400; cam.lookAt(mira); cam.rotateY(m.yaw); cam.rotateZ(roll);
    if (marco.sube) cam.setViewOffset(1080, 1920, 0, marco.sube * 960, 1080, 1920); else cam.clearViewOffset(); cam.updateProjectionMatrix(); cam.updateMatrixWorld();

    // todo lo que va pegado al encuadre se mide a la distancia del héroe: nunca queda cortado
    const der = new THREE.Vector3(), arr = new THREE.Vector3(), fre = new THREE.Vector3(); cam.matrixWorld.extractBasis(der, arr, fre); fre.negate();
    const dist = Math.max(1.6, new THREE.Vector3().subVectors(pos, cp).dot(fre)), prof = Math.max(1.5, dist - 0.45), mh = prof * Math.tan((fov * Math.PI) / 360), v: Vista = { cp, der, arr, fre, prof, mh, mw: (mh * 9) / 16, cy: -marco.sube, pos, giro: cam.quaternion };
    const cabeza = heroe.cima(new THREE.Vector3()), muestra = s.action === "mostrar" && !this.carrera, sale = clamp((s.b - fr) / 4), chico = CHICOS.has(s.buddy) && !this.carrera, libre = conCompa ? (chico ? -lado : lado) : i % 2 ? 1 : -1;
    for (const [k, { o, aura }] of this.objetos) {
      const n = s.props.indexOf(k); o.visible = aura.visible = n >= 0 && !(n > 0 && conCompa && (s.camera === "primer_plano" || (chico && (n > 1 || !!s.marca_text)))); if (!o.visible) continue; const enMano = muestra && n === 0, ent = resorte(dt - 0.1 - n * 0.15, 13, 7) * sale;
      let tam = v.mw * 0.46;
      if (enMano) { o.position.copy(cabeza).add(new THREE.Vector3(0, 0.95 + Math.sin(t * 3) * 0.03, 0.05)); tam = 0.92; fx.chispas(t, o.position, v, 0.62); }
      else { const aqui = conCompa && !chico, x = (aqui || chico ? libre : [libre, -libre, libre][n]) * (aqui || (n && !chico) ? 0.76 : chico ? 0.6 : 0.71), y = Math.min(0.36, marco.techo - 0.15) - (aqui ? n * 0.29 : chico ? n * -0.3 : n > 1 ? 0.36 : 0) + Math.sin(t * 2.6 + n * 2) * 0.012; o.position.copy(cp).addScaledVector(fre, prof).addScaledVector(der, x * v.mw).addScaledVector(arr, (y + v.cy) * mh); }
      const e = Math.max(0.0001, ent * tam * (1 + g * 0.12)); o.scale.setScalar(e); o.quaternion.copy(cam.quaternion); o.rotateY(Math.sin(t * 2 + n) * 0.42 + (1 - clamp(ent)) * 5); o.rotateZ(Math.sin(t * 1.7 + n * 3) * 0.08);
      aura.position.copy(o.position).addScaledVector(fre, 0.3); aura.quaternion.copy(cam.quaternion); aura.rotateZ(t * 0.45 + n); aura.scale.setScalar(e * 2.5); const am = aura.material as THREE.MeshBasicMaterial; am.color.set(s.marca_color || "#ffe9a8"); am.opacity = 0.62 * clamp(ent);
    }
    const globo = s.action === "bailar" ? "nota" : GLOBO[s.expr]; if (globo && !(this.carrera && i % 5 !== 2 && i % 5 !== 3) && s.props.length < 2 && s.action !== "desmayo") fx.globo(globo, dt, cabeza, v, s.props.length && !muestra ? -libre : libre, 0.42, s.props.length > 0 && !muestra);
    if (efecto === "confeti") fx.confeti(dt, v); else if (efecto === "corazones") fx.corazones(dt, v); else if (efecto === "dinero") fx.dinero(dt, v); else if (efecto === "lluvia") fx.lluvia(dt, v); else if (efecto === "terremoto") fx.cascotes(dt, v);
    fx.terminar();

    const z = esc.luz, d = z.dir ?? [7, 11, 8], toy = this.craft ? 1 : 0.88, foco = efecto === "foco" ? suave(dr / 0.25) : 0, nublado = efecto === "lluvia" ? 0.45 : 1, tenue = lerp(nublado, 0.1, foco);
    this.sol.color.set(z.sol); this.sol.intensity = z.solI * toy * tenue; this.sol.position.set(pos.x + d[0] * 1.6, pos.y + d[1] * 1.6, pos.z + d[2] * 1.6); this.sol.target.position.set(pos.x, pos.y, pos.z - 2.5);
    this.contra.color.set(z.contra ?? "#cfe4ff"); this.contra.intensity = (this.craft ? 1.5 : 1.15) * lerp(1, 0.5, foco); this.contra.position.set(pos.x - d[0] * 0.9, pos.y + 6.5, pos.z - 7); this.contra.target.position.copy(pos);
    this.frente.intensity = (this.craft ? 0.5 : 0.3) * lerp(nublado, 0.7, foco); this.frente.position.copy(cp); this.frente.target.position.set(pos.x, pos.y + 1.2, pos.z);
    this.hemi.color.set(z.hemi[0]); this.hemi.groundColor.set(z.hemi[1]); this.hemi.intensity = z.hemi[2] * (this.craft ? 1 : 0.82) * lerp(nublado, 0.09, foco); scene.environmentIntensity = 0.34 * lerp(1, 0.12, foco);
    this.reflector.intensity = foco * (this.craft ? 58 : 74); this.reflector.position.set(pos.x + 0.6, pos.y + 6, pos.z + 3.6); this.reflector.target.position.set(pos.x, pos.y, pos.z); this.cono.visible = foco > 0.01; this.cono.position.set(pos.x, pos.y + 6, pos.z); (this.cono.material as THREE.MeshBasicMaterial).opacity = 0.05 * foco;
    const domo = this.domo.material as THREE.MeshBasicMaterial; domo.map = esc.fondo; domo.color.setScalar(lerp(nublado < 1 ? 0.62 : 1, 0.16, foco)); this.domo.position.copy(cp); this.estrellas.position.copy(cp); this.estrellas.visible = !!z.estrellas;
    this.astro.visible = !!z.astro && foco < 0.5; (this.astro.material as THREE.MeshBasicMaterial).color.set(z.astro === "luna" ? "#eef3ff" : "#fff3b8").multiplyScalar(1.5); this.astro.position.set(cp.x - 26, cp.y + 46, cp.z - 95); this.astro.lookAt(cp);
    this.halo.visible = this.astro.visible; this.halo.position.copy(this.astro.position); this.halo.scale.setScalar(z.astro === "luna" ? 46 : 78); (this.halo.material as THREE.SpriteMaterial).color.set(z.astro === "luna" ? "#8fa8ff" : "#ffd98a"); (this.halo.material as THREE.SpriteMaterial).opacity = 0.75;
    this.niebla.color.set(z.abajo).multiplyScalar(lerp(nublado < 1 ? 0.62 : 1, 0.16, foco)); this.niebla.near = z.niebla[0]; this.niebla.far = z.niebla[1]; scene.fog = this.niebla;
    if (this.lamina) { // los personajes de tinta toman la luz del lugar, pero siempre pareja: no llevan sombra propia
      const tinte = new THREE.Color(0, 0, 0), suma = (c: THREE.Color, k: number) => { tinte.r += c.r * k; tinte.g += c.g * k; tinte.b += c.b * k; }; suma(this.hemi.color, this.hemi.intensity * 0.33); suma(this.sol.color, this.sol.intensity * 0.25); suma(this.frente.color, this.frente.intensity * 0.33); suma(this.reflector.color, this.reflector.intensity * 0.0115);
      const m = Math.max(tinte.r, tinte.g, tinte.b); tinte.multiplyScalar(clamp(m, 0.5, 1) / m); this.lamina.empezar(cam, this.alto, new THREE.Vector3(...d).normalize());
      [heroe, ...[...this.compas.values()].filter((c): c is Actor => !!c && c.root.visible)].sort((a, b) => b.root.position.distanceTo(cp) - a.root.position.distanceTo(cp)).forEach((a) => a.dibujar?.(this.lamina!)); this.lamina.terminar(tinte);
    }
    l.foco = this.lamina?.malla.visible ? this.lamina.fondo : Math.max(1, cp.distanceTo(cabeza)); l.blando = (this.carrera ? 0.15 : BLANDO[s.camera] ?? 0.5) * (spec.limpio ? 0.75 : 1) * (this.tinta ? 0.3 : 1); l.vineta = 0.3 + foco * 0.4 + g * 0.08;
    return { i, s, lente: l };
  }
}

const estrellita = () => { const s = new THREE.Shape(); for (let i = 0; i < 8; i++) { const r = i % 2 ? 0.17 : 0.62, a = (i * Math.PI) / 4; s[i ? "lineTo" : "moveTo"](Math.sin(a) * r, Math.cos(a) * r); } return new THREE.ShapeGeometry(s); };
const brillo = () => { const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d")!, d = g.createRadialGradient(64, 64, 0, 64, 64, 64); d.addColorStop(0, "rgba(255,255,255,.9)"); d.addColorStop(0.25, "rgba(255,255,255,.32)"); d.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = d; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); };
