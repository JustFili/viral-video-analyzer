// Un solo lienzo 3D: las escenas del guion viven juntas y cada toma enciende la suya (cortes duros sobre la palabra).
import React, { useEffect, useMemo } from "react";
import * as THREE from "three";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { useFrame, useThree } from "@react-three/fiber";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { BlendFunction, BloomEffect, EffectComposer, EffectPass, RenderPass, ToneMappingEffect, ToneMappingMode, VignetteEffect } from "postprocessing";
import { FPS, Shot, Spec, azar, clamp, esCarrera, esCraft, lerp, suave } from "./tipos";
import { Actor, crearCompa, crearHeroe, crearObjeto, pop } from "./kit";
import { Escena, Luz, crearCarrera, crearEscena, recorrido } from "./escenas";

const cielo = (l: Luz) => {
  const c = document.createElement("canvas"); c.width = 4; c.height = 512; const g = c.getContext("2d")!, d = g.createLinearGradient(0, 0, 0, 512);
  d.addColorStop(0, l.arriba); d.addColorStop(0.3, l.arriba); d.addColorStop(0.5, l.abajo); d.addColorStop(1, l.abajo); g.fillStyle = d; g.fillRect(0, 0, 4, 512);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
};
const VEL: Record<string, number> = { caminar: 1.5, correr: 3.6 };

