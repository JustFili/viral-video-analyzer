// Formatos de Zacilingua: tarjetas, retos y chat sobre el mundo 3D. Los tiempos llegan ya calculados por maya_builder.py.
import React from "react";
import { AbsoluteFill, Img, staticFile, useCurrentFrame } from "remotion";
import { FPS, Spec, clamp } from "./tipos";
import { pop } from "./kit";
import { MundoShort } from "./Mundo";

type Base = { a: number; b: number };
type Voz = { a: number; b: number };
export type Paso =
  | (Base & { tipo: "titulo"; texto: string; sub: string })
  | (Base & { tipo: "reto"; n: number; total: number; maya: string; voz: Voz; opciones: { es: string; emoji: string }[]; ok: number; cuenta: Voz; revela: number })
  | (Base & { tipo: "palabra"; n: number; maya: string; es: string; emoji: string; voz: Voz; revela: number })
  | (Base & { tipo: "repite"; n: number; total: number; maya: string; es: string; emoji: string; voz: Voz; lento: Voz; turno: Voz })
  | (Base & { tipo: "chat"; nombre: string; inicial: string; msgs: { yo: boolean; maya: string; es: string; a: number; voz: Voz }[] })
  | (Base & { tipo: "cierre"; texto: string });
export type SpecMaya = Spec & { pasos: Paso[]; subs: { a: number; b: number; t: string }[]; logo: string };

const T = { tinta: "#2e2622", crema: "#fffaf0", teal: "#126e82", menta: "#7fe3d0", sol: "#ffd23f", rojo: "#e0493a", verde: "#2f9e44" };
const LETRA = "'Arial Black', 'Segoe UI Black', Arial, sans-serif", TEXTO = "'Segoe UI', Arial, sans-serif";
const trazo = (tam: number, color = "#fff"): React.CSSProperties => ({ fontFamily: LETRA, fontWeight: 900, fontSize: tam, color, WebkitTextStroke: `${tam * 0.19}px ${T.tinta}`, paintOrder: "stroke fill", lineHeight: 1.06, textAlign: "center" });
const cabe = (t: string, max: number, ancho: number, k = 0.7) => Math.min(max, ancho / (Math.max(3, t.length) * k));
const tarjeta: React.CSSProperties = { background: T.crema, border: `9px solid ${T.tinta}`, borderRadius: 52, boxShadow: `0 16px 0 ${T.tinta}`, color: T.tinta, boxSizing: "border-box" };
const entra = (f: number, a: number, d = 9) => pop((f - a) / d);
const Etiqueta: React.FC<{ children: React.ReactNode; color?: string }> = ({ children, color = T.teal }) => <span style={{ background: color, color: T.crema, borderRadius: 99, padding: "8px 28px 11px", font: `900 32px ${LETRA}`, letterSpacing: 1 }}>{children}</span>;
const Emoji: React.FC<{ e: string; tam: number; style?: React.CSSProperties }> = ({ e, tam, style }) => <span style={{ fontFamily: "'Segoe UI Emoji', 'Noto Color Emoji'", fontSize: tam, lineHeight: 1.15, ...style }}>{e}</span>;
const Onda: React.FC<{ f: number; on: boolean; color?: string; n?: number; alto?: number }> = ({ f, on, color = T.teal, n = 7, alto = 46 }) => (
  <span style={{ display: "inline-flex", gap: 7, alignItems: "center", height: alto }}>{Array.from({ length: n }, (_, i) => <i key={i} style={{ width: 9, borderRadius: 9, background: color, height: on ? alto * (0.3 + 0.7 * Math.abs(Math.sin(f * 0.42 + i * 1.3))) : 10 }} />)}</span>
);
const suena = (f: number, v: Voz) => f >= v.a && f < v.b;

const Confeti: React.FC<{ f: number; y: number }> = ({ f, y }) => f < 0 || f > 34 ? null : (
  <>{Array.from({ length: 30 }, (_, i) => { const a = i * 2.4, v = 9 + (i % 7) * 4; return <i key={i} style={{ position: "absolute", left: 540 + Math.cos(a) * v * f, top: y + Math.sin(a) * v * f * 0.7 + f * f * 0.6, width: 22, height: 34, borderRadius: 5, background: [T.sol, T.menta, "#ff5e57", "#ff8ad4", "#4aa3ff"][i % 5], transform: `rotate(${f * 14 + i * 40}deg)`, opacity: clamp((34 - f) / 10) }} />; })}</>
);

