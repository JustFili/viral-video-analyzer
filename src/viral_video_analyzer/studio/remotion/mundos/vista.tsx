// El mismo motor del video, en vivo dentro del Studio: vista previa del guion, miniaturas de las tomas y escenario.
import React from "react";
import { createRoot, Root } from "react-dom/client";
import { flushSync } from "react-dom";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { Capas, Sub, cargarLetras } from "./Capas";
import { CapasMaya, SpecMaya } from "./Maya";
import { crearLente } from "./lente";
import { Mundo } from "./motor";
import { SPRITES } from "./sprites";
import { FPS, Spec, esCraft, esTinta } from "./tipos";
import { estampa } from "./estampas";

type Guion = { props: Spec & Partial<SpecMaya>; subs?: Sub[]; logo?: string };

export class Vista {
  f = 0; total = 1; tocando = false; repetir = true;
  /** tramo que se repite en vez del video completo */
  rango: [number, number] | null = null;
  audio: HTMLAudioElement | null = null;
  /** cuadros por segundo como máximo; se baja mientras la GPU dibuja el video final */
  tope = 60;
  alCuadro: (f: number, v: Vista) => void = () => {};
  alTerminar: () => void = () => {};
  private lienzo = document.createElement("canvas"); private capa = document.createElement("div"); private raiz: Root;
  private r: THREE.WebGLRenderer; private escena = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(42, 9 / 16, 0.1, 400);
  private lente: ReturnType<typeof crearLente>; private cuarto: THREE.Texture; private mundo: Mundo | null = null; private guion: Guion | null = null;
  private sucio = true; private antes = 0; private dibujado = 0; private vivo = true; private mira: ResizeObserver; private w = 0; private alto = 960;

  constructor(private caja: HTMLElement) {
    this.lienzo.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";
    this.capa.style.cssText = "position:absolute;left:0;top:0;width:1080px;height:1920px;transform-origin:0 0;overflow:hidden;pointer-events:none";
    caja.append(this.lienzo, this.capa); this.raiz = createRoot(this.capa);
    this.r = new THREE.WebGLRenderer({ canvas: this.lienzo, antialias: false, stencil: false, powerPreference: "high-performance" });
    this.r.setPixelRatio(1); this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFShadowMap;
    this.cuarto = new THREE.PMREMGenerator(this.r).fromScene(new RoomEnvironment(), 0.04).texture;
    this.lente = crearLente(this.r, this.escena, this.cam);
    this.mira = new ResizeObserver(() => this.medir()); this.mira.observe(caja); this.medir();
    cargarLetras().then(() => { this.sucio = true; });
    requestAnimationFrame(this.paso);
  }

  private medir() {
    const w = this.caja.clientWidth; if (!w) return; this.w = w;
    const k = Math.min(devicePixelRatio || 1, 1.5), px = Math.round(w * k), py = Math.round((px * 16) / 9);
    this.r.setSize(px, py, false); this.lente.tam(px, py); this.alto = py; if (this.mundo) this.mundo.alto = py; this.capa.style.transform = `scale(${w / 1080})`; this.sucio = true;
  }

  /** Cambia el guion sin parpadeo: el mundo anterior se suelta cuando el nuevo ya se dibujó. */
  cargar(guion: Guion, { ir = this.f, rango = null as [number, number] | null } = {}) {
    const viejo = this.mundo, nuevo = new Mundo(guion.props); nuevo.alto = this.alto;
    this.guion = guion; this.total = guion.props.totalFrames; this.rango = rango; this.mundo = nuevo;
    this.escena.environment = esCraft(guion.props.style) ? null : this.cuarto;
    if (viejo) this.escena.remove(viejo.root); this.escena.add(nuevo.root);
    this.f = Math.max(0, Math.min(ir, this.total - 1)); if (rango && (this.f < rango[0] || this.f >= rango[1])) this.f = rango[0];
    this.dibujar(); if (viejo) soltar(viejo.root);
  }