class Mundo {
  root = new THREE.Group(); private craft: boolean; private carrera: boolean; private escenas = new Map<string, Escena & { fondo: THREE.Texture }>();
  private heroe: Actor; private compas = new Map<string, Actor>(); private objetos = new Map<string, THREE.Group>();
  private sol = new THREE.DirectionalLight(); private hemi = new THREE.HemisphereLight(); private domo: THREE.Mesh; private astro: THREE.Mesh; private estrellas = new THREE.Group();
  constructor(private spec: Spec) {
    const craft = (this.craft = esCraft(spec.style)); this.carrera = esCarrera(spec.style);
    const alta = (k: string, e: Escena) => { this.escenas.set(k, { ...e, fondo: cielo(e.luz) }); this.root.add(e.g); };
    if (this.carrera) alta("carrera", crearCarrera(craft, spec.shots, spec.totalFrames)); else for (const n of new Set(spec.shots.map((s) => s.scene))) alta(n, crearEscena(craft, n));
    this.heroe = crearHeroe(craft, spec.hero, spec.elenco); this.root.add(this.heroe.root);
    for (const n of new Set(spec.shots.map((s) => s.buddy))) { const c = crearCompa(craft, n); if (c) { this.compas.set(n, c); this.root.add(c.root); } }
    for (const n of new Set(spec.shots.flatMap((s) => s.props))) { const o = crearObjeto(craft, n); this.objetos.set(n, o); this.root.add(o); }
    const s = this.sol; s.castShadow = true; s.shadow.mapSize.set(2048, 2048); s.shadow.bias = -0.0006; s.shadow.normalBias = 0.03; s.shadow.radius = craft ? 2 : 4;
    Object.assign(s.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 70 }); this.root.add(s, s.target, this.hemi);
    this.domo = new THREE.Mesh(new THREE.SphereGeometry(160, 32, 24), new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, depthWrite: false })); this.domo.renderOrder = -10;
    this.astro = new THREE.Mesh(craft ? new THREE.PlaneGeometry(11, 11) : new THREE.CircleGeometry(6, 40), new THREE.MeshBasicMaterial({ fog: false }));
    const e = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.7, 0.7), new THREE.MeshBasicMaterial({ color: "#ffffff", fog: false }), 900), q = new THREE.Object3D();
    for (let i = 0; i < 900; i++) { const a = azar(i, 1) * 6.28, h = 0.08 + azar(i, 2) * 1.2; q.position.set(Math.cos(a) * Math.cos(h) * 140, Math.sin(h) * 140, Math.sin(a) * Math.cos(h) * 140); q.lookAt(0, 0, 0); q.scale.setScalar(0.6 + azar(i, 3) * 1.4); q.updateMatrix(); e.setMatrixAt(i, q.matrix); }
    e.frustumCulled = false; this.estrellas.add(e); this.root.add(this.domo, this.astro, this.estrellas);
  }
  actualizar(f: number, cam: THREE.PerspectiveCamera, scene: THREE.Scene) {
    const { shots } = this.spec; let i = shots.findIndex((s) => f < s.b); if (i < 0) i = shots.length - 1;
    const s = shots[i], t = f / FPS, dt = (f - s.a) / FPS, p = clamp((f - s.a) / Math.max(1, s.b - s.a)), clave = this.carrera ? "carrera" : s.scene, esc = this.escenas.get(clave)!;
    for (const [k, e] of this.escenas) e.g.visible = k === clave; esc.anim?.(t);
    const H = this.heroe.root, pos = new THREE.Vector3(), cp = new THREE.Vector3(), mira = new THREE.Vector3(); let fov = 42;
    if (this.carrera) {
      const r = recorrido(t), prom = new THREE.Vector3(); for (let k = -5; k <= 5; k++) { const q = recorrido(t + k * 0.13); prom.add(new THREE.Vector3(q.x, q.y, q.z)); } prom.multiplyScalar(1 / 11);
      pos.set(r.x, r.y, r.z); H.position.copy(pos); H.rotation.y = r.giro; this.heroe.posar({ t, fase: p, accion: "correr", expr: s.expr, habla: true });
      const v = i % 3; // detrás, lateral, de frente
      if (v === 0) { cp.set(prom.x * 0.6 + 0.5, prom.y + 3.5, r.z + 5.6 - p * 0.5); mira.set(prom.x, prom.y + 1, r.z - 2.6); fov = 56; }
      else if (v === 1) { cp.set(prom.x + 3.8, prom.y + 2.2, r.z + 3.6); mira.set(prom.x, prom.y + 1.1, r.z - 0.2); fov = 54; }
      else { cp.set(prom.x - 1.5, prom.y + 2, r.z - 5.4); mira.set(prom.x, prom.y + 1.15, r.z + 0.5); fov = 50; }
    } else {
      const vel = (VEL[s.action] ?? 0) * (esc.interior ? 0.45 : 1), z = vel * dt - (vel ? 1.5 : 0); pos.set(0, 0, z); H.position.copy(pos); H.rotation.y = Math.sin(t * 0.8) * 0.12;
      this.heroe.posar({ t, fase: clamp(dt / 0.7), accion: s.action, expr: s.expr, habla: s.habla ?? true });
      const lado = i % 2 ? -1 : 1, centro = s.buddy !== "ninguno" ? 0.35 : 0; mira.set(centro, 1.3, z);
      if (s.camera === "orbita") { const a = lado * lerp(-0.75, 0.35, suave(p)); cp.set(centro + Math.sin(a) * 6, 2.1, z + Math.cos(a) * 6); }
      else if (s.camera === "baja") { cp.set(centro + lado * 1.1, 0.35, z + lerp(5.4, 4.7, p)); mira.y = 1.55; fov = 48; }
      else if (s.camera === "cenital") { cp.set(centro + lado * 1.4, lerp(6.2, 4.8, suave(p)), z + 4.8); mira.y = 1.75; }
      else if (s.camera === "primer_plano") { cp.set(lado * lerp(0.7, 0.3, p), 1.85, z + lerp(3.5, 2.9, suave(p))); mira.set(0, 1.62, z); }
      else if (s.camera === "lejos") { cp.set(centro + lado * 2.2, 3.4, z + lerp(9.5, 8, suave(p))); mira.y = 1.7; }
      else cp.set(centro + lado * lerp(1.3, 0.5, suave(p)), 1.75, z + lerp(6.4, 5.3, suave(p)));
      if (s.action === "caer") mira.y += 0.7 + (1 - suave(dt / 0.7)); else if (s.action === "volar" || s.action === "saltar") mira.y += 0.45;
      if (esc.interior) { cp.x = clamp(cp.x, -4.2, 4.2); cp.y = Math.min(cp.y, 4.9); }
    }
    for (const [k, c] of this.compas) {
      c.root.visible = k === s.buddy; if (!c.root.visible) continue;
      const malo = ["zombi", "esqueleto", "villano", "dragon"].includes(k);
      if (this.carrera) { const r = recorrido(t + (i % 3 === 0 ? 0.7 : -0.75)); c.root.position.set(r.x, r.y, r.z); c.root.rotation.y = r.giro; c.posar({ t, fase: p, accion: "correr", expr: malo ? "enojo" : "risa", habla: false, semilla: 3 }); }
      else { const x = i % 2 ? -1.05 : 1.05; c.root.position.set(x * (s.camera === "primer_plano" ? 0.85 : 1), 0, pos.z - 0.9); c.root.rotation.y = -Math.sign(x) * 0.45; const mueve = s.action === "correr" || s.action === "caminar"; c.posar({ t, fase: 1, accion: mueve ? s.action : malo ? "asustado" : k === "gelatina" ? "saltar" : "hablar", expr: malo ? "enojo" : "feliz", habla: !malo && !mueve, semilla: 3 }); }
    }
    // acercamiento breve a mitad de las tomas largas: evita que la imagen se sienta quieta
    const dur = (s.b - s.a) / FPS; if (dur > 2.6 && !this.spec.limpio) { const m = (dt - dur * 0.5) / 0.22; fov -= suave(m) * (1 - suave((dt - dur * 0.5 - 0.9) / 0.5)) * 5; }
    // golpe de cámara en cada corte
    const g = f - s.a; if (i > 0 && g < 7 && !this.spec.limpio) { const k = (1 - g / 7) * 0.09; cp.x += (azar(f, 1) - 0.5) * k * 2; cp.y += (azar(f, 2) - 0.5) * k * 2; fov += (1 - g / 7) * 4; }
    cam.position.copy(cp); cam.fov = fov; cam.near = 0.1; cam.far = 400; cam.lookAt(mira); if (s.dy) cam.setViewOffset(1080, 1920, 0, s.dy * 1920, 1080, 1920); else cam.clearViewOffset(); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    // objetos anclados al encuadre (a la profundidad del héroe): nunca quedan cortados ni tapan la cara
    const usados = new Set(s.props), libre = i % 2 ? 1 : -1, frente = new THREE.Vector3(), der = new THREE.Vector3(), arr = new THREE.Vector3(); cam.matrixWorld.extractBasis(der, arr, frente); frente.negate();
    const prof = Math.max(2, new THREE.Vector3().subVectors(pos, cp).dot(frente) - 0.35), mh = prof * Math.tan((fov * Math.PI) / 360), mw = (mh * 9) / 16;
    for (const [k, o] of this.objetos) {
      o.visible = usados.has(k); if (!o.visible) continue;
      const n = s.props.indexOf(k), entra = pop((dt - 0.12 - n * 0.16) / 0.35), acompanado = !this.carrera && s.buddy !== "ninguno", nx = [libre, acompanado ? libre : -libre, libre][n] * 0.68, ny = (acompanado ? [0.37, 0.04, -0.28] : [0.37, 0.37, -0.02])[n] + Math.sin(t * 3 + n * 2) * 0.015;
      o.position.copy(cp).addScaledVector(frente, prof).addScaledVector(der, nx * mw).addScaledVector(arr, ny * mh);
      o.scale.setScalar(Math.max(0.001, entra * mw * 0.5)); o.quaternion.copy(cam.quaternion); o.rotateY(Math.sin(t * 2 + n) * 0.45);
    }
    const l = esc.luz, d = l.dir ?? [7, 11, 8]; this.sol.color.set(l.sol); this.sol.intensity = l.solI * (this.craft ? 1 : 0.85); this.sol.position.set(pos.x + d[0] * 1.6, pos.y + d[1] * 1.6, pos.z + d[2] * 1.6); this.sol.target.position.set(pos.x, pos.y, pos.z - 3);
    this.hemi.color.set(l.hemi[0]); this.hemi.groundColor.set(l.hemi[1]); this.hemi.intensity = l.hemi[2] * (this.craft ? 1 : 0.8);
    (this.domo.material as THREE.MeshBasicMaterial).map = esc.fondo; this.domo.position.copy(cp); this.estrellas.position.copy(cp); this.estrellas.visible = !!l.estrellas;
    this.astro.visible = !!l.astro; (this.astro.material as THREE.MeshBasicMaterial).color.set(l.astro === "luna" ? "#eef3ff" : "#fff3b8").multiplyScalar(1.25); this.astro.position.set(cp.x - 26, cp.y + 46, cp.z - 95); this.astro.lookAt(cp);
    scene.fog = new THREE.Fog(l.abajo, l.niebla[0], l.niebla[1]);
  }
}

