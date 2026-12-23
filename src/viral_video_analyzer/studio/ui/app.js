{
const $ = (q, r = document) => r.querySelector(q), $$ = (q, r = document) => [...r.querySelectorAll(q)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
class Raw { constructor(s) { this.s = s; } }
// plantilla que escapa todo valor: los títulos vienen de la IA y de YouTube
const val = v => v instanceof Raw ? v.s : Array.isArray(v) ? v.map(val).join('') : v === false || v == null ? '' : esc(v);
const h = (t, ...v) => new Raw(t.reduce((a, s, i) => a + s + (i < v.length ? val(v[i]) : ''), ''));
const si = (c, t) => c && new Raw(t);
const ICON = {
  mas:'M12 5v14M5 12h14', ok:'M5 12.5l4.5 4.5L19 7.5', copy:'M9 9h11v11H9zM5 15H4V4h11v1', idea:'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9V16h7v-2.1A6 6 0 0 0 12 3z', go:'M5 12h14M13 6l6 6-6 6',
  back:'M19 12H5M11 6l-6 6 6 6', re:'M20 11a8 8 0 1 0-2 6M20 4v7h-7', up:'M6 15l6-6 6 6', down:'M6 9l6 6 6-6', izq:'M15 6l-6 6 6 6', der:'M9 6l6 6-6 6', x:'M6 6l12 12M18 6L6 18', dir:'M3 6h6l2 2h10v11H3z',
  dl:'M12 4v11M7 11l5 5 5-5M5 20h14', play:'M8 5l12 7-12 7z', pausa:'M7 5h3v14H7zM14 5h3v14h-3z', mic:'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM6 11a6 6 0 0 0 12 0M12 17v4', film:'M4 5h16v14H4zM8 5v14M16 5v14M4 12h16',
  corte:'M6 6a2.5 2.5 0 1 0 0 .1M6 18a2.5 2.5 0 1 0 0 .1M8 8l12 9M8 16L20 7', lapiz:'M4 20l1-5L16 4l4 4L9 19z', son:'M4 9v6h4l5 4V5L8 9zM17 9a4 4 0 0 1 0 6', nada:'M4 9v6h4l5 4V5L8 9zM17 9l5 6M22 9l-5 6', nota:'M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z'
};
const i = n => h`<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[n]}"/></svg>`, gira = new Raw('<span class="gira"></span>');
const nf = new Intl.NumberFormat('es-MX', {notation:'compact', maximumFractionDigits:1});
const LINEAS = {n1:'Narrador · gancho',al1:'Alex',cr1:'Cristo',ge1:'Gerson',a1:'App en maya 1',fi1:'Fili',a2:'App en maya 2',n2:'Narrador · dato',n3:'Narrador · app',a3:'App · demo',al2:'Alex en maya',jo1:'Josué',n4:'Narrador · cierre'};
const VOCES = {propia:'Mi voz',Puck:'Puck · enérgica',Fenrir:'Fenrir · intensa',Charon:'Charon · grave',Orus:'Orus · dinámica'};
const FONDOS = {plaza:'Plaza colonial',cenote:'Cenote',comedor:'Comedor',feria:'Feria',casa:'Casa'};
const COLORES = ['#ffd23f','#ff5e57','#7cff6b','#5ef2ff','#ff8ad4','#ffffff'];
// pasos de cada proceso: nombre corto y qué hace el personaje mientras tanto
const RUTAS = {
  'render-justfilii':[['Voz','voz'],['Palabras','voz'],['Música','musica'],['Dibujo 3D','dibuja'],['Edición','dibuja','edita'],['Título','listo']],
  'render-maya':[['Voces','voz'],['Palabras','voz'],['Música','musica'],['Dibujo 3D','dibuja'],['Edición','dibuja','edita'],['Título','listo']],
  'render-zacilingua':[['Música','musica'],['Voces','voz'],['Tiempos','voz'],['Escenas','dibuja','edita'],['Subtítulos','dibuja','edita'],['Montaje','dibuja','edita'],['Dibujo','dibuja'],['Título','listo']],
};
const FRASES = {
  guion:['Buscando un gancho que no se pueda ignorar…','Quitando lo aburrido…','Eligiendo dónde va cada toma…','Revisando qué funcionó en los virales…','Puliendo el remate…'],
  voz:['Grabando tu voz, sin suspiros…','Revisando que diga cada palabra…','Acomodando las pausas…'], musica:['Componiendo una pista solo para este video…','Poniendo un sonido en cada golpe…'],
  dibuja:['Dibujando cuadro por cuadro a 60 por segundo…','Acomodando luces y sombras…','Ensayando las caras…','Moviendo la cámara…'], listo:['Buscando el título y los hashtags…'], edita:['Pegando la voz, la música y los subtítulos…'],
};

const guardado = (() => { try { return JSON.parse(localStorage.studio || '{}'); } catch { return {}; } })();
const S = {vista:'crear', paso:1, canal:'justfilii', estilo:'craft', formato:'maya_reto', temas:{}, specs:{}, ideas:null, toma:0, pest:'lugar', pal:-1, texto:false, job:null, espera:null, ver:null, filtro:'todos', busca:'', cat:'', ...guardado};
const guarda = () => { try { localStorage.studio = JSON.stringify({canal:S.canal, estilo:S.estilo, formato:S.formato, temas:S.temas, specs:S.specs}); } catch {} };
let D = null, P = null, reloj = null, visto = null, antes = '';

const spec = () => S.specs[S.canal], zaci = () => S.canal === 'zacilingua';
const estiloDe = id => D.catalog.styles.find(x => x.id === id) || D.catalog.styles[0];
const formatoDe = id => D.catalog.zaci.formats.find(x => x.id === id) || D.catalog.zaci.formats[0];
const esFormato = sp => !!sp?.items && String(sp.style).startsWith('maya_');
const esCarrera = sp => ['craft_parkour','blocks_obby'].includes(sp?.style);
const escenasDe = sp => D.catalog.scenes[estiloDe(sp.style).family];
const muestraDe = id => id === 'elenco' ? 'zacilingua' : id;
const enBanco = t => D.catalog.zaci.bank.find(e => e.maya === t);
const src = (p, k = 'video') => `/api/${k}?path=${encodeURIComponent(p)}`;
const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const corre = () => S.job?.status === 'running', enCampo = () => /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || ''), escribiendo = () => enCampo() && document.activeElement.tagName !== 'SELECT';

function aviso(t, mal) {
  const box = $('#toast'), d = document.createElement('div'); d.textContent = t; if (mal) { d.className = 'mal'; Son.mal(); }
  box.append(d); if (box.matches(':popover-open')) box.hidePopover(); box.showPopover();
  setTimeout(() => { d.remove(); if (!box.children.length) box.hidePopover(); }, mal ? 8000 : 2600);
}
async function api(url, body) {
  let r;
  try { r = await fetch(url, body ? {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)} : undefined); }
  catch { caido(); throw new Error('El Studio no responde.'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error(d.error || `Error ${r.status}`);
  return d;
}
function caido() {
  if (!$('#fin').hidden) return; V.pausa();
  $('#fin').hidden = false; $('#fin').innerHTML = val(h`<h1>El Studio está cerrado</h1><p class="mid">Ábrelo otra vez con INICIAR_STUDIO.bat. Tu guion está guardado y esta ventana vuelve sola.</p>`);
  const t = setInterval(() => fetch('/api/hola').then(r => { if (r.ok) { clearInterval(t); location.reload(); } }).catch(() => {}), 2500);
}
async function conEspera(k, fn) {
  if (S.espera) return;
  S.espera = k; pinta();
  try { await fn(); } catch (e) { aviso(e.message, true); } finally { S.espera = null; pinta(); }
}
const carga = (k, icono, txt, txt2) => S.espera === k ? h`${gira}${txt2}` : h`${icono && i(icono)}${txt}`;

// ---------- columna derecha: escenario, vista previa y video final comparten el mismo teléfono
const POSES = {
  hola:{action:'bailar',expr:'feliz',camera:'frente'}, escribe:{action:'pensar',expr:'pensando',camera:'primer_plano'}, piensa:{action:'jugar',expr:'pensando',camera:'orbita',props:['cerebro']},
  voz:{action:'hablar',expr:'feliz',camera:'primer_plano',props:['microfono'],habla:true}, musica:{action:'bailar',expr:'risa',camera:'baja',props:['estrella']}, dibuja:{action:'correr',expr:'feliz',camera:'lejos',effect:'velocidad'},
  listo:{action:'celebrar',expr:'risa',camera:'frente',props:['trofeo'],effect:'confeti'}, mal:{action:'facepalm',expr:'triste',camera:'frente'},
};
const LARGO = 2700, peli = $('#peli');
const V = {
  m:null, modo:'', clave:'', cargando:null, son:null, urlSon:'', pose:'', turno:0,
  motor() {
    return this.cargando ||= new Promise((ok, no) => {
      const s = document.createElement('script'); s.src = '/api/motor.js'; s.onerror = () => no(new Error('sin motor'));
      s.onload = () => { try { const m = this.m = new Vista($('#lienzo')); m.repetir = false; m.alCuadro = cuadro; m.alTerminar = mandos; ok(m); } catch (e) { no(e); } };
      document.head.append(s);
    });
  },
  /** el personaje acompaña lo que está pasando: escribe, graba, baila, corre */
  async escenario(pose) {
    const z = zaci(), f = formatoDe(S.formato), sinVivo = z && !f.world;
    if (sinVivo) return this.muestra(muestraDe(S.formato));
    const est = z ? D.catalog.zaci.worlds[f.world].style : S.estilo, hero = spec()?.hero?.shirt ? spec().hero : D.catalog.hero, carrera = esCarrera({style:est});
    const clave = JSON.stringify(['esc', est, z && f.hero, z && f.scene, !z && hero]), n = ++this.turno;
    let m; try { m = await this.motor(); } catch { return this.muestra(muestraDe(z ? S.formato : S.estilo)); }
    if (n !== this.turno) return;
    this.enseña('escenario');
    const nombres = carrera ? ['hola'] : Object.keys(POSES), k = Math.max(0, nombres.indexOf(pose));
    if (this.clave !== clave) {
      const L = carrera ? 1500 : LARGO, escena = z ? f.scene : est.startsWith('craft') ? 'pradera' : 'cuarto';
      const shots = nombres.map((p, q) => ({a:q * L, b:(q + 1) * L, scene:carrera ? Object.keys(D.catalog.scenes[estiloDe(est).family])[0] : escena, buddy:'ninguno', props:[], marca_text:'', marca_sub:'', marca_color:'#ffd23f', habla:false, effect:'ninguno', transition:'zoom', ...POSES[p]}));
      m.ponerAudio(null); m.cargar({props:{style:est, hero, elenco:z ? f.hero : undefined, totalFrames:L * nombres.length, shots, golpes:[]}}, {ir:k * L + 8, rango:[k * L + 8, (k + 1) * L - 10]}); this.clave = clave;
    } else if (this.pose !== pose) { m.rango = [k * LARGO + 1, (k + 1) * LARGO - 10]; m.ir(k * LARGO + 1); }
    this.pose = pose; m.tope = 30; m.tocar(false); mandos();
  },
  async guion(plan, {ir, rango = null, tocar = false} = {}) {
    if (!plan?.vivo) { this.sonido(plan?.con_voz ? plan.audio : ''); return this.muestra(muestraDe(esFormato(spec()) || !zaci() ? spec().style : 'elenco')); }
    const n = ++this.turno; let m; try { m = await this.motor(); } catch { return this.muestra(spec().style); }
    if (n !== this.turno) return;
    const venia = this.modo === 'guion'; this.enseña('guion'); this.clave = 'guion'; m.tope = corre() ? 30 : 60;
    if (this.urlSon !== plan.audio || !m.audio) { m.ponerAudio(plan.audio); this.urlSon = plan.audio; }
    m.cargar({props:plan.props, subs:plan.subs, logo:plan.logo}, {ir:ir ?? (venia ? m.f : 0), rango});
    if (tocar && tocar !== 'oir') m.tocar(false); else m.pausar(); tramos(); mandos(); cuadro(); if (tocar === 'oir') this.oye();
  },
  video(path, tocar) { ++this.turno; this.m?.pausar(); this.enseña('video'); if (peli.dataset.p !== path) { peli.dataset.p = path; peli.src = src(path); peli.poster = src(path, 'thumb'); } peli.loop = false; peli.muted = false; if (tocar) peli.play().catch(() => {}); tramos(); mandos(); },
  muestra(id) { ++this.turno; this.m?.pausar(); this.enseña('muestra'); if (peli.dataset.p !== id) { peli.dataset.p = id; peli.poster = `/assets/${id}.jpg`; peli.src = `/assets/${id}.mp4`; } peli.loop = peli.muted = true; peli.play().catch(() => {}); tramos(); mandos(); },
  sonido(url) { if (this.son && this.son.dataset.u === url) return; this.son?.pause(); this.son = null; if (url) { this.son = new Audio(url); this.son.dataset.u = url; this.son.onended = mandos; } },
  enseña(modo) {
    if (this.modo !== modo && this.modo) { const c = $('#fono').classList; c.remove('cambia'); void $('#fono').offsetWidth; c.add('cambia'); }
    if (modo !== 'muestra') this.sonido(''); if (modo === 'guion' || modo === 'escenario') { peli.pause(); if (modo === 'escenario') this.urlSon = ''; } else this.clave = '';
    this.modo = modo; peli.hidden = modo === 'guion' || modo === 'escenario'; $('#lienzo').hidden = !peli.hidden;
  },
  /** lo que se controla con los mandos: el motor en vivo, el MP4 o la voz sola */
  get medio() { return this.modo === 'video' ? peli : this.modo === 'muestra' ? this.son : null; },
  get toca() { return this.modo === 'guion' ? this.m.tocando && !this.m.rango : this.medio ? !this.medio.paused : false; },
  get t() { return this.modo === 'guion' ? this.m.f / 30 : this.medio?.currentTime || 0; },
  get total() { return this.modo === 'guion' ? this.m.total / 30 : this.medio?.duration || P?.total / 30 || 0; },
  ir(t) { if (this.modo === 'guion') { this.m.rango = null; this.m.ir(t * 30); } else if (this.medio) this.medio.currentTime = t; cuadro(); },
  /** toca desde donde va, con sonido; mientras la mezcla llega, el botón gira */
  async oye() { const m = this.m; m.rango = null; if (m.audio && m.audio.readyState < 3) $('#toca').innerHTML = val(gira); await m.tocar(); notaGuion(); mandos(); },
  async alterna() {
    if (this.modo === 'guion') { if (!this.toca) return this.oye(); this.m.pausar(); notaGuion(); }
    else if (this.medio) { if (this.medio.paused) await this.medio.play().catch(() => {}); else this.medio.pause(); }
    mandos();
  },
  pausa() { this.m?.pausar(); peli.pause(); this.son?.pause(); mandos(); },
};
function mandos() {
  const sirve = V.modo === 'guion' || !!V.medio, toca = V.toca;
  $('#mandos').hidden = !sirve; $('#play').innerHTML = val(i(toca ? 'pausa' : 'play')); $('#play').ariaLabel = $('#toca').ariaLabel = toca ? 'Pausar' : 'Reproducir';
  $('#toca').hidden = !sirve || toca || (V.modo === 'guion' && V.m.tocando); $('#toca').innerHTML = val(i('play'));
  if (toca && V.modo !== 'guion') requestAnimationFrame(function sigue() { cuadro(); if (V.toca && V.modo !== 'guion') requestAnimationFrame(sigue); else mandos(); });
}
const tomasDe = pl => { const o = []; for (const s of pl?.props?.shots || []) { const n = s.n ?? o.length; (o[n] ||= {a:s.a, b:s.b}).b = s.b; } return o; };
function tramos() {
  const l = V.modo === 'video' ? [] : tomasDe(P), sp = spec();
  $('#tramos').innerHTML = val(h`${l.length ? l.map((t, n) => h`<i data-n="${n}" style="flex:${t.b - t.a};--c:${sp?.shots?.[n]?.marca_color || 'var(--marca)'}"></i>`) : h`<i class="on" style="flex:1;--c:var(--marca)"></i>`}<b></b>`);
}
let palActual = -1;
function cuadro() {
  const T = V.total || 1, t = V.t, f = t * 30, b = $('#tramos b'); if (b) b.style.left = `${Math.min(100, t / T * 100)}%`;
  $('#reloj').textContent = mmss(t); const s = $('#tramos'); s.ariaValueMax = Math.round(T); s.ariaValueNow = Math.round(t); s.ariaValueText = mmss(t);
  let g = 0; if (V.modo === 'guion' && V.toca) for (const q of P?.props?.golpes || []) { const d = f - q; if (d > -1 && d < 9) g = 1 - d / 9; } $('#tel').style.setProperty('--g', g.toFixed(2));
  if (V.modo !== 'guion') return;
  const n = tomasDe(P).findIndex(x => f < x.b); $$('#tramos i').forEach((x, k) => x.classList.toggle('on', k === n));
  let k = -1; if (V.m.tocando) for (const a of P.palabras || []) { if (a > f + 1) break; k++; }
  if (k !== palActual) { $(`.pal.ya`)?.classList.remove('ya'); $(`.pal[data-v="${k}"]`)?.classList.add('ya'); palActual = k; }
}

// ---------- vista previa del guion
let turno = 0, demora, minis = {};
function bosqueja(ms = 240, op = {}) {
  clearTimeout(demora); demora = setTimeout(async () => {
    const sp = spec(), canal = S.canal; if (!sp) return; const n = ++turno, mandado = JSON.stringify(sp);
    let plan; try { plan = (await api('/api/bosquejo', {channel:canal, spec:sp})).plan; } catch (e) { if (n === turno) nota(e.message); return; }
    if (n !== turno || canal !== S.canal || !enGuion()) return;
    const cambio = plan?.spec && JSON.stringify(sp) === mandado && JSON.stringify(plan.spec) !== mandado, nuevo = !P || P.con_voz !== plan?.con_voz; P = plan;
    if (cambio) { S.specs[canal] = plan.spec; guarda(); }
    const t = op.toma != null && plan?.vivo ? tomasDe(plan)[op.toma] : null;
    await V.guion(plan, {rango:t ? [t.a, t.b] : null, ir:t?.a ?? op.ir, tocar:t ? true : op.tocar});
    if (!escribiendo() || nuevo) pinta(); else detalles(); notaGuion(); setTimeout(retratos, 30);
  }, ms);
}
const enGuion = () => S.vista === 'crear' && (S.paso === 2 || (S.paso === 3 && corre() && S.job.con_voz));
function retratos() {
  if (V.modo !== 'guion' || !P?.vivo || esFormato(spec()) || S.paso !== 2) return;
  const sp = spec(), faltan = tomasDe(P).map((t, n) => ({n, f:t.a + Math.min((t.b - t.a) * .6, 40), k:JSON.stringify([sp.style, sp.hero, sp.shots[n], t.b - t.a])})).filter(x => minis[x.n]?.k !== x.k);
  if (!faltan.length || (V.toca && faltan.length > 1)) return;
  V.m.miniaturas(faltan.map(x => x.f), 190).forEach((u, q) => { minis[faltan[q].n] = {k:faltan[q].k, u}; const im = $(`[data-mini="${faltan[q].n}"]`); if (im) { im.src = u; im.hidden = false; } });
}
function nota(t) { $('#nota').textContent = t || ''; }
function notaGuion() {
  const sp = spec(); if (!sp || S.paso !== 2) return;
  nota(P?.vivo ? (V.m?.rango ? `Repitiendo la toma ${S.toma + 1}. Toca ▶ para verlo completo.` : P.con_voz ? 'Con la voz ya grabada: así va a sonar.' : 'Con música y tiempos estimados. Graba la voz para oírlo completo.') : P?.con_voz ? 'Muestra del estilo, con tu voz y tu música.' : 'Muestra del estilo. Tus escenas se ven al crear el video.');
}

// ---------- vistas (columna izquierda)
function pintaBarra() {
  document.body.classList.toggle('zaci', zaci());
  $$('.canales button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === S.canal));
  $('#nav').innerHTML = val([['crear','Crear'],['lib','Biblioteca',D.videos.length],['trend','Tendencias']].map(([v, t, n]) => h`<button data-act="ir" data-v="${v}" ${si(S.vista === v, 'aria-current="page"')}>${t}${n != null && h`<em>${n}</em>`}</button>`));
  $('#mudo').innerHTML = val(i(Son.callado ? 'nada' : 'son')); $('#mudo').ariaLabel = $('#mudo').title = Son.callado ? 'Activar sonidos de la interfaz' : 'Callar sonidos de la interfaz';
  pintaVoz(); pintaTarea();
}
function pintaVoz() {
  const v = D.voz, b = $('#voz'), ok = v.estado === 'listo', mal = v.estado === 'error'; b.hidden = !v.instalado && !ok;
  b.className = ok ? 'on' : mal ? 'no' : 'va'; b.title = mal ? v.detalle : ok ? `Voz: ${v.perfil}` : v.estado === 'reposo' ? 'Le deja la tarjeta de video al dibujo. Vuelve sola al terminar.' : 'Puedes ir haciendo tu guion mientras tanto.';
  b.innerHTML = val(h`<span class="onda">${[1,2,3,2,1].map(n => h`<i style="--n:${n}"></i>`)}</span><span>${ok ? 'Tu voz está lista' : mal ? 'Tu voz no encendió' : v.estado === 'apagado' ? 'Encender tu voz' : v.estado === 'reposo' ? 'Tu voz descansa' : 'Preparando tu voz'}</span>`);
}
function pintaTarea() {
  const j = S.job, b = $('#tarea'), lejos = !(S.vista === 'crear' && S.paso === 3); b.hidden = !j || j.status === 'cancelled' || !lejos || (j.status !== 'running' && visto === j.job_id) || j.kind.startsWith('voz');
  if (!b.hidden) b.innerHTML = val(h`<u style="width:${j.status === 'done' ? 100 : Math.round((j.progress || 0) * 100)}%"></u>${j.status === 'running' ? (j.kind === 'analyze' ? 'Analizando virales' : `Creando ${Math.round((j.progress || 0) * 100)} %`) : j.status === 'done' ? 'Video listo' : 'Hubo un error'}`);
  document.title = corre() && j.progress != null ? `${Math.round(j.progress * 100)} % · Shorts Studio` : 'Shorts Studio';
}
const ruta = () => h`<div class="ruta">${[['Idea',1],['Guion',2],['Video',3]].map(([t, n]) => h`<button data-act="paso" data-v="${n}" class="${S.paso > n ? 'hecho' : ''}" ${si(S.paso === n, 'aria-current="step"')} ${si((n === 2 && !spec()) || (n === 3 && !hayVideo()), 'disabled')}><b>${S.paso > n ? i('ok') : n}</b>${t}</button>`)}</div>`;
const hayVideo = () => S.job && S.job.kind.startsWith('render') && S.job.status !== 'cancelled';

function vIdea() {
  const z = zaci(), tema = S.temas[S.canal] || '', lista = z ? D.catalog.zaci.formats : D.catalog.styles, act = z ? S.formato : S.estilo, quieto = si(S.espera, 'disabled');
  return h`<div>${ruta()}<h1>¿Qué short hacemos hoy?</h1></div>
  <div class="pide"><textarea id="tema" aria-label="Tema del video" placeholder="${z ? 'Ej. cómo decir «tengo hambre» en maya' : 'Ej. ¿qué pasaría si tu gato hablara por un día?'}">${tema}</textarea>
    <div class="fila sp"><div class="fila"><button class="b p" data-act="ideas" ${quieto}>${carga('ideas', 'idea', 'Dame 3 ideas', 'Pensando…')}</button>${z && act !== 'elenco' && h`<button class="b p" data-act="azar" ${quieto}>${carga('azar', 're', 'Al instante, sin IA', 'Armando…')}</button>`}</div>
    <button class="b si xl" data-act="guion" ${quieto}>${carga('guion', null, tema.trim() ? 'Escribir guion' : 'Sorpréndeme', 'Escribiendo…')}${S.espera !== 'guion' && i('go')}</button></div></div>
  ${S.ideas && h`<div class="ideas" style="margin-top:18px">${S.ideas.map((x, n) => h`<button class="idea" data-act="idea" data-v="${n}" ${quieto}><h3>${x.title}</h3><span class="s mid">${x.hook_options?.[0]?.text}</span></button>`)}</div>`}
  <div style="margin-top:34px"><h2 style="margin-bottom:16px">Elige tu mundo</h2><div class="estilos" role="group" aria-label="Estilo de video">${lista.map(e => h`<button class="est" data-act="${z ? 'formato' : 'estilo'}" data-v="${e.id}" aria-pressed="${e.id === act}"><i><video src="/assets/${muestraDe(e.id)}.mp4" poster="/assets/${muestraDe(e.id)}.jpg" muted loop playsinline preload="none"></video></i><span><b>${e.name}</b><small>${e.ref}</small></span></button>`)}</div></div>`;
}

const campo = (t, k, v, extra = '') => h`<label class="c">${t}<input data-k="${k}" value="${v}" ${new Raw(extra)}></label>`;
const sel = (t, k, v, ops) => h`<label class="c">${t}<select data-k="${k}">${Object.entries(ops).map(([a, b]) => h`<option value="${a}" ${si(a === v, 'selected')}>${b}</option>`)}</select></label>`;
const fichas = (t, k, v, ops) => h`<div><p class="s mid" style="margin-bottom:8px">${t}</p><div class="fichas" role="group" aria-label="${t}">${Object.entries(ops).map(([a, b]) => h`<button class="ficha" data-act="pon" data-k="${k}" data-v="${a}" aria-pressed="${a === v}">${b}</button>`)}</div></div>`;
const limpia = w => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
/** en qué palabra empieza cada toma, según el plan */
const inicios = () => tomasDe(P).map((t, n) => { if (!n) return 0; let k = 0, d = 1e9; (P.palabras || []).forEach((a, q) => { if (Math.abs(a - t.a) < d) { d = Math.abs(a - t.a); k = q; } }); return k; });

function vPalabras(sp) {
  const w = sp.script_text.split(/\s+/).filter(Boolean), ini = P?.palabras?.length === w.length ? inicios() : [], color = n => sp.shots[n]?.marca_color || COLORES[n % 5];
  let n = -1; const de = w.map((_, k) => { while (ini[n + 1] === k && n + 1 < sp.shots.length) n++; return Math.max(0, n); }), p = S.pal;
  return h`<div class="dicho">${w.map((x, k) => h`${ini.map((a, t) => a === k && h`<b class="corte" data-act="toma" data-v="${t}" style="--c:${color(t)}" title="Toma ${t + 1}">${t + 1}</b>`)}<span class="pal ${de[k] === S.toma ? 'mia' : ''} ${k === p ? 'sel' : ''}" data-act="pal" data-v="${k}">${x}</span> `)}</div>
  ${p >= 0 && w[p] && ini.length > 0 && h`<div class="fila" style="margin-top:12px"><span class="s mid">Desde «${limpia(w[p])}»:</span>${!ini.includes(p) && sp.shots.length < 10 && h`<button class="b p si" data-act="corta">${i('corte')}Nueva toma aquí</button>`}${[de[p], de[p] + 1].filter(t => t > 0 && t < sp.shots.length && ini[t] !== p).map(t => h`<button class="b p" data-act="mueveInicio" data-v="${t}">La toma ${t + 1} empieza aquí</button>`)}</div>`}`;
}
function vCuadros(sp) {
  const T = tomasDe(P), w = sp.script_text.split(/\s+/).filter(Boolean), ini = inicios();
  return h`<div class="cuadros">${sp.shots.map((s, n) => h`<button class="cuadro" data-act="toma" data-v="${n}" aria-pressed="${n === S.toma}" aria-label="Toma ${n + 1}"><i style="--c:${s.marca_color || COLORES[n % 5]}"><img data-mini="${n}" src="${minis[n]?.u || ''}" alt="" ${si(!minis[n], 'hidden')}><b>${n + 1}</b>${T[n] && h`<s>${((T[n].b - T[n].a) / 30).toFixed(1)} s</s>`}</i><span>${ini.length ? w.slice(ini[n], ini[n + 1] ?? w.length).join(' ') : s.trigger_word || 'Inicio'}</span></button>`)}
    ${sp.shots.length < 10 && h`<button class="cuadro mas" data-act="agrega"><i>${i('mas')}</i><span>Otra toma</span></button>`}</div>`;
}
function vToma(sp) {
  const n = S.toma, s = sp.shots[n], c = D.catalog, k = `shots.${n}.`, carrera = esCarrera(sp);
  const pest = [['lugar','Lugar'], ['personaje','Personaje'], ['camara','Cámara y efectos'], ['objetos','Objetos'], ['texto','Texto grande']], v = pest.some(p => p[0] === S.pest) ? S.pest : 'lugar';
  const cuerpo = {
    lugar:() => h`${fichas(carrera ? 'Pista' : 'Escenario', 'scene', s.scene, escenasDe(sp))}${fichas('Acompañante', 'buddy', s.buddy, c.buddies)}`,
    personaje:() => h`${!carrera && fichas('Qué hace', 'action', s.action, c.actions)}${fichas('Cara', 'expr', s.expr, c.exprs)}<div class="fila"><span class="s mid">Tus colores, en todo el video</span>${[['shirt','Sudadera'],['pants','Pantalón'],['hair','Cabello'],['skin','Piel']].map(([q, t]) => h`<label class="fila s" style="gap:7px"><input type="color" data-k="hero.${q}" value="${sp.hero?.[q]}">${t}</label>`)}</div>`,
    camara:() => h`${!carrera && fichas('Cámara', 'camera', s.camera, c.cameras)}${n > 0 && fichas('Cómo entra', 'transition', s.transition, c.transitions)}${fichas('Efecto', 'effect', s.effect, c.effects)}`,
    objetos:() => h`<div><p class="s mid" style="margin-bottom:8px">Hasta 3 por toma</p><div class="fichas">${Object.entries(c.props).map(([p, t]) => h`<button class="ficha" data-act="prop" data-v="${p}" aria-pressed="${(s.props || []).includes(p)}">${V.m && h`<img src="${Vista.icono(p, sp.style)}" alt="">`}${t}</button>`)}</div></div>`,
    texto:() => h`<div class="g2">${campo('Texto grande', k + 'marca_text', s.marca_text, 'maxlength="24"')}${campo('Texto pequeño', k + 'marca_sub', s.marca_sub, 'maxlength="34"')}</div><div class="g2">${campo('Palabra con golpe de cámara', k + 'punch', s.punch, 'maxlength="30"')}${n > 0 && campo('La toma empieza al decir', k + 'trigger_word', s.trigger_word)}</div><div class="fila"><span class="s mid">Color</span>${COLORES.map(q => h`<button class="ficha" data-act="pon" data-k="marca_color" data-v="${q}" aria-pressed="${q === s.marca_color}" aria-label="Color ${q}" style="padding:0 9px"><u style="width:22px;height:22px;border-radius:7px;background:${q}"></u></button>`)}</div>`,
  }[v];
  return h`<div class="panel col"><div class="fila sp"><h2>Toma ${n + 1}</h2><div class="fila" style="gap:0"><button class="ic" data-act="mueve" data-v="${n}" data-d="-1" title="Cambiar con la anterior" aria-label="Cambiar con la anterior" ${si(!n, 'disabled')}>${i('izq')}</button><button class="ic" data-act="mueve" data-v="${n}" data-d="1" title="Cambiar con la siguiente" aria-label="Cambiar con la siguiente" ${si(n === sp.shots.length - 1, 'disabled')}>${i('der')}</button><button class="ic" data-act="quita" data-v="${n}" title="Quitar toma" aria-label="Quitar toma" ${si(sp.shots.length < 2, 'disabled')}>${i('x')}</button></div></div>
    <div class="pest" role="tablist">${pest.map(([q, t]) => h`<button role="tab" data-act="pest" data-v="${q}" aria-selected="${q === v}">${t}</button>`)}</div>${cuerpo()}</div>`;
}
function vFormato(sp) {
  const c = D.catalog.zaci, f = formatoDe(sp.style), ops = c.bank.filter(e => f.tipos.includes(e.tipo)), quees = sp.style === 'maya_chat' ? 'Mensajes' : f.tipos[0] === 'frase' ? 'Frases' : 'Palabras';
  return h`<div class="panel col"><div class="fila sp"><h2>${quees}</h2><button class="b p" data-act="masItem" ${si(sp.items.length >= f.max, 'disabled')}>${i('mas')}Agregar</button></div>
    ${sp.items.map((m, n) => h`<div class="item"><b>${sp.style === 'maya_top' ? sp.items.length - n : n + 1}</b><select data-item="${n}" aria-label="Entrada ${n + 1}">${(ops.some(e => e.maya === m) ? ops : [enBanco(m), ...ops].filter(Boolean)).map(e => h`<option value="${e.maya}" ${si(e.maya === m, 'selected')}>${e.emoji} ${e.maya} · ${e.es}</option>`)}</select><span class="fila" style="gap:0;flex-wrap:nowrap"><button class="ic" data-act="mueveItem" data-v="${n}" data-d="-1" aria-label="Subir entrada ${n + 1}" ${si(!n, 'disabled')}>${i('up')}</button><button class="ic" data-act="mueveItem" data-v="${n}" data-d="1" aria-label="Bajar entrada ${n + 1}" ${si(n === sp.items.length - 1, 'disabled')}>${i('down')}</button><button class="ic" data-act="quitaItem" data-v="${n}" aria-label="Quitar entrada ${n + 1}" ${si(sp.items.length <= f.min, 'disabled')}>${i('x')}</button></span></div>`)}
    <p class="s mid">Solo sale maya verificado con el manual de la UNAM y otras fuentes. Para sumar palabras, edita maya_banco.json.</p></div>
  <div class="panel col"><h2>Gancho y cierre</h2><div class="g2">${campo('Título en pantalla', 'hook_title', sp.hook_title, 'maxlength="18"')}${campo('Subtítulo', 'hook_subtitle', sp.hook_subtitle, 'maxlength="28"')}</div>${campo('Lo primero que dice el narrador', 'hook', sp.hook, 'maxlength="110"')}${campo('Pregunta final', 'closing', sp.closing, 'maxlength="70"')}</div>
  <div class="panel col"><h2>Escenario</h2>${fichas('Mundo', 'world', sp.world, Object.fromEntries(Object.entries(c.worlds).map(([k, w]) => [k, w.name])))}${fichas('Lugar', 'scene', sp.scene, c.worlds[sp.world].scenes)}${fichas('Personaje', 'hero', sp.hero, c.cast)}</div>`;
}
function vElenco(sp) {
  const dudas = [sp.maya_phrase, sp.maya_reply].filter(t => !enBanco(t));
  return h`<div class="panel col"><h2>Frase y gancho</h2><div class="g3">${campo('Título gancho', 'hook_title', sp.hook_title)}${campo('Subtítulo', 'hook_subtitle', sp.hook_subtitle)}${sel('Escenario', 'scene_bg', sp.scene_bg, FONDOS)}</div><div class="g2">${campo('Frase en maya', 'maya_phrase', sp.maya_phrase)}${campo('Significado', 'maya_meaning', sp.maya_meaning)}${campo('Respuesta en maya', 'maya_reply', sp.maya_reply)}${campo('Texto escrito en la app', 'spanish_input', sp.spanish_input)}</div>${dudas.length ? h`<div class="aviso s">${dudas.join(' y ')}: no está en el banco verificado. Confírmalo con un hablante antes de publicar.</div>` : h`<p class="s fila" style="color:var(--bien)">${i('ok')}La frase y la respuesta están en el banco verificado</p>`}</div>
  <div class="panel col"><h2>Diálogos</h2>${Object.keys(LINEAS).filter(k => sp.lines?.[k]).map(k => h`<label class="linea"><span class="s mid">${LINEAS[k]}</span><input data-linea="${k}" value="${sp.lines[k].text}"></label>`)}</div>`;
}
const resumen = sp => [esFormato(sp) ? formatoDe(sp.style).name : zaci() ? 'Elenco animado' : `${estiloDe(sp.style).name} · ${sp.shots.length} tomas`, P?.total && `${P.con_voz ? '' : 'unos '}${Math.round(P.total / 30)} segundos`].filter(Boolean).join(' · ');
function botonVoz(sp) {
  if (zaci() && !esFormato(sp)) return '';
  const j = S.job, graba = corre() && j.kind.startsWith('voz'), mia = !zaci() && (sp.voice || 'propia') === 'propia';
  if (graba) return h`<button class="b llena" id="bvoz" data-act="cancela"><u style="width:${Math.round((j.progress || 0) * 100)}%"></u>${gira}<span>${D.voz.estado === 'listo' || !mia ? 'Grabando' : 'Despertando tu voz'} · cancelar</span></button>`;
  return P?.con_voz ? h`<span class="b" style="background:none;box-shadow:none;color:var(--bien)">${i('ok')}Voz grabada</span>` : h`<button class="b" data-act="graba" ${si(S.espera || corre(), 'disabled')}>${carga('graba', 'mic', mia ? 'Oírlo con mi voz' : 'Grabar la voz', 'Un momento…')}</button>`;
}
function vGuion() {
  const sp = spec(); if (!sp) { S.paso = 1; return vIdea(); }
  const ff = esFormato(sp), z = zaci(); if (!z) { sp.shots ||= [{}]; S.toma = Math.min(S.toma, sp.shots.length - 1); }
  return h`<div>${ruta()}<input class="titulo" data-k="${z ? 'hook_title' : 'title'}" value="${z ? sp.hook_title : sp.title}" aria-label="Título de trabajo"><p class="mid" id="resumen" style="margin-top:6px">${resumen(sp)}</p></div>
  <div class="col" style="gap:20px;margin-top:20px">${ff ? vFormato(sp) : z ? vElenco(sp) : h`<div class="panel col"><div class="fila sp"><h2>Lo que se dice</h2><div class="fila"><select data-k="voice" aria-label="Voz" style="width:auto">${Object.entries(VOCES).map(([a, b]) => h`<option value="${a}" ${si(a === (sp.voice || 'propia'), 'selected')}>${b}</option>`)}</select><select data-k="animo" aria-label="Música" style="width:auto">${Object.entries(D.catalog.moods).map(([a, b]) => h`<option value="${a}" ${si(a === sp.animo, 'selected')}>♪ ${b}</option>`)}</select><button class="b p" data-act="texto">${i(S.texto ? 'ok' : 'lapiz')}${S.texto ? 'Listo' : 'Editar texto'}</button></div></div>
      ${S.texto ? h`<textarea data-k="script_text" id="guion" rows="6" style="font-size:18px">${sp.script_text}</textarea>` : vPalabras(sp)}</div>
    <div><div id="cuadros">${vCuadros(sp)}</div></div>${vToma(sp)}`}
  <details><summary>Editar como JSON</summary><textarea class="codigo" id="json" rows="14" spellcheck="false">${JSON.stringify(sp, null, 2)}</textarea><button class="b p" data-act="json" style="margin-top:10px">Aplicar JSON</button></details>
  <div class="pie"><button class="b" data-act="guion" ${si(S.espera || corre(), 'disabled')}>${carga('guion', 're', 'Otra versión', 'Escribiendo…')}</button><div class="fila">${botonVoz(sp)}<button class="b si" style="padding:0 26px" data-act="render" ${si(S.espera || corre(), 'disabled')}>${carga('render', 'film', 'Crear video', 'Arrancando…')}</button></div></div></div>`;
}
/** cambia solo lo que depende del plan, sin tocar el campo donde se está escribiendo */
function detalles() { const sp = spec(); if ($('#resumen')) $('#resumen').textContent = resumen(sp); if ($('#cuadros') && !zaci()) $('#cuadros').innerHTML = val(vCuadros(sp)); if ($('#json') && document.activeElement !== $('#json')) $('#json').value = JSON.stringify(sp, null, 2); }

function kitHTML(k, path) {
  if (!k) return h`<div class="panel vacio"><p>Este video todavía no tiene título ni hashtags.</p><button class="b si" data-act="kit" data-p="${path}" ${si(S.espera, 'disabled')}>${carga('kit', 'idea', 'Crear título y hashtags', 'Analizando…')}</button></div>`;
  const c = (t, cls = '') => h`<div class="campo ${cls}"><div>${t}</div><button class="ic" data-act="copia" data-v="${t}" aria-label="Copiar" title="Copiar">${i('copy')}</button></div>`;
  const tags = k.hashtags.map(t => '#' + t.tag).join(' '), medidos = k.hashtags.filter(t => t.measured && t.tag !== 'shorts').length;
  return h`<div class="col">${k.warning && h`<div class="aviso s">${k.warning}</div>`}${c(k.title_with_tags, 't')}
  <div class="fila"><button class="b si" data-act="copia" data-v="${[k.title_with_tags, k.description, tags].filter(Boolean).join('\n\n')}">${i('copy')}Copiar todo</button><button class="b" data-act="copia" data-v="${tags}">${i('copy')}Solo hashtags</button><button class="b" data-act="kit" data-p="${path}" ${si(S.espera, 'disabled')}>${carga('kit', 're', 'Otra opción', 'Analizando…')}</button></div>
  ${k.alternatives.length > 0 && h`<h3 style="margin-top:8px">Otros títulos</h3>${k.alternatives.map(t => c(t))}`}${k.description && h`<h3 style="margin-top:8px">Descripción</h3>${c(k.description)}`}
  <h3 style="margin-top:8px">Hashtags</h3><div class="tags">${k.hashtags.map(t => h`<button class="tag" data-act="copia" data-v="#${t.tag}"><b>#${t.tag}</b><span class="s mid">${t.tag === 'shorts' ? 'Formato' : t.measured ? `${nf.format(t.median_vpd)} vistas/día` : 'Del tema'}</span></button>`)}</div>
  <p class="s mid">${k.why} ${medidos ? `Las cifras son la mediana de vistas por día entre ${k.analyzed_videos} videos analizados; orientan, no garantizan resultados.` : `Ningún hashtag medido encajó con este tema (${k.analyzed_videos} videos revisados).`}</p></div>`;
}
const baja = (p, t, cls = '') => h`<a class="b ${cls}" href="${src(p)}" download="${p.split(/[\\/]/).pop()}">${i('dl')}${t}</a>`;
const acciones = v => h`<div class="fila">${baja(v.path, 'Descargar')}<button class="b" data-act="carpeta" data-p="${v.path}">${i('dir')}Abrir carpeta</button>${v.clean_path && baja(v.clean_path, 'Sin subtítulos')}</div>`;

function vVideo() {
  const j = S.job; if (!hayVideo()) { S.paso = spec() ? 2 : 1; return S.paso === 2 ? vGuion() : vIdea(); }
  const log = h`<details id="det"><summary>Detalles técnicos</summary><pre id="log">${j.logs.slice(-200).join('\n')}</pre></details>`;
  if (j.status === 'error') return h`<div>${ruta()}<h1>No se pudo terminar</h1></div><div class="col" style="margin-top:22px"><div class="aviso">${j.error}</div><div class="fila"><button class="b si" data-act="render" ${si(!spec(), 'disabled')}>${i('re')}Intentar otra vez</button><button class="b" data-act="paso" data-v="2" ${si(!spec(), 'disabled')}>${i('back')}Volver al guion</button></div>${log}</div>`;
  if (j.output_path) return h`<div>${ruta()}<h1 class="sello">¡Quedó!</h1><p class="mid" style="margin:8px 0 20px">${j.title}</p>${acciones(D.videos.find(x => x.path === j.output_path) || {path:j.output_path})}</div><div style="margin-top:26px">${corre() ? h`<div class="panel vacio">${gira}<p>Buscando el título y los hashtags en tus videos analizados…</p></div>` : kitHTML(j.kit, j.output_path)}</div><div style="margin-top:26px"><button class="b m" data-act="otro">${i('mas')}Hacer otro short</button></div>`;
  return h`<div>${ruta()}<p class="mid">${j.title}</p><div class="pct"><span id="pct">0</span><small>%</small></div></div>
  <ol class="via" id="via">${(RUTAS[j.kind] || []).map(([t]) => h`<li><u></u><b></b>${t}</li>`)}</ol><div><h2 id="frase"></h2><p class="mid" id="falta" style="margin:8px 0 22px"></p><div class="fila"><button class="b" data-act="cancela">${i('x')}Cancelar</button></div><div style="margin-top:18px">${log}</div></div>`;
}
// el número sube de forma continua entre una consulta y otra
let meta = 0, enseñado = 0, contando = false;
function cuenta() { contando = !!$('#pct'); if (!contando) return; enseñado += (meta - enseñado) * .06; $('#pct').textContent = Math.floor(enseñado + .02); requestAnimationFrame(cuenta); }
let pasoVisto = 0;
function avance(j) {
  if (!$('#pct')) return; const r = RUTAS[j.kind], n = Math.max(1, j.step_n), pose = r[n - 1]?.[1] || 'dibuja', fr = FRASES[r[n - 1]?.[2] || pose]; meta = (j.progress || 0) * 100; if (!contando) cuenta();
  $$('#via li').forEach((li, k) => { const e = k < n - 1 ? 'ya' : k === n - 1 ? 'va' : ''; if (li.className !== e) { li.className = e; $('b', li).innerHTML = e === 'ya' ? val(i('ok')) : ''; } $('u', li).style.width = e === 'ya' ? '100%' : '0'; });
  $('#frase').textContent = j.cancelando ? 'Cancelando…' : pose === 'voz' && !zaci() && D.voz.estado !== 'listo' && D.voz.instalado ? 'Despertando tu voz. Solo pasa la primera vez…' : fr[Math.floor(j.elapsed / 7) % fr.length];
  $('#falta').textContent = j.restan > 90 ? `Faltan unos ${Math.round(j.restan / 60)} min. Puedes seguir usando el Studio.` : j.restan > 8 ? `Faltan unos ${Math.ceil(j.restan / 5) * 5} segundos` : 'Ya casi…';
  if (pasoVisto && n > pasoVisto) Son.paso(); pasoVisto = n;
  const l = $('#log'); if ($('#det')?.open) { const abajo = l.scrollTop + l.clientHeight >= l.scrollHeight - 30; l.textContent = j.logs.slice(-200).join('\n'); if (abajo) l.scrollTop = 1e9; }
  if (j.con_voz) { if (V.modo !== 'guion') { bosqueja(0, {ir:0, tocar:true}); nota('Así va a quedar. Toca ▶ para oírlo mientras termino el archivo.'); } } else if (V.pose !== pose || V.modo !== 'escenario') { V.escenario(pose); nota(''); }
}

function vLib() {
  const q = S.busca.toLowerCase(), l = D.videos.filter(v => (S.filtro === 'todos' || v.channel === S.filtro) && (!q || `${v.title} ${v.style || ''}`.toLowerCase().includes(q))), v = S.ver && D.videos.find(x => x.path === S.ver);
  if (v) return h`<div><button class="b p" data-act="cierraVideo" style="margin-bottom:20px">${i('back')}Biblioteca</button><h1>${v.title}</h1><p class="mid" style="margin:10px 0 20px">${[v.style, new Date(v.mtime * 1000).toLocaleDateString('es-MX', {day:'numeric', month:'long'}), `${v.size_mb} MB`].filter(Boolean).join(' · ')}</p>${acciones(v)}</div><div id="kit" style="margin-top:26px">${S.kit === undefined ? h`<div class="vacio">${gira}</div>` : kitHTML(S.kit, v.path)}</div>`;
  return h`<div class="fila sp" style="margin-bottom:26px"><h1>Biblioteca</h1><div class="fila">${[['todos','Todos'],['justfilii','JustFilii'],['zacilingua','Zacilingua']].map(([k, t]) => h`<button class="ficha" data-act="filtro" data-v="${k}" aria-pressed="${S.filtro === k}">${t}</button>`)}<input id="busca" type="search" placeholder="Buscar" aria-label="Buscar video" value="${S.busca}" style="width:170px"></div></div>
  ${l.length ? h`<div class="vids">${l.map(v => h`<button class="vid" data-act="abre" data-p="${v.path}"><i><img loading="lazy" src="${src(v.path, 'thumb')}" alt=""></i><b>${v.title}</b><span class="s mid">${v.style || (v.channel === 'justfilii' ? 'JustFilii' : 'Zacilingua')} · ${new Date(v.mtime * 1000).toLocaleDateString('es-MX', {day:'numeric', month:'short'})}</span></button>`)}</div>`
  : h`<div class="panel vacio"><p>${D.videos.length ? 'Ningún video coincide con la búsqueda.' : 'Aquí aparecerán los videos que hagas.'}</p><button class="b si" data-act="ir" data-v="crear">Hacer un short</button></div>`}`;
}
function vTrend() {
  const hs = [...D.hashtags[S.canal]].sort((a, b) => b.median_vpd - a.median_vpd), max = Math.max(1, ...hs.map(x => x.median_vpd)), cats = [...new Set(D.top_rules.map(r => r.category))], rs = D.top_rules.filter(r => !S.cat || r.category === S.cat), j = S.job?.kind === 'analyze' && S.job;
  return h`<div class="fila sp" style="margin-bottom:22px"><h1>Lo que está funcionando</h1><div class="fila"><button class="b" data-act="analiza" data-v="1" ${si(corre(), 'disabled')}>Analizar pendientes</button><button class="b si" data-act="analiza" data-v="" ${si(corre(), 'disabled')}>${i('re')}Buscar virales nuevos</button></div></div>
  <div class="cifras" style="margin-bottom:26px">${[[D.total_videos,'videos guardados'],[D.total_analyzed,'analizados con IA'],[D.total_rules,'reglas aprendidas']].map(([n, t]) => h`<div><b class="cifra">${n}</b><span class="mid">${t}</span></div>`)}</div>
  ${j && h`<div class="panel col" style="margin-bottom:22px"><div class="fila sp"><b>${corre() ? 'Analizando…' : j.status === 'done' ? 'Análisis terminado' : 'El análisis falló'}</b><span class="s mid">${mmss(j.elapsed)}</span></div>${corre() && h`<div class="lento"><i></i></div>`}<p class="s mid">${j.error || j.logs.at(-1)}</p></div>`}
  <div class="trend"><div class="panel"><h2>Hashtags para ${zaci() ? 'Zacilingua' : 'JustFilii'}</h2><p class="s mid" style="margin:6px 0 12px">Mediana de vistas por día de los videos que los usan</p>${hs.length ? hs.map(x => h`<div class="hb" title="${x.videos} videos"><b>#${x.tag}</b><u><i style="width:${Math.max(1.5, x.median_vpd / max * 100)}%"></i></u><span>${nf.format(x.median_vpd)}<small class="mid" style="display:block;font-size:12.5px">${x.videos} videos</small></span></div>`) : h`<p class="mid">Busca virales nuevos para medir hashtags.</p>`}</div>
  <div class="panel"><h2>Reglas con más peso</h2><div class="fichas" style="margin:14px 0">${['', ...cats].map(c => h`<button class="ficha" data-act="cat" data-v="${c}" aria-pressed="${S.cat === c}">${c || 'Todas'}</button>`)}</div>${rs.map(r => h`<div class="regla"><div>${r.rule}<br><span class="s mid">${r.category}</span></div><span class="s mid">${r.frequency === 1 ? '1 viral' : `${r.frequency} virales`}</span></div>`)}</div></div>`;
}

function pinta() {
  if (!D) return;
  pintaBarra(); const m = $('#main'), foco = document.activeElement, k = foco?.id || null, dk = foco?.dataset?.k, act = foco?.dataset?.act, av = foco?.dataset?.v, ini = foco?.selectionStart, json = $('#json')?.closest('details').open, donde = [S.vista, S.paso, S.canal, S.ver, S.vista === 'crear' && S.paso === 3 && (S.job?.output_path || S.job?.status)].join();
  $('.cuerpo').classList.toggle('ancho', S.vista === 'trend' || (S.vista === 'lib' && !S.ver));
  m.innerHTML = val(S.vista === 'lib' ? vLib() : S.vista === 'trend' ? vTrend() : S.paso === 3 ? vVideo() : S.paso === 2 ? vGuion() : vIdea());
  if (json && $('#json')) $('#json').closest('details').open = true;
  if (donde !== antes) { antes = donde; m.classList.remove('entra'); void m.offsetWidth; m.classList.add('entra'); scrollTo(0, 0); lado(); }
  const f = k && k !== 'main' ? document.getElementById(k) : dk && !act ? $(`#main [data-k="${CSS.escape(dk)}"]`) : act && m.contains(foco) === false ? $$(`#main [data-act="${act}"]`).find(b => b.dataset.v === av && (!dk || b.dataset.k === dk)) : null;
  if (f && document.activeElement !== f) { f.focus({preventScroll:true}); if (ini != null && f.setSelectionRange && f.type !== 'color') try { f.setSelectionRange(ini, ini); } catch {} }
  $('.est[aria-pressed=true] video')?.play().catch(() => {}); if (S.vista === 'crear' && S.paso === 3 && corre()) avance(S.job);
}
/** qué enseña el teléfono en cada momento */
function lado() {
  if (S.vista === 'trend' || (S.vista === 'lib' && !S.ver)) return V.pausa();
  if (S.vista === 'lib') { V.video(S.ver); return nota(''); }
  if (S.paso === 1) { V.escenario(S.espera === 'guion' || S.espera === 'ideas' ? 'piensa' : 'hola'); return notaIdea(); }
  if (S.paso === 2) return bosqueja(0, {ir:0});
  const j = S.job; if (j?.output_path) { V.video(j.output_path); nota(''); } else if (j?.status === 'error') { V.escenario('mal'); nota(''); }
}
const notaIdea = () => nota((zaci() ? formatoDe(S.formato) : estiloDe(S.estilo)).desc);

// ---------- celebración: cubitos de colores
function fiesta() {
  Son.listo(); if (matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  const c = $('#fiesta'), g = c.getContext('2d'), W = c.width = innerWidth, H = c.height = innerHeight, col = ['#ffd23f','#8256f2','#ff5e57','#5ef2ff','#7cff6b','#fff'], T = performance.now();
  const p = Array.from({length:170}, (_, n) => ({x:n % 2 ? -10 : W + 10, y:H * (.55 + Math.random() * .3), vx:(n % 2 ? 1 : -1) * (4 + Math.random() * 15), vy:-(9 + Math.random() * 17), s:7 + Math.random() * 13, r:Math.random() * 6, w:(Math.random() - .5) * .3, c:col[n % 6]}));
  (function paso(t) { g.clearRect(0, 0, W, H); if (t - T > 3600) return; for (const q of p) { q.vy += .42; q.vx *= .985; q.x += q.vx; q.y += q.vy; q.r += q.w; g.save(); g.translate(q.x, q.y); g.rotate(q.r); g.fillStyle = q.c; g.fillRect(-q.s / 2, -q.s / 2, q.s, q.s); g.fillStyle = '#0002'; g.fillRect(-q.s / 2, q.s * .18, q.s, q.s * .32); g.restore(); } requestAnimationFrame(paso); })(T);
}

// ---------- datos y procesos
async function estado() { D = await api('/api/state'); setTimeout(vigilaVoz); if (!S.job && D.job) S.job = D.job; }
function sigue(id) {
  clearTimeout(reloj); pasoVisto = 0; let sacado = false;
  const tick = async () => {
    try {
      const j = await api('/api/jobs/' + id), cancelando = S.job?.cancelando; S.job = {...j, cancelando};
      const enVivo = S.vista === 'crear' && S.paso === 3 && j.kind.startsWith('render');
      if (j.output_path && !sacado) { sacado = true; await estado(); if (enVivo) { visto = id; pinta(); fiesta(); V.tope(); } else { Son.listo(); aviso('Tu video está listo'); } }
      if (j.status !== 'running') {
        V.tope(); if (!sacado) await estado(); const voz = j.kind.startsWith('voz');
        if (j.status === 'cancelled') { aviso('Cancelado'); if (enVivo) S.paso = 2; }
        else if (j.status === 'error') { if (enVivo) Son.mal(); else aviso(j.error, true); }
        else if (voz) { Son.paso(); if (S.vista === 'crear' && S.paso === 2) bosqueja(0, {ir:0, tocar:'oir'}); } else if (j.kind === 'analyze') { Son.listo(); aviso('Análisis terminado'); }
        return pinta();
      }
      if (j.kind.startsWith('voz') && $('#bvoz')) $('#bvoz u').style.width = `${Math.round(j.progress * 100)}%`; else if (j.kind === 'analyze' && S.vista === 'trend' && !S.espera) pinta(); else if (enVivo && !j.output_path) avance(j);
      pintaTarea();
    } catch (e) { if (/no encontrado/i.test(e.message)) { S.job = null; return pinta(); } }
    reloj = setTimeout(tick, 650);
  };
  tick();
}
V.tope = () => { if (V.m) V.m.tope = 60; };
let vigilando = false;
async function vigilaVoz() { if (vigilando) return; vigilando = true; while (D.voz.estado !== 'listo' && D.voz.estado !== 'error') { await new Promise(r => setTimeout(r, 2500)); try { const v = (await api('/api/voz')).voz, antes = D.voz.estado; D.voz = v; pintaVoz(); if (v.estado === 'listo' && antes !== 'listo') Son.paso(); } catch { break; } } vigilando = false; }

const pon = (o, ruta, v) => { const ks = ruta.split('.'), u = ks.pop(); ks.reduce((a, k) => a[k] ||= {}, o)[u] = v; };
const cambia = (toma = S.toma, ms) => { guarda(); pinta(); bosqueja(ms, zaci() ? {tocar:true} : {toma}); };
async function pideGuion(estilo, local) {
  const canal = S.canal, r = await api('/api/generate-spec', {channel:canal, topic:S.temas[canal] || null, style:estilo, local:!!local});
  S.specs[canal] = r.spec; S.toma = 0; S.pal = -1; S.texto = false; S.paso = 2; P = null; minis = {}; antes = ''; guarda(); Son.pasa(); if (r.notice) aviso(r.notice, true);
}
let frases;
function hablaMientras(k) { let n = 0; clearInterval(frases); const f = () => S.espera ? nota(FRASES[k][n++ % FRASES[k].length]) : clearInterval(frases); f(); frases = setInterval(f, 4200); }
const ACT = {
  ir: v => { if (S.vista === v && !S.ver) return; S.vista = v; S.ver = null; Son.pasa(); if (corre() === false && S.job) visto = S.job.job_id; pinta(); },
  canal: v => { if (S.espera || S.canal === v) return; S.canal = v; S.ideas = null; P = null; minis = {}; S.pal = -1; if (S.vista === 'crear' && S.paso < 3) S.paso = 1; Son.pasa(); guarda(); pinta(); },
  paso: v => { if (S.paso === +v) return; S.paso = +v; Son.pasa(); pinta(); }, otro: () => { visto = S.job?.job_id; S.temas[S.canal] = ''; S.ideas = null; S.paso = 1; Son.pasa(); guarda(); pinta(); },
  verJob: () => { if (S.job.kind === 'analyze') S.vista = 'trend'; else { S.vista = 'crear'; S.paso = 3; } visto = S.job.job_id; S.ver = null; antes = ''; pinta(); },
  mudo: () => { Son.alterna(); pintaBarra(); }, toca: () => V.alterna(), pest: v => { S.pest = v; Son.clic(); pinta(); },
  voz: async () => { if (D.voz.estado === 'listo') return aviso(`Usando «${D.voz.perfil}». No hace falta abrir VoiceStudio.`); if (D.voz.estado === 'error') aviso(D.voz.detalle, true); D.voz = (await api('/api/voz', {})).voz; pintaVoz(); vigilaVoz(); },
  cerrar: async (_, b) => { if (corre() && !b.dataset.ya) { b.dataset.ya = 1; setTimeout(() => delete b.dataset.ya, 4000); return aviso('Hay un video en proceso. Toca otra vez para cerrar de todos modos.', true); }
    cerrando = true; await api('/api/cerrar', {}); V.pausa(); $('#fin').hidden = false; $('#fin').innerHTML = val(h`<h1>¡Nos vemos!</h1><p class="mid">El Studio y tu voz quedaron apagados. Ya puedes cerrar esta ventana.</p>`); setTimeout(() => close(), 900); },
  estilo: v => { S.estilo = v; Son.elige(); guarda(); pinta(); V.escenario('hola'); notaIdea(); }, formato: v => { S.formato = v; Son.elige(); guarda(); pinta(); V.escenario('hola'); notaIdea(); },
  azar: () => conEspera('azar', () => pideGuion(S.formato, true)),
  ideas: () => { V.escenario('piensa'); setTimeout(hablaMientras, 0, 'guion'); return conEspera('ideas', async () => { S.ideas = (await api('/api/generate-ideas', {channel:S.canal, topic:S.temas[S.canal] || null})).ideas || []; Son.paso(); }).then(() => { if (S.paso === 1) { V.escenario('hola'); notaIdea(); } }); },
  idea: v => { S.temas[S.canal] = S.ideas[v].title; guarda(); ACT.guion(); },
  guion: () => { Son.pasa(); V.escenario('piensa'); setTimeout(hablaMientras, 0, 'guion'); const p2 = S.paso === 2; return conEspera('guion', () => pideGuion(p2 && spec()?.style || (zaci() ? S.formato : S.estilo))).then(() => { if (S.paso === 1) { V.escenario('mal'); notaIdea(); } else if (p2 && V.modo === 'escenario') bosqueja(0); }); },
  toma: v => { S.toma = +v; S.pal = -1; Son.elige(); pinta(); const t = P?.vivo && tomasDe(P)[v]; if (t) { V.m.rango = [t.a, t.b]; V.m.ir(t.a); V.m.tocar(false); mandos(); notaGuion(); } },
  pal: v => { S.pal = S.pal === +v ? -1 : +v; Son.clic(); const f = P?.palabras?.[v]; if (f != null) { const n = tomasDe(P).findIndex(t => f < t.b - 1); if (n >= 0) S.toma = n; if (V.modo === 'guion') { V.m.pausar(); V.ir((f + 6) / 30); mandos(); } } pinta(); },
  corta: () => { const sp = spec(), n = S.toma, w = sp.script_text.split(/\s+/).filter(Boolean), cam = Object.keys(D.catalog.cameras).filter(c => c !== sp.shots[n].camera && c !== sp.shots[n + 1]?.camera); sp.shots.splice(n + 1, 0, {...structuredClone(sp.shots[n]), trigger_word:limpia(w[S.pal]), n_palabra:S.pal, marca_text:'', marca_sub:'', punch:'', transition:'corte', effect:'ninguno', camera:cam[Math.floor(Math.random() * cam.length)], marca_color:COLORES[(n + 1) % 5]}); S.toma = n + 1; S.pal = -1; minis = {}; Son.elige(); cambia(S.toma, 0); },
  mueveInicio: v => { const sp = spec(), w = sp.script_text.split(/\s+/).filter(Boolean); Object.assign(sp.shots[v], {trigger_word:limpia(w[S.pal]), n_palabra:S.pal}); S.toma = +v; S.pal = -1; Son.elige(); cambia(S.toma, 0); },
  texto: () => { S.texto = !S.texto; S.pal = -1; Son.clic(); pinta(); if (S.texto) $('#guion').focus(); else bosqueja(0); },
  pon: (v, b) => { Son.elige(); const sp = spec(); if (!zaci()) { sp.shots[S.toma][b.dataset.k] = v; return cambia(); } sp[b.dataset.k] = v; if (b.dataset.k === 'world') { const l = D.catalog.zaci.worlds[v].scenes; if (!l[sp.scene]) sp.scene = ['plaza', 'piramide'].find(x => l[x]); } cambia(); },
  prop: v => { const s = spec().shots[S.toma], p = s.props ||= [], n = p.indexOf(v); if (n >= 0) p.splice(n, 1); else if (p.length >= 3) return aviso('Máximo 3 objetos por toma', true); else p.push(v); Son.elige(); cambia(); },
  mueve: (v, b) => { const a = spec().shots, x = a[v], d = +v + +b.dataset.d, y = a[d]; [x.trigger_word, y.trigger_word] = [y.trigger_word, x.trigger_word]; [x.n_palabra, y.n_palabra] = [y.n_palabra, x.n_palabra]; [a[v], a[d]] = [y, x]; S.toma = d; minis = {}; Son.clic(); cambia(); },
  quita: v => { const a = spec().shots; a.splice(+v, 1); if (+v === 0) Object.assign(a[0], {trigger_word:'', n_palabra:null}); S.toma = Math.max(0, +v - 1); minis = {}; Son.clic(); cambia(); },
  agrega: () => { const T = tomasDe(P), ini = inicios(); if (!T.length) return; let n = 0; T.forEach((t, k) => { if (t.b - t.a > T[n].b - T[n].a) n = k; }); S.toma = n; const fin = ini[n + 1] ?? P.palabras.length; if (fin - ini[n] < 2) return aviso('Las tomas ya son muy cortas para partirlas', true); S.pal = Math.floor((ini[n] + fin) / 2); ACT.corta(); },
  masItem: () => { const sp = spec(), f = formatoDe(sp.style), usados = sp.items.map(m => enBanco(m)?.es), e = D.catalog.zaci.bank.find(x => f.tipos.includes(x.tipo) && !usados.includes(x.es)); if (e) sp.items.push(e.maya); Son.elige(); cambia(); },
  quitaItem: v => { spec().items.splice(+v, 1); Son.clic(); cambia(); }, mueveItem: (v, b) => { const a = spec().items, d = +v + +b.dataset.d; [a[v], a[d]] = [a[d], a[v]]; Son.clic(); cambia(); },
  json: () => { let x; try { x = JSON.parse($('#json').value); } catch (e) { const l = /line (\d+)/.exec(e.message)?.[1]; return aviso(`${l ? `Revisa la línea ${l}` : 'Revisa el JSON'}: falta o sobra una coma, una comilla o una llave.`, true); }
    if (!x || typeof x !== 'object' || Array.isArray(x)) return aviso('El guion debe empezar con { y terminar con }.', true); S.specs[S.canal] = x; minis = {}; cambia(0, 0); aviso('Guion actualizado'); },
  graba: () => conEspera('graba', () => arranca(true)),
  render: () => { Son.pasa(); return conEspera('render', async () => { V.pausa(); await arranca(false); enseñado = 0; S.paso = 3; }); },
  cancela: async () => { if (S.job) S.job.cancelando = true; aviso('Cancelando…'); await api('/api/cancelar', {}); },
  analiza: async v => { try { const {job_id} = await api('/api/run-analyze', {only_analyze:!!v}); S.job = await api('/api/jobs/' + job_id); pinta(); sigue(job_id); } catch (e) { aviso(e.message, true); } },
  copia: async v => { try { await navigator.clipboard.writeText(v); Son.elige(); aviso('Copiado'); } catch { aviso('El navegador no permitió copiar', true); } },
  carpeta: async (_, b) => { try { await api('/api/reveal', {path:b.dataset.p}); } catch (e) { aviso(e.message, true); } },
  kit: (_, b) => conEspera('kit', async () => { const p = b.dataset.p, {kit} = await api('/api/kit', {path:p}); if (S.job?.output_path === p) S.job.kit = kit; if (S.ver === p) S.kit = kit; Son.paso(); }),
  filtro: v => { S.filtro = v; Son.clic(); pinta(); }, cat: v => { S.cat = v; Son.clic(); pinta(); },
  abre: async (_, b) => { const p = S.ver = b.dataset.p; S.kit = undefined; Son.pasa(); pinta(); V.video(p, true); try { const {kit} = await api(src(p, 'kit')); if (S.ver === p) { S.kit = kit; pinta(); } } catch (e) { aviso(e.message, true); } },
  cierraVideo: () => { S.ver = null; Son.clic(); pinta(); },
};
async function arranca(soloVoz) { const {job_id} = await api('/api/render-video', {channel:S.canal, spec:spec(), solo_voz:soloVoz}); S.job = await api('/api/jobs/' + job_id); sigue(job_id); }

document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) Promise.resolve(ACT[b.dataset.act]?.(b.dataset.v, b)).catch(x => aviso(x.message, true)); });
document.addEventListener('input', e => {
  const t = e.target, sp = spec();
  if (t.id === 'tema') { const vacio = !(S.temas[S.canal] || '').trim(); S.temas[S.canal] = t.value; guarda(); if (vacio !== !t.value.trim()) $('[data-act=guion]').firstChild.textContent = t.value.trim() ? 'Escribir guion' : 'Sorpréndeme'; if (V.pose !== 'escribe') V.escenario('escribe'); clearTimeout(t.pausa); t.pausa = setTimeout(() => { if (S.paso === 1 && !S.espera) V.escenario('hola'); }, 2600); }
  else if (t.id === 'busca') { S.busca = t.value; pinta(); }
  else if (t.dataset.item) { sp.items[+t.dataset.item] = t.value; Son.elige(); cambia(); }
  else if (t.dataset.linea) { const l = sp.lines[t.dataset.linea]; l.text = l.tts_text = t.value; guarda(); }
  else if (t.dataset.k) {
    pon(sp, t.dataset.k, t.value); if (/trigger_word$/.test(t.dataset.k)) sp.shots[S.toma].n_palabra = null; if (t.dataset.k === 'script_text') { sp.shots.forEach(s => { s.n_palabra = null; }); if (!t.value.trim()) return; }
    guarda(); if (t.dataset.k !== 'title') bosqueja(t.tagName === 'SELECT' ? 0 : 420, /^shots/.test(t.dataset.k) ? {toma:S.toma} : {tocar:zaci()});
  }
});
document.addEventListener('keydown', e => {
  if (e.target.id === 'tema' && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (!S.espera) ACT.guion(); }
  else if (e.target.id === 'tramos' && /^Arrow(Left|Right)$/.test(e.key)) { e.preventDefault(); V.ir(Math.max(0, V.t + (e.key === 'ArrowLeft' ? -1 : 1))); }
  else if (e.key === ' ' && !enCampo() && !e.target.closest('button,summary,a') && !$('#mandos').hidden) { e.preventDefault(); V.alterna(); }
});
const riel = $('#tramos'), jala = e => { const r = riel.getBoundingClientRect(); V.ir(Math.max(0, Math.min(.999, (e.clientX - r.left) / r.width)) * V.total); mandos(); };
riel.addEventListener('pointerdown', e => { riel.setPointerCapture(e.pointerId); riel.sonaba = V.toca; V.pausa(); jala(e); }); riel.addEventListener('pointermove', e => { if (riel.hasPointerCapture(e.pointerId)) jala(e); }); riel.addEventListener('pointerup', () => { if (riel.sonaba) V.alterna(); });
document.addEventListener('pointerover', e => { e.target.closest?.('.est')?.querySelector('video').play().catch(() => {}); });
document.addEventListener('pointerout', e => { const c = e.target.closest?.('.est'); if (c && !c.contains(e.relatedTarget) && c.getAttribute('aria-pressed') !== 'true') c.querySelector('video').pause(); });
$('#tel').addEventListener('click', e => { if (e.target.id !== 'toca' && !e.target.closest('#toca') && V.toca) V.alterna(); });
peli.addEventListener('ended', mandos); peli.addEventListener('loadedmetadata', cuadro); document.addEventListener('visibilitychange', () => { if (document.hidden && V.modo === 'escenario') V.m?.pausar(); else if (V.modo === 'escenario') V.m?.tocar(false); });

// esta conexión vive lo mismo que la ventana: cuando se cierra la última, el Studio se apaga solo
let cerrando = false; const vivo = new EventSource('/api/ventana');
vivo.onerror = () => setTimeout(() => { if (!cerrando && vivo.readyState !== EventSource.OPEN) caido(); }, 5000);

estado().then(() => {
  if (S.job) { const j = S.job; if (corre()) { if (j.kind.startsWith('render')) S.paso = 3; else if (j.kind.startsWith('voz') && spec()) S.paso = 2; } else visto = j.job_id; }
  pinta(); vigilaVoz(); if (corre()) sigue(S.job.job_id);
}).catch(e => { $('#main').innerHTML = val(h`<div class="vacio panel"><h2>No se pudo abrir el estudio</h2><p>${e.message}</p><button class="b si" onclick="location.reload()">Reintentar</button></div>`); });
}
