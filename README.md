# viral-video-analyzer

Analizador automático de **YouTube Shorts virales**. Encuentra los Shorts que están explotando en tu
nicho, los compara contra tus propios canales de referencia (`zacilingua` y `justfilii`) con un LLM y
acumula lo aprendido en un **playbook** de reglas que se refuerzan cada vez que aparecen en otro
video viral. Con ese playbook genera ganchos y guiones para tus próximos videos.

```
recolectar (yt-dlp) ─► métricas ─► SQLite ─► análisis LLM ─► playbook.json ─► guiones + reporte
```

## Qué hace

1. **Recolecta** Shorts del nicho (por hashtags y palabras clave) y los videos de tus canales de
   referencia de YouTube y TikTok con `yt-dlp`, sin API key. Opcionalmente usa la YouTube Data API v3.
2. **Calcula métricas**: vistas, likes, comentarios, duración, fecha, `engagement_rate` =
   (likes + comentarios) / vistas y `views_per_day`.
3. **Descarga subtítulos** (manuales o automáticos, prefiriendo la pista original). Si no hay,
   lo marca como `missing` y el análisis usa título y descripción.
4. **Compara** cada viral contra tus videos con OpenAI o Gemini (`prompts/analyze_video.md`) y
   obtiene un JSON estricto con gancho (0-3 s), estructura por bloques y ritmo, puntos clave,
   brechas y reglas accionables.
5. **Guarda el historial** en `data/db.sqlite` (videos, snapshots de métricas, análisis y corridas)
   y **actualiza `data/playbook.json`**: las reglas equivalentes se fusionan y suman frecuencia y
   prioridad.
6. **`next-video`** crea ganchos y guiones a partir de las reglas top (`prompts/apply_learnings.md`).
7. **`run-auto`** ejecuta todo el flujo y escribe un reporte Markdown en `reports/`. Incluye un
   workflow de GitHub Actions programado.

## Instalación

Requisitos: Python 3.10 o superior y Git.

```powershell
git clone https://github.com/<tu-usuario>/viral-video-analyzer.git
cd viral-video-analyzer
python -m venv .venv
.\.venv\Scripts\Activate.ps1          # Linux/macOS: source .venv/bin/activate
pip install -e ".[dev]"
copy .env.example .env                # Linux/macOS: cp .env.example .env
```

Edita `.env`:

| Variable | Descripción |
|---|---|
| `LLM_PROVIDER` | `gemini`, `openai` o `none` (solo recolecta y calcula métricas) |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | Clave y modelo de Gemini (por defecto `gemini-3.5-flash`) |
| `GEMINI_FALLBACK_MODELS` | Modelos que se prueban en orden si el principal agota su cuota diaria o está saturado |
| `OPENAI_API_KEY` / `OPENAI_MODEL` | Clave y modelo de OpenAI (por defecto `gpt-4.1-mini`) |
| `OPENAI_BASE_URL` | Opcional, para endpoints compatibles con OpenAI |
| `VVA_COLLECTOR` | `ytdlp` (por defecto) o `api` |
| `YOUTUBE_API_KEY` | Solo si `VVA_COLLECTOR=api` |
| `YTDLP_COOKIES_FILE` | Opcional: `cookies.txt` si YouTube pide verificación anti-bot |
| `VVA_MAX_ANALYSES` | Máximo de virales analizados por corrida (controla el costo) |
| `VVA_REFERENCE_SAMPLE` | Cuántos videos de referencia se envían al LLM como contexto |

Y ajusta `config/channels.yaml`: canales de referencia (YouTube o TikTok), `hashtags` y `keywords`
del nicho, y umbrales de "viral" (`min_views`, `min_views_per_day`, `max_age_days`,
`max_duration_seconds`).

> Los **hashtags** son la mejor fuente de virales: el feed `youtube.com/hashtag/<tag>/shorts` viene
> ordenado por popularidad. La búsqueda por `keywords` ordena por relevancia y suele traer videos
> viejos y con pocas vistas; úsala para temas muy específicos.

## Uso

Todos los comandos se ejecutan desde la raíz del proyecto (o con `--root <ruta>`).

```powershell
vva collect                      # recolecta nicho + referencias
vva collect --skip-niche         # solo tus canales
vva videos --source niche        # tabla de videos guardados
vva analyze --limit 5            # analiza con el LLM los virales pendientes
vva playbook --top 15            # reglas con más peso
vva playbook --category gancho
vva next-video --channel zacilingua --topic "saludos en maya" --ideas 3
vva report                       # reporte con los datos actuales
vva run-auto                     # todo el flujo de una vez
```

