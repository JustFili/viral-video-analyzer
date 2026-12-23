// El motor dentro de Remotion: un solo lienzo 3D y las capas encima.
import React, { useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import { AbsoluteFill, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { useFrame, useThree } from "@react-three/fiber";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { Spec, cuadro, esCraft } from "./tipos";
import { Capas, cargarLetras } from "./Capas";
import { CapasMaya, SpecMaya } from "./Maya";
import { Mundo } from "./motor";
import { crearLente } from "./lente";

const Interior: React.FC<{ spec: Spec; f: number }> = ({ spec, f }) => {
  const { camera, scene, gl, size } = useThree(), mundo = useMemo(() => new Mundo(spec), [spec]);
  const lente = useMemo(() => { if (!esCraft(spec.style)) scene.environment = new THREE.PMREMGenerator(gl).fromScene(new RoomEnvironment(), 0.04).texture; return crearLente(gl, scene, camera as THREE.PerspectiveCamera); }, [gl, scene, camera, spec.style]);
  useEffect(() => { lente.tam(size.width, size.height); }, [lente, size.width, size.height]);
  const c = mundo.actualizar(f, camera as THREE.PerspectiveCamera, scene);
  useFrame(() => lente.dibujar(c.lente), 1);
  return <primitive object={mundo.root} dispose={null} />;
};
/** cuadro del guion (30 por segundo) aunque el video salga a 60 */
export const useCuadro = () => cuadro(useCurrentFrame(), useVideoConfig().fps);

export const MundoShort: React.FC<Spec & { children?: React.ReactNode }> = ({ children, ...props }) => {
  const f = useCuadro(), clave = JSON.stringify(props), spec = useMemo<Spec>(() => JSON.parse(clave), [clave]), [espera] = useState(() => delayRender("letras"));
  useEffect(() => { cargarLetras().finally(() => continueRender(espera)); }, [espera]);
  return (
    <AbsoluteFill style={{ background: "#101218" }}>
      <ThreeCanvas width={1080} height={1920} shadows={{ type: THREE.PCFShadowMap }} gl={{ antialias: false, stencil: false, powerPreference: "high-performance" }} camera={{ fov: 42, near: 0.1, far: 400 }}><Interior spec={spec} f={f} /></ThreeCanvas>
      <Capas spec={spec} f={f} />
      {children}
    </AbsoluteFill>
  );
};

export const MayaShort: React.FC<SpecMaya> = ({ pasos, subs, logo, ...spec }) => (
  <MundoShort {...spec} limpio><AbsoluteFill><CapasMaya pasos={pasos} subs={subs} logo={logo && staticFile(logo)} f={useCuadro()} /></AbsoluteFill></MundoShort>
);