const Titulo: React.FC<{ p: Extract<Paso, { tipo: "titulo" }>; f: number }> = ({ p, f }) => (
  <div style={{ position: "absolute", top: 210, left: 50, right: 50, transform: `scale(${0.6 + 0.4 * entra(f, p.a, 7)}) rotate(-2deg)`, textAlign: "center" }}>
    <div style={trazo(p.texto.length > 13 ? 122 : 146, T.sol)}>{p.texto}</div>
    {p.sub && <div style={{ ...trazo(56), marginTop: 22 }}>{p.sub}</div>}
  </div>
);

const Reto: React.FC<{ p: Extract<Paso, { tipo: "reto" }>; f: number }> = ({ p, f }) => {
  const listo = f >= p.revela, q = clamp((f - p.cuenta.a) / (p.cuenta.b - p.cuenta.a)), seg = Math.ceil((p.cuenta.b - f) / FPS), R = 74, C = 2 * Math.PI * R;
  return (
    <>
      <div style={{ ...tarjeta, position: "absolute", top: 190, left: 60, right: 60, padding: "34px 30px 36px", textAlign: "center", transform: `scale(${entra(f, p.a)})` }}>
        <Etiqueta>{`PALABRA ${p.n} DE ${p.total}`}</Etiqueta>
        <div style={{ font: `900 ${cabe(p.maya, 170, 860)}px ${LETRA}`, color: T.teal, lineHeight: 1.1, margin: "14px 0 6px", whiteSpace: "nowrap" }}>{p.maya}</div>
        <Onda f={f} on={suena(f, p.voz)} />
      </div>
      {f >= p.cuenta.a && !listo && (
        <div style={{ position: "absolute", top: 640, right: 60, width: 180, height: 180, transform: `scale(${entra(f, p.cuenta.a, 6) * (1 + 0.1 * Math.max(0, 1 - ((p.cuenta.b - f) % FPS) / 6))})` }}>
          <svg viewBox="0 0 180 180"><circle cx="90" cy="90" r="86" fill={T.tinta} /><circle cx="90" cy="90" r={R} fill="none" stroke="#ffffff33" strokeWidth="16" /><circle cx="90" cy="90" r={R} fill="none" stroke={q > 0.6 ? "#ff5e57" : T.sol} strokeWidth="16" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * q} transform="rotate(-90 90 90)" /></svg>
          <b style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", font: `900 84px ${LETRA}`, color: "#fff" }}>{Math.max(1, seg)}</b>
        </div>
      )}
      <Confeti f={f - p.revela} y={1000} />
      <div style={{ position: "absolute", top: 1130, left: 80, right: 80, display: "grid", gap: 26 }}>
        {p.opciones.map((o, i) => {
          const e = entra(f, p.a + 7 + i * 4), bien = listo && i === p.ok, mal = listo && !bien;
          return (
            <div key={i} style={{ ...tarjeta, borderRadius: 40, height: 130, display: "flex", alignItems: "center", gap: 26, padding: "0 34px", background: bien ? "#8ee59a" : T.crema, opacity: e <= 0 ? 0 : mal ? 0.45 : 1, transform: `translateX(${(1 - e) * 500}px) scale(${bien ? 1 + 0.07 * entra(f, p.revela, 7) : mal ? 0.95 : 1})`, boxShadow: `0 12px 0 ${T.tinta}` }}>
              <span style={{ width: 74, height: 74, borderRadius: 22, background: bien ? T.verde : T.teal, color: "#fff", display: "grid", placeItems: "center", font: `900 42px ${LETRA}`, flex: "none" }}>{bien ? "✓" : "ABC"[i]}</span>
              <span style={{ font: `900 ${cabe(o.es, 58, 560, 0.66)}px ${LETRA}`, flex: 1 }}>{o.es}</span><Emoji e={o.emoji} tam={80} />
            </div>
          );
        })}
      </div>
    </>
  );
};