  ir(f: number) { this.f = Math.max(0, Math.min(f, this.total - 0.01)); if (this.audio) this.audio.currentTime = this.f / FPS; this.sucio = true; this.alCuadro(this.f, this); }
  /** el dibujo de un objeto, para los botones del editor */
  static icono(n: string, estilo?: Spec["style"]): string {
    const s = SPRITES[n]; if (!s) return ""; if (estilo && esTinta(estilo)) return estampa(n).toDataURL(); const c = document.createElement("canvas"), g = c.getContext("2d")!; c.width = s.r[0].length; c.height = s.r.length;
    s.r.forEach((fila, y) => [...fila].forEach((q, x) => { if (q !== ".") { g.fillStyle = s.p[q]; g.fillRect(x, y, 1, 1); } })); return c.toDataURL();
  }
  private orden = 0; // si llega otra orden mientras el sonido carga, manda la última
  async tocar(conSonido = true) {
    const n = ++this.orden;
    if (!this.rango && this.f >= this.total - 2) this.ir(0);
    if (this.audio && conSonido) { this.audio.currentTime = this.f / FPS; try { await this.audio.play(); } catch { /* sin permiso de sonido: sigue en silencio */ } if (n !== this.orden) return; }
    this.antes = performance.now(); this.tocando = true;
  }
  pausar() { this.orden++; this.tocando = false; this.audio?.pause(); }
  ponerAudio(url: string | null) { this.audio?.pause(); this.audio = url ? Object.assign(new Audio(url), { preload: "auto" }) : null; if (this.audio) this.audio.currentTime = this.f / FPS; }

  /** Una imagen 3D por cada cuadro pedido, para el guion ilustrado. */
  miniaturas(cuadros: number[], ancho = 150): string[] {
    if (!this.mundo || !cuadros.length) return [];
    const alto = Math.round((ancho * 16) / 9), c = document.createElement("canvas"), x = c.getContext("2d")!; c.width = ancho; c.height = alto;
    this.r.setSize(ancho * 2, alto * 2, false); this.lente.tam(ancho * 2, alto * 2); this.mundo.alto = alto * 2;
    const out = cuadros.map((f) => { const e = this.mundo!.actualizar(f, this.cam, this.escena); this.lente.dibujar({ ...e.lente, barrido: [0, 0], radial: 0, glitch: 0 }); x.drawImage(this.lienzo, 0, 0, ancho, alto); return c.toDataURL("image/jpeg", 0.82); });
    this.medir(); this.dibujar(); return out;
  }

  private paso = (t: number) => {
    if (!this.vivo) return; requestAnimationFrame(this.paso);
    if (t - this.dibujado < 1000 / this.tope - 2) return;
    if (this.tocando) {
      const dt = Math.min(0.1, (t - this.antes) / 1000); this.antes = t;
      const a = this.audio, seguido = this.f + Math.max(0, dt) * FPS;
      if (a && !a.paused && !a.ended) { const real = a.currentTime * FPS; this.f = Math.abs(real - seguido) > 3 ? real : seguido + (real - seguido) * 0.12; } else if (!a || a.ended || a.paused) this.f = seguido;
      const [ini, fin] = this.rango ?? [0, this.total];
      if (this.f >= fin - 0.5) { if (this.repetir || this.rango) { this.f = ini; if (a) { const sonaba = !a.paused || a.ended; a.currentTime = ini / FPS; if (sonaba) a.play().catch(() => {}); } } else { this.f = this.total - 1; this.pausar(); this.alTerminar(); } }
      this.sucio = true; this.alCuadro(this.f, this);
    }
    if (this.sucio && this.w && !document.hidden) { this.dibujado = t; this.dibujar(); }
  };

  private dibujar() {
    if (!this.mundo || !this.guion) return; this.sucio = false;
    const { props, subs, logo } = this.guion, f = this.f, e = this.mundo.actualizar(f, this.cam, this.escena); this.lente.dibujar(e.lente);
    flushSync(() => this.raiz.render(<><Capas spec={props} f={f} subs={subs} />{props.pasos && <div style={{ position: "absolute", inset: 0 }}><CapasMaya pasos={props.pasos} subs={props.subs ?? []} logo={logo ?? ""} f={f} /></div>}</>));
  }

  cerrar() { this.vivo = false; this.pausar(); this.mira.disconnect(); this.raiz.unmount(); if (this.mundo) soltar(this.mundo.root); this.lente.soltar(); this.r.dispose(); this.lienzo.remove(); this.capa.remove(); }
}

const soltar = (raiz: THREE.Object3D) => raiz.traverse((o) => {
  const m = o as THREE.Mesh; m.geometry?.dispose();
  for (const q of m.material ? [m.material].flat() : []) { const t = (q as THREE.MeshBasicMaterial).map; if (t?.userData.propia) t.dispose(); q.dispose(); }
});

(window as unknown as { Vista: typeof Vista }).Vista = Vista;