También funciona `python -m viral_video_analyzer <comando>`.

### Ejemplo de salida del playbook

```json
"mostrar el resultado final en el primer segundo": {
  "rule": "Mostrar el resultado final en el primer segundo",
  "category": "gancho",
  "frequency": 7,
  "priority_sum": 33,
  "avg_priority": 4.71,
  "score": 32.97,
  "video_ids": ["abc123", "..."],
  "examples": ["Abrir con la palabra en maya ya traducida en pantalla"]
}
```

`score = frequency × avg_priority`. Si una regla vuelve a aparecer en otro viral (aunque esté
redactada un poco distinto) se fusiona con la existente. El mismo video nunca suma dos veces.

### Salidas

| Ruta | Contenido |
|---|---|
| `data/db.sqlite` | Historial completo (no se sube a Git) |
| `data/playbook.json` | Memoria acumulativa de reglas (sí se sube a Git) |
| `data/outputs/next_video_*.md/.json` | Ganchos y guiones generados |
| `reports/report_*.md`, `reports/latest.md` | Reportes de cada corrida |

## Shorts Studio (interfaz local)

```powershell
vva studio            # o doble clic en INICIAR_STUDIO.bat
```

Se abre en su propia ventana (`http://127.0.0.1:8765`) y, al cerrarla, se apaga todo, incluida la voz. Tiene tres secciones:

- **Crear**: idea → guion → video. El corto se ve en vivo, con su música y efectos, mientras editas cada toma; al tocar
  una palabra puedes cortar ahí o mover dónde empieza una toma. Con «Oírlo con mi voz» se escucha antes de crear el archivo.
- **Biblioteca**: todos los videos generados, con reproductor, descarga y textos para publicar.
- **Tendencias**: hashtags con más vistas por día y reglas del playbook.

Los estilos de JustFilii y los formatos 3D de Zacilingua se dibujan a 60 cuadros por segundo. Cada corte y cada palabra fuerte lleva su golpe de cámara y su sonido, y la
música se compone para la duración y los cortes de ese guion (`studio/audio/`): no usa pistas ni efectos de terceros.
El motor 3D queda empaquetado en `ShortsStudio/.mundos` y se rehace solo cuando cambia su código.

### Estilos de JustFilii

| Estilo | Qué es |
|---|---|
| Mundo de cubos | Historia en un mundo de bloques pixelado (tipo Minecraft): 11 escenarios |
| Bloques de juguete | Muñecos de plástico en sets de colores (tipo Roblox): 11 escenarios |
| Parkour de cubos | El personaje salta sin parar mientras se narra la historia |
| Obby de colores | Carrera de obstáculos sobre lava mientras se narra |
| Caricatura 3D | Personaje dibujado a mano, cuadro por cuadro, en los mismos escenarios con línea de plumón |

Todos los modelos, dibujos y texturas son propios y se generan por código (`studio/remotion/mundos/`): no usan archivos de
Minecraft ni de Roblox y no están afiliados a ellos.

### Voz de JustFilii

