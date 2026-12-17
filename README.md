# easy2vid

Estudio de video que corre en tu computadora y se usa desde el navegador. Código abierto, licencia MIT.

**Estado: primera entrega del modo grabado.** Con un video hablado, easy2vid arma una primera edición con cortes y subtítulos, y tú la corriges:

- transcribe en tu computadora con whisper, por palabra, y respeta un glosario por proyecto (nombres propios, marcas);
- corta los silencios medidos en el audio (también con ruido de fondo), con margen ajustable;
- busca tomas repetidas, muletillas y partes flojas con Claude o con Gemini (ver más abajo);
- cada corte tiene su tipo, su motivo y su interruptor, y cada tipo tiene el suyo;
- línea de tiempo con lo que se conserva, lo cortado y lo restaurado: arrastra o mueve con el teclado los bordes de un corte, restaura, corta a mano, deshaz (el historial sobrevive a recargar);
- subtítulos editables (texto, tiempos, posición y una de tres apariencias, para todos o para uno), con la palabra que se dice resaltada; las líneas siguen los cortes y las pausas, y procuran no terminar en una palabra colgada ("de", "que"; no siempre se puede, por ejemplo tras un corte o si la línea siguiente está llena); una línea que quitas no vuelve;
- exporta a MP4 de 1080x1920 (9:16) o 1920x1080 (16:9), con el encuadre que elijas, los cortes aplicados y los subtítulos quemados (a 12 Mbps como máximo).

Un solo botón, `Crear primera edición`, transcribe y corta; cada paso se puede repetir por separado. El archivo original nunca se modifica: todo vive en el `edit.json` de cada video, que guarda los tiempos del original y nunca los del resultado.

## Requisitos

- Node.js 22.19 o posterior.
- Cerca de 1 GB libre, más el espacio de tus videos: cada video importado se copia a la carpeta de datos.
- Internet la primera vez que transcribes (whisper y su modelo `small`, unos 500 MB) y en la primera exportación, que puede descargar un Chrome sin ventana.
- Para los cortes con agente: **Claude Code** (`claude`) o **Gemini CLI** (`gemini`) instalado y con la sesión ya iniciada. Sin ellos todo lo demás funciona.

FFmpeg viene con la instalación. En Windows x64 whisper se descarga ya compilado a la carpeta de datos (`tools/`) y se verifica con su SHA-256; en otros sistemas HyperFrames lo busca o lo compila (necesita `whisper-cli` o un compilador; también sirve `HYPERFRAMES_WHISPER_PATH`). Está probado en Windows 11. En macOS y Linux debería funcionar, pero no se ha probado.

## Usarlo

```bash
npm ci
npm start
```

Abre http://localhost:4810. Para cerrarlo, Ctrl+C en la terminal.

| Variable        | Para qué                      | Valor por defecto                   |
| --------------- | ----------------------------- | ----------------------------------- |
| `EASY2VID_PORT` | Puerto                        | `4810`                              |
| `EASY2VID_HOME` | Carpeta de proyectos y videos | `easy2vid` en tu carpeta de usuario |

Exportar tarda más que la duración del video: en la PC de pruebas, un resultado de 29 segundos con 27 subtítulos tomó cerca de un minuto. Transcribir, cortar y exportar se hacen de uno en uno y los demás trabajos esperan su turno.

Si el navegador no reconoce el códec del original, por ejemplo ProRes, no hay vista previa, pero sí se puede exportar.

## Privacidad

- Tus videos no salen de tu computadora. La transcripción también se hace en ella.
- **Con Claude o Gemini sale de tu computadora el texto de la transcripción, no el video ni el audio**, hacia el servicio de ese programa. easy2vid solo ejecuta el programa que tú ya instalaste y con el que ya iniciaste sesión: nunca lee, guarda ni pide tus credenciales, y le pasa el texto por la entrada estándar, no por argumentos. El agente no recibe herramientas y solo puede proponer cortes, que easy2vid valida contra las palabras reales antes de aplicarlos. El servidor solo escucha en `127.0.0.1` y rechaza peticiones de otras páginas.
- La telemetría y la búsqueda de actualizaciones de HyperFrames están apagadas, y no se usa ningún servicio en línea de HeyGen.
- El archivo original nunca se modifica.

Para borrar un proyecto, elimina su carpeta dentro de `projects`, en la carpeta de datos.

## Para quien distribuya la app