const Interior: React.FC<{ spec: Spec }> = ({ spec }) => {
  const f = useCurrentFrame(), { camera, scene, gl, size } = useThree(), mundo = useMemo(() => new Mundo(spec), [spec]);
  const comp = useMemo(() => {
    if (!esCraft(spec.style)) { const pm = new THREE.PMREMGenerator(gl); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.32; }
    const c = new EffectComposer(gl, { multisampling: 4, frameBufferType: THREE.HalfFloatType }); c.addPass(new RenderPass(scene, camera));
    c.addPass(new EffectPass(camera, new BloomEffect({ blendFunction: BlendFunction.ADD, intensity: 0.5, luminanceThreshold: 1.05, luminanceSmoothing: 0.2, mipmapBlur: true, levels: 6 }), new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL }), new VignetteEffect({ darkness: 0.36, offset: 0.32 }))); return c;
  }, [gl, scene, camera, spec.style]);
  useEffect(() => { comp.setSize(size.width, size.height); }, [comp, size.width, size.height]);
  useFrame(() => { comp.render(); }, 1);
  mundo.actualizar(f, camera as THREE.PerspectiveCamera, scene);
  return <primitive object={mundo.root} dispose={null} />;
};

const Rapidez: React.FC<{ f: number }> = ({ f }) => ( // líneas de velocidad en las orillas (parkour y obby)
  <svg viewBox="0 0 1080 1920" style={{ position: "absolute", inset: 0 }}>
    {Array.from({ length: 16 }, (_, i) => { const k = Math.floor(f / 3), a = azar(i, k) * 6.283, x = Math.cos(a), y = Math.sin(a) * 1.6, r = 640 + azar(i, k + 7) * 130; return <line key={i} x1={540 + x * r} y1={960 + y * r} x2={540 + x * (r + 260)} y2={960 + y * (r + 260)} stroke="#fff" strokeWidth={3 + azar(i, k + 3) * 5} opacity={0.34} strokeLinecap="round" />; })}
  </svg>
);