const Palabra: React.FC<{ p: Extract<Paso, { tipo: "palabra" }>; f: number }> = ({ p, f }) => {
  const r = entra(f, p.revela, 8);
  return (
    <>
      <Confeti f={f - p.revela} y={820} />
      <div style={{ position: "absolute", top: 180, left: 56, transform: `scale(${entra(f, p.a, 7)}) rotate(-6deg)`, zIndex: 2, width: 190, height: 190, borderRadius: 60, background: T.sol, border: `10px solid ${T.tinta}`, boxShadow: `0 14px 0 ${T.tinta}`, display: "grid", placeItems: "center", font: `900 128px ${LETRA}`, color: T.tinta, boxSizing: "border-box" }}>{p.n}</div>
      <div style={{ ...tarjeta, position: "absolute", top: 262, left: 90, right: 60, padding: "84px 36px 36px", textAlign: "center", transform: `scale(${entra(f, p.a + 3)})` }}>
        <div style={{ font: `900 ${cabe(p.maya, 168, 820)}px ${LETRA}`, color: T.teal, lineHeight: 1.08, whiteSpace: "nowrap" }}>{p.maya}</div>
        <div style={{ marginTop: 12 }}><Onda f={f} on={suena(f, p.voz)} /></div>
        <div style={{ height: 156, marginTop: 18, display: "flex", alignItems: "center", justifyContent: "center", gap: 28, borderRadius: 34, background: r > 0 ? T.menta : "#e9e0cf", transform: `scale(${r > 0 ? 0.92 + 0.08 * r : 1})` }}>
          {r > 0 ? <><Emoji e={p.emoji} tam={104} style={{ transform: `scale(${r}) rotate(${Math.sin(f * 0.25) * 7}deg)` }} /><span style={{ font: `900 ${cabe(p.es, 66, 560, 0.64)}px ${LETRA}` }}>{p.es}</span></> : <span style={{ font: `900 92px ${LETRA}`, color: "#a89a86" }}>¿?</span>}
        </div>
      </div>
    </>
  );
};

const Repite: React.FC<{ p: Extract<Paso, { tipo: "repite" }>; f: number }> = ({ p, f }) => {
  const turno = f >= p.turno.a, lento = suena(f, p.lento), v = lento ? p.lento : p.voz, partes = p.maya.split(" "), largo = Math.max(1, p.maya.replace(/ /g, "").length), av = clamp((f - v.a) / Math.max(1, v.b - v.a)) * largo;
  let ac = 0;
  return (
    <>
      <div style={{ ...tarjeta, position: "absolute", top: 200, left: 60, right: 60, padding: "36px 34px 40px", textAlign: "center", transform: `scale(${entra(f, p.a)})` }}>
        <Etiqueta color={turno ? T.rojo : lento ? "#b4690e" : T.teal}>{turno ? "¡TU TURNO!" : lento ? "MÁS LENTO" : `FRASE ${p.n} DE ${p.total}`}</Etiqueta>
        <div style={{ font: `900 ${p.maya.length > 13 ? 104 : cabe(p.maya, 140, 860)}px ${LETRA}`, lineHeight: 1.12, margin: "22px 0 18px" }}>
          {partes.map((w, i) => { const a0 = ac; ac += w.length; const on = (suena(f, p.voz) || lento) && av >= a0 && av < ac + 0.01; return <span key={i} style={{ display: "inline-block", margin: "0 0.13em", padding: "0 0.1em", borderRadius: 22, color: turno ? T.rojo : T.teal, background: on ? T.sol : "transparent" }}>{w}</span>; })}
        </div>
        <div style={{ font: `800 50px ${TEXTO}`, display: "flex", justifyContent: "center", alignItems: "center", gap: 18 }}><Emoji e={p.emoji} tam={64} />{p.es}</div>
      </div>
      {turno && (
        <div style={{ position: "absolute", top: 1240, left: 0, right: 0, display: "grid", justifyItems: "center", gap: 26, transform: `scale(${entra(f, p.turno.a, 7)})` }}>
          <div style={{ width: 210, height: 210, borderRadius: "50%", background: T.rojo, border: `10px solid ${T.tinta}`, boxShadow: `0 0 0 ${14 + 16 * Math.abs(Math.sin(f * 0.22))}px #ffffff66, 0 16px 0 14px ${T.tinta}33`, display: "grid", placeItems: "center" }}>
            <svg width="104" height="104" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round"><rect x="9" y="2.5" width="6" height="11.5" rx="3" fill="#fff" /><path d="M5 11.5a7 7 0 0 0 14 0M12 18.5V22" /></svg>
          </div>
          <div style={trazo(66, T.sol)}>Dilo en voz alta</div>
          <div style={{ width: 520, height: 24, borderRadius: 24, background: "#0008", border: `5px solid ${T.tinta}`, overflow: "hidden" }}><i style={{ display: "block", height: "100%", background: T.sol, width: `${(1 - clamp((f - p.turno.a) / (p.turno.b - p.turno.a))) * 100}%` }} /></div>
        </div>
      )}
    </>
  );
};