Usar tu propia sesión de Claude o Gemini en tu computadora es uso personal. Si distribuyes easy2vid a otras personas, usa **claves de API**: Anthropic no permite que productos de terceros ofrezcan el inicio de sesión de claude.ai ni enruten peticiones con credenciales de suscripción en nombre de los usuarios (https://code.claude.com/docs/en/legal-and-compliance). Revisa también los términos de Google para Gemini.

## Desarrollo

```bash
npm run dev        # servidor e interfaz en el mismo puerto, con recarga automática
npm run lint
npm run typecheck
npm test
npm run build
```

| Carpeta     | Contenido                                                                                                  |
| ----------- | ---------------------------------------------------------------------------------------------------------- |
| `server/`   | API, almacenamiento, cola de trabajos, transcripción, silencios, agente y exportación                      |
| `shared/`   | Tipos, el cálculo de tiempos (original ↔ final) y la función que convierte `edit.json` en la composición   |
| `web/`      | Interfaz en React                                                                                          |
| `fixtures/` | Clip de prueba sintético, sus tiempos reales, la transcripción que oye whisper y el programa que lo genera |

Cada video es una carpeta con el original, un `edit.json` (la única fuente de verdad, con su `revision`) y un `history/` acotado que permite deshacer. La vista previa y la exportación usan la misma función, `compositionHtml`: cada tramo que se conserva es un clip de video con su audio. `npm test` no necesita red ni sesión: whisper y los agentes se reemplazan por respuestas fijas.

API (todo bajo `/api`): `GET /health`; `GET, POST /projects` y `PATCH /projects/:p`; `GET, PATCH /videos/:v/edit` (el PATCH exige la `revision` leída y responde 409 si cambió); `POST /videos/:v/undo`; `POST /videos/:v/jobs` con `transcribe`, `cuts` o `export`, y `GET /jobs/:j`.

## Licencias

El código de easy2vid es MIT. HyperFrames es Apache 2.0. whisper.cpp y los modelos de whisper, que se descargan al usarlos, son MIT. Los binarios de FFmpeg y ffprobe son GPL 3.0: no están en este repositorio, npm los descarga al instalar. Tenlo en cuenta si quieres distribuir easy2vid ya empaquetado.

---

## English

easy2vid is a local, open source video studio that you use from the browser.

**Status: first delivery of recording mode.** Import a talking video and easy2vid builds a first edit with cuts and subtitles that you then correct. The original file is never modified; everything lives in each video's `edit.json`, which stores times in the original's clock.

What works:

- local word-level transcription with whisper, plus a per-project glossary (names and brands are spelled your way);
- silence cuts measured from the audio (also with background noise), with an adjustable margin;
- repeated takes, fillers and weak parts found by Claude or Gemini;
- every cut has a type, a reason and a switch, and every type has its own switch;
- a timeline with kept, cut and restored ranges, draggable (and keyboard-operable) edges, manual cuts and undo that survives a reload;
- editable subtitles (text, times, position, one of three looks, for all or for one) with the spoken word highlighted; lines follow the cuts and the pauses and try not to end on a dangling word ("de", "que"; not always possible, for example after a cut or when the next line is full); a line you delete stays deleted (it remembers the words it covers, not its window) and a button restores deleted lines; reloading keeps the video you were editing;
- MP4 export at 1080x1920 (9:16) or 1920x1080 (16:9) with the framing you choose, cuts applied and subtitles burned in (12 Mbps at most).

One button, `Create first edit`, transcribes and cuts; each step can be repeated on its own.

You need Node.js 22.19 or later. Run `npm ci`, then `npm start`, and open http://localhost:4810. Set `EASY2VID_PORT` and `EASY2VID_HOME` to change the port and the data folder. Tested on Windows 11 only. The interface is in Spanish and English.

Transcribing downloads whisper (a prebuilt binary on Windows x64, SHA-256 verified) and its `small` model the first time. The agent cuts need **Claude Code** (`claude`) or **Gemini CLI** (`gemini`) already installed and signed in; everything else works without them.

Privacy: your videos and audio stay on your computer. **With Claude or Gemini, the transcript text (not the video) leaves your computer**, to that program's service. easy2vid only runs the program you installed and signed in to yourself. It never reads, stores or asks for your credentials, gives it no tools, and the only thing its answer can do is propose cuts, which easy2vid validates before applying. HyperFrames telemetry is off.

If you distribute easy2vid to other people, use **API keys**: Anthropic does not allow third-party products to offer claude.ai login or to route requests through subscription credentials on behalf of users (https://code.claude.com/docs/en/legal-and-compliance).

The code is MIT. The FFmpeg binaries that npm downloads are GPL 3.0. whisper.cpp and the whisper model are MIT.
