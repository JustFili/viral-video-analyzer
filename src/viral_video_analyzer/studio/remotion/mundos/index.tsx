// Entrada independiente de Remotion para los estilos de bloques. El Studio copia esta carpeta a ShortsStudio/src/mundos.
import React from "react";
import { Composition, registerRoot } from "remotion";
import { MayaShort, MundoShort } from "./Mundo";
import { Spec } from "./tipos";

const DEMO: Spec = {
  style: "craft", totalFrames: 150, hero: { shirt: "#6b38d8", pants: "#2b3350", hair: "#3a2418", skin: "#f0b78e" },
  shots: [{ a: 0, b: 150, scene: "pradera", action: "hablar", expr: "feliz", camera: "frente", buddy: "ninguno", props: ["diamante"], marca_text: "DEMO", marca_sub: "", marca_color: "#ffd23f" }],
};
const dur = { fps: 30, width: 1080, height: 1920, durationInFrames: 150 };
registerRoot(() => (
  <>
    <Composition id="Mundos" component={MundoShort} {...dur} defaultProps={DEMO} calculateMetadata={({ props }) => ({ fps: props.fps ?? 30, durationInFrames: Math.round((Math.max(30, props.totalFrames) * (props.fps ?? 30)) / 30) })} />
    <Composition id="Maya" component={MayaShort} {...dur} defaultProps={{ ...DEMO, pasos: [], subs: [], logo: "" }} calculateMetadata={({ props }) => ({ fps: props.fps ?? 30, durationInFrames: Math.round((Math.max(30, props.totalFrames) * (props.fps ?? 30)) / 30) })} />
  </>
));