const Chat: React.FC<{ p: Extract<Paso, { tipo: "chat" }>; f: number }> = ({ p, f }) => {

  const visibles = p.msgs.filter((m) => f >= m.a - 14).slice(-4);
  return (
    <div style={{ position: "absolute", top: 170, left: 56, right: 56, height: 930, borderRadius: 70, background: T.tinta, padding: 16, boxSizing: "border-box", boxShadow: "0 24px 60px #0007", transform: `translateY(${(1 - entra(f, p.a, 10)) * -1300}px)` }}>
      <div style={{ height: "100%", borderRadius: 56, overflow: "hidden", background: "#e6f3ee", display: "flex", flexDirection: "column" }}>
        <div style={{ background: T.teal, color: "#fff", padding: "24px 34px", display: "flex", alignItems: "center", gap: 22 }}>
          <span style={{ width: 84, height: 84, borderRadius: "50%", background: T.sol, color: T.tinta, display: "grid", placeItems: "center", font: `900 46px ${LETRA}` }}>{p.inicial}</span>
          <span><b style={{ font: `900 44px ${LETRA}`, display: "block" }}>{p.nombre}</b><span style={{ font: `600 30px ${TEXTO}`, opacity: 0.9 }}>en línea</span></span>
        </div>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "flex-end", gap: 20, padding: "20px 28px 30px" }}>
          {visibles.map((m) => {
            const escribe = f < m.a, e = entra(f, escribe ? m.a - 14 : m.a, 7);
            return (
              <div key={m.a} style={{ alignSelf: m.yo ? "flex-end" : "flex-start", maxWidth: 760, transformOrigin: m.yo ? "100% 100%" : "0 100%", transform: `scale(${e})`, background: m.yo ? "#c9f2b8" : "#fff", borderRadius: m.yo ? "38px 38px 8px 38px" : "38px 38px 38px 8px", padding: "18px 30px 22px", boxShadow: "0 5px 0 #0002" }}>
                {escribe ? <span style={{ display: "flex", gap: 12, padding: "14px 6px" }}>{[0, 1, 2].map((i) => <i key={i} style={{ width: 20, height: 20, borderRadius: "50%", background: "#8b9a95", transform: `translateY(${Math.sin(f * 0.6 - i) * 7}px)` }} />)}</span>
                  : <><div style={{ font: `900 ${m.maya.length > 20 ? 46 : 56}px ${LETRA}`, color: T.teal, lineHeight: 1.14 }}>{m.maya} {suena(f, m.voz) && <Onda f={f} on n={4} alto={34} />}</div><div style={{ font: `650 38px ${TEXTO}`, color: "#4a4440", marginTop: 4, opacity: clamp((f - m.a - 8) / 6) }}>{m.es}</div></>}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

const Cierre: React.FC<{ p: Extract<Paso, { tipo: "cierre" }>; f: number; logo: string }> = ({ p, f, logo }) => (
  <div style={{ ...tarjeta, position: "absolute", top: 220, left: 70, right: 70, padding: "44px 40px 50px", textAlign: "center", background: "#16203f", color: T.crema, transform: `scale(${entra(f, p.a)})` }}>
    <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 24, font: `900 76px ${LETRA}` }}>{logo && <Img src={staticFile(logo)} style={{ width: 110, height: 110, borderRadius: 30, background: T.crema, padding: 8, objectFit: "contain" }} />}<span>zacilingua<i style={{ fontStyle: "normal", color: T.menta }}>.</i></span></div>
    <div style={{ font: `800 54px/1.2 ${TEXTO}`, margin: "26px 0 32px" }}>{p.texto}</div>
    <span style={{ display: "inline-block", background: T.sol, color: T.tinta, border: `7px solid ${T.tinta}`, borderRadius: 36, padding: "14px 46px 20px", font: `900 58px ${LETRA}`, transform: `scale(${1 + 0.035 * Math.sin(f * 0.3)})` }}>zacilingua.com</span>
  </div>
);

export const MayaShort: React.FC<SpecMaya> = ({ pasos, subs, logo, ...spec }) => {
  const f = useCurrentFrame(), p = pasos.find((q) => f >= q.a && f < q.b), s = subs.find((q) => f >= q.a && f < q.b);
  return (
    <MundoShort {...spec} limpio>
      <AbsoluteFill>
        {p?.tipo === "titulo" && <Titulo p={p} f={f} />}{p?.tipo === "reto" && <Reto p={p} f={f} />}{p?.tipo === "palabra" && <Palabra p={p} f={f} />}
        {p?.tipo === "repite" && <Repite p={p} f={f} />}{p?.tipo === "chat" && <Chat p={p} f={f} />}{p?.tipo === "cierre" && <Cierre p={p} f={f} logo={logo} />}
        {s && <div style={{ position: "absolute", left: 70, right: 70, bottom: 400, ...trazo(74), transform: `scale(${0.88 + 0.12 * entra(f, s.a, 4)})` }}>{s.t}</div>}
      </AbsoluteFill>
    </MundoShort>
  );
};