const Marca: React.FC<{ s: Shot; f: number; craft: boolean }> = ({ s, f, craft }) => {
  const g = f - s.a - 4; if (!s.marca_text || g < 0) return null;
  const e = pop(g / 8), sale = clamp((s.b - f) / 4), tam = Math.min(craft ? 124 : 132, 1240 / Math.max(6, s.marca_text.length));
  const letra: React.CSSProperties = { fontFamily: "'Arial Black', Arial, sans-serif", fontWeight: 900, WebkitTextStrokeColor: "#17121c", paintOrder: "stroke fill", textAlign: "center", lineHeight: 1.05 };
  return (
    <AbsoluteFill style={{ top: 215, height: 300, left: 60, width: 960, alignItems: "center", opacity: sale, transform: `scale(${e}) rotate(${craft ? 0 : -2}deg)` }}>
      <div style={{ ...letra, fontSize: tam, color: s.marca_color, WebkitTextStrokeWidth: tam * 0.2, textShadow: `0 ${tam * 0.09}px 0 #17121c` }}>{s.marca_text}</div>
      {s.marca_sub && <div style={{ ...letra, fontSize: 50, marginTop: 16, color: "#ffffff", WebkitTextStrokeWidth: 12 }}>{s.marca_sub}</div>}
    </AbsoluteFill>
  );
};

export const MundoShort: React.FC<Spec & { children?: React.ReactNode }> = ({ children, ...props }) => {
  const f = useCurrentFrame(), clave = JSON.stringify(props), spec = useMemo<Spec>(() => JSON.parse(clave), [clave]), s = spec.shots.find((q) => f < q.b) ?? spec.shots[spec.shots.length - 1];
  return (
    <AbsoluteFill style={{ background: "#101218" }}>
      <ThreeCanvas width={1080} height={1920} shadows={{ type: THREE.PCFSoftShadowMap }} gl={{ antialias: false, stencil: false, powerPreference: "high-performance" }} camera={{ fov: 42, near: 0.1, far: 400 }}><Interior spec={spec} /></ThreeCanvas>
      {esCarrera(spec.style) && <Rapidez f={f} />}
      <Marca s={s} f={f} craft={esCraft(spec.style)} />
      {f === s.a && f > 0 && !spec.limpio && <AbsoluteFill style={{ background: "#fff", opacity: 0.35 }} />}
      {children}
    </AbsoluteFill>
  );
};