Los shorts se narran con la voz propia del canal, clonada en [VoiceStudio](https://github.com/debpalash/VoiceStudio)
en el mismo equipo. **No hace falta abrir la app**: el Studio enciende su motor sin ventana y lo apaga al cerrarse; si la
app ya está abierta, usa ese. Si no está instalado en `C:\VoiceStudio`, indica su carpeta con `VVA_VOICESTUDIO_DIR`.

- El perfil se elige con `VVA_VOZ_PROPIA`; en el guion se puede cambiar a una voz de Gemini.
- Cada toma se transcribe para comprobar que diga el guion completo (si no, se repite hasta tres veces) y se quitan los
  suspiros de las pausas.
- La primera vez con una muestra de más de 20 s, el motor tarda unos minutos en elegir el mejor fragmento. El Studio
  guarda esa elección en `data/voz/`, así que solo pasa una vez por muestra.
- Mientras se dibuja un video, la voz deja libre la tarjeta gráfica y vuelve sola al terminar.

El modelo por defecto de VoiceStudio (OmniVoice) es de uso no comercial (CC-BY-NC): revisa su licencia antes de usarlo en
un canal monetizado.

### Estilos de Zacilingua

| Estilo | Qué es |
|---|---|
| Elenco animado | Los cinco amigos dialogan y muestran la app |
| Adivina la palabra | Reto con tres opciones y cuenta regresiva |
| Top de palabras | Conteo de palabras con su significado |
| Repite conmigo | Frase normal, frase lenta y turno de quien mira |
| Chat en maya | Conversación con globos, voz y traducción |

Los cuatro formatos nuevos usan al elenco en 3D en dos mundos (cubos o juguete) con plaza, cenote y pirámide.
**El maya sale solo de `studio/maya_banco.json`**, donde cada entrada indica su fuente (en su mayoría, el manual
*Kan maaya yéetel mejen tsikbalo'ob* del CEPHCIS-UNAM). La IA elige entradas, no escribe maya; si no responde, el
guion se arma sin ella. La pronunciación es sintética: conviene que la escuche un hablante antes de publicar.

### Título y hashtags recomendados

Al terminar cada render aparece un kit para copiar y pegar: título, alternativas, descripción y hashtags.
Cada hashtag medido muestra la mediana de vistas por día y en cuántos videos analizados aparece. Se descartan
los que solo usa un canal. Si la IA no responde, el kit se arma solo con los datos medidos.

### Requisitos del Studio

Además de este repo necesita Windows con Edge o Chrome, `ffmpeg`, Node.js, `GEMINI_API_KEY` y los proyectos locales de video, que no
están incluidos: ShortsStudio (Remotion + Whisper) para JustFilii y ZACILINGUA (Hyperframes) para Zacilingua.
Sus rutas se configuran con `VVA_SHORTS_STUDIO_DIR` y `VVA_ZACILINGUA_DIR`.

## Automatización con GitHub Actions

`.github/workflows/auto-analyze.yml` corre `vva run-auto` los lunes y jueves (13:00 UTC). También
puedes lanzarlo a mano desde la pestaña **Actions** con *Run workflow*. Al terminar, hace commit de
`data/playbook.json` y de los reportes, y conserva `db.sqlite` entre corridas con la caché de
Actions.

Configura en **Settings → Secrets and variables → Actions**:

- Secrets: `GEMINI_API_KEY` u `OPENAI_API_KEY` (y `YOUTUBE_API_KEY` si usas la API).
- Variables (opcionales): `LLM_PROVIDER`, `GEMINI_MODEL`, `OPENAI_MODEL`, `VVA_COLLECTOR`.

> YouTube suele bloquear a `yt-dlp` desde las IPs de GitHub Actions ("Sign in to confirm you're not
> a bot"). Si pasa, usa `VVA_COLLECTOR=api` con `YOUTUBE_API_KEY` en Actions. Las métricas vendrán
> de la API; los subtítulos pueden seguir fallando y el análisis usará título y descripción.

## Pruebas

```powershell
pytest
```

Cubren el cálculo de métricas, la actualización del playbook (fusión, idempotencia, orden y
guardado atómico), el parseo de JSON y subtítulos, y la persistencia en SQLite.

## Estructura

```
├── config/channels.yaml          # canales de referencia, nicho y umbrales
├── prompts/
│   ├── analyze_video.md          # análisis comparativo -> JSON estricto
│   ├── apply_learnings.md        # reglas top -> ganchos y guiones
│   ├── justfilii_short.md        # guiones de JustFilii (todos los estilos)
│   ├── zacilingua_*.md           # guiones de Zacilingua (elenco y formatos)
│   └── publish_kit.md            # título, descripción y hashtags
├── src/viral_video_analyzer/
│   ├── collectors/               # yt-dlp, YouTube Data API, subtítulos
│   ├── analyzers/                # métricas, cliente LLM, análisis comparativo
│   ├── memory/                   # SQLite y playbook.json
│   ├── generators/               # próximos guiones y reporte Markdown
│   ├── studio/                   # interfaz web (ui/), motor 3D (remotion/) y sonido (audio/)
│   ├── pipeline.py               # collect / analyze / run_auto
│   └── main.py                   # CLI (vva)
├── tests/
└── .github/workflows/auto-analyze.yml
```

## Notas

- Respeta los Términos de Servicio de YouTube: la herramienta solo lee metadatos y subtítulos
  públicos y no descarga los videos.
- Los canales de referencia pueden ser de YouTube o de TikTok (`platform: tiktok` en
  `config/channels.yaml`). Los videos de TikTok rara vez traen subtítulos; en ese caso el análisis
  usa la descripción. Si yt-dlp no puede leer un perfil de TikTok por su handle ("Unable to extract
  secondary user ID"), pon en `url` la entrada `tiktokuser:<channel_id>`, que se obtiene de la
  info de cualquier video del perfil (`yt-dlp -j <link_del_video>`, campo `channel_id`).
