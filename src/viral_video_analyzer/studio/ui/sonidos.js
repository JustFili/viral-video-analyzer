// Sonidos cortos de la interfaz, hechos al momento. Se callan con el botón de la bocina.
const Son = (() => {
  let ctx = null, sal = null, callado = false;
  try { callado = localStorage.mudo === '1'; } catch {}
  const listo = () => {
    if (callado) return null;
    if (!ctx) { ctx = new AudioContext(); sal = ctx.createGain(); sal.gain.value = .16; sal.connect(ctx.destination); }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  };
  const tono = (f, t = 0, d = .09, tipo = 'triangle', g = 1, a = f) => {
    const c = listo(); if (!c) return;
    const o = c.createOscillator(), v = c.createGain(), i = c.currentTime + t;
    o.type = tipo; o.frequency.setValueAtTime(f, i); o.frequency.exponentialRampToValueAtTime(Math.max(30, a), i + d);
    v.gain.setValueAtTime(0, i); v.gain.linearRampToValueAtTime(g, i + .005); v.gain.exponentialRampToValueAtTime(.001, i + d);
    o.connect(v).connect(sal); o.start(i); o.stop(i + d + .02);
  };
  const aire = (d = .22, g = .5) => {
    const c = listo(); if (!c) return;
    const n = c.createBufferSource(), b = c.createBuffer(1, c.sampleRate * d, c.sampleRate), x = b.getChannelData(0), f = c.createBiquadFilter(), v = c.createGain(), i = c.currentTime;
    for (let k = 0; k < x.length; k++) x[k] = Math.random() * 2 - 1;
    f.type = 'bandpass'; f.Q.value = 1.2; f.frequency.setValueAtTime(500, i); f.frequency.exponentialRampToValueAtTime(3200, i + d);
    v.gain.setValueAtTime(0, i); v.gain.linearRampToValueAtTime(g, i + d * .4); v.gain.linearRampToValueAtTime(0, i + d);
    n.buffer = b; n.connect(f).connect(v).connect(sal); n.start();
  };
  return {
    clic: () => tono(330, 0, .05, 'triangle', .8, 190), elige: () => { tono(520, 0, .06, 'triangle', .8, 640); tono(980, .035, .07, 'sine', .5); },
    pasa: () => { aire(); tono(392, .05, .1, 'triangle', .6); tono(587, .11, .14, 'triangle', .6); }, paso: () => { tono(660, 0, .08, 'triangle', .7); tono(990, .07, .16, 'sine', .6); },
    listo: () => [523, 659, 784, 1047, 1319].forEach((f, i) => { tono(f, i * .085, i === 4 ? .7 : .2, 'triangle', .9); tono(f * 2, i * .085, .12, 'sine', .3); }),
    mal: () => { tono(233, 0, .16, 'triangle', .8, 196); tono(175, .13, .26, 'triangle', .8, 147); },
    get callado() { return callado; }, alterna() { callado = !callado; try { localStorage.mudo = callado ? '1' : '0'; } catch {} if (!callado) this.elige(); },
  };
})();
