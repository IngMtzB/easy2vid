# easy2vid

Estudio de video que corre en tu computadora y se usa desde el navegador. Código abierto, licencia MIT.

**Estado: modo grabado, con motions.** Con un video hablado, easy2vid arma una primera edición con cortes, subtítulos y motions, y tú la corriges:

- transcribe en tu computadora con whisper, por palabra, y respeta un glosario por proyecto (nombres propios, marcas);
- corta los silencios medidos en el audio (también con ruido de fondo), con margen ajustable;
- busca tomas repetidas, muletillas y partes flojas con Claude o con Gemini (ver más abajo);
- cada corte tiene su tipo, su motivo y su interruptor, y cada tipo tiene el suyo;
- línea de tiempo con lo que se conserva, lo cortado y lo restaurado: arrastra o mueve con el teclado los bordes de un corte, restaura, corta a mano, deshaz (el historial sobrevive a recargar);
- subtítulos editables (texto, tiempos, posición y una de tres apariencias, para todos o para uno), con la palabra que se dice resaltada; las líneas siguen los cortes y las pausas, y procuran no terminar en una palabra colgada ("de", "que"; no siempre se puede, por ejemplo tras un corte o si la línea siguiente está llena); una línea que quitas no vuelve;
- motions: títulos gigantes, textos laterales, tarjetas, datos, escenas completas e imágenes tuyas, con entrada y salida animadas y un solo aspecto con el color de acento que elijas (un interruptor general los apaga). Van al frente, a pantalla completa (la cámara pasa a un recuadro cuando una imagen cubre el cuadro) o **detrás de la persona**: el texto queda tapado por ella. Los propone el agente en la primera edición o los agregas a mano; cada uno tiene su interruptor, texto, tiempos, zona (una de nueve), tamaño y capa. Siguen a los cortes igual que los subtítulos: uno cortado por completo no se ve y vuelve si restauras el corte, y los subtítulos siempre quedan encima;
- exporta a MP4 de 1080x1920 (9:16) o 1920x1080 (16:9), con el encuadre que elijas, los cortes aplicados y los subtítulos quemados (a 12 Mbps como máximo).

Un solo botón, `Crear primera edición`, transcribe, corta y propone motions; cada paso se puede repetir por separado. El archivo original nunca se modifica: todo vive en el `edit.json` de cada video, que guarda los tiempos del original y nunca los del resultado.

## Requisitos

- Node.js 22.19 o posterior.
- Cerca de 1 GB libre, más el espacio de tus videos: cada video importado se copia a la carpeta de datos.
- Internet la primera vez que transcribes (whisper y su modelo `small`, unos 500 MB) y en la primera exportación, que puede descargar un Chrome sin ventana.
- Para los motions detrás de la persona, el modelo local de recorte de personas de HyperFrames (`u2net_human_seg`, unos 170 MB): se descarga la primera vez que se calcula una silueta.
- Para los cortes y los motions con agente: **Claude Code** (`claude`) o **Gemini CLI** (`gemini`) instalado y con la sesión ya iniciada. Sin ellos todo lo demás funciona.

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

**Detrás de la persona cuesta CPU.** La silueta se calcula en la CPU a unos 6,5 cuadros por segundo: cuatro segundos de video a 720p tardan unos 15 s. Solo se calcula para los tramos con un motion encendido en capa «Detrás» (con medio segundo de margen), en segundo plano, y se guarda en la carpeta del video (`mattes/`), fuera de `edit.json` y de su historial. Mientras no está lista, ese motion se ve al frente y la interfaz lo dice. Una silueta ya calculada se reutiliza; si mueves el motion fuera de ella solo se calcula lo que falta, y exportar calcula antes las que falten. El modelo solo recorta personas, no objetos ni mascotas.

Las imágenes (PNG, JPEG o WebP, hasta 10 MB; SVG no) se suben al proyecto desde la pestaña Motions, se validan por su contenido y las puede usar cualquier video del proyecto. Una imagen borrada deja de dibujarse y la interfaz lo avisa.

Exportar tarda más que la duración del video: en la PC de pruebas, un resultado de 29 segundos con 27 subtítulos tomó cerca de un minuto. Con motions de todos los tipos, un resultado de 38 segundos (9:16) tomó unos 74 segundos, y uno de 4 segundos con un motion detrás de la persona, unos 37 segundos (más los 17 s de su silueta). Transcribir, cortar y exportar se hacen de uno en uno y los demás trabajos esperan su turno.

Si el navegador no reconoce el códec del original, por ejemplo ProRes, no hay vista previa, pero sí se puede exportar.

## Privacidad

- Tus videos no salen de tu computadora. La transcripción también se hace en ella.
- **Con Claude o Gemini sale de tu computadora el texto de la transcripción, no el video ni el audio**, hacia el servicio de ese programa. easy2vid solo ejecuta el programa que tú ya instalaste y con el que ya iniciaste sesión: nunca lee, guarda ni pide tus credenciales, y le pasa el texto por la entrada estándar, no por argumentos. El agente no recibe herramientas y solo puede proponer cortes y motions (nunca imágenes: no las ve), que easy2vid valida contra el esquema y las palabras reales antes de aplicarlos; con los motions sale el texto de lo que se conserva tras los cortes. El servidor solo escucha en `127.0.0.1` y rechaza peticiones de otras páginas.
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

| Carpeta     | Contenido                                                                                                                                                                                        |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `server/`   | API, almacenamiento, cola de trabajos, transcripción, silencios, agente y exportación                                                                                                            |
| `shared/`   | Tipos, el cálculo de tiempos (original ↔ final) y la función que convierte `edit.json` en la composición                                                                                         |
| `web/`      | Interfaz en React                                                                                                                                                                                |
| `fixtures/` | Clips de prueba (el sintético y `persona.mp4`, con su atribución en `fixtures/LEEME.md`), una imagen, sus tiempos reales, la transcripción que oye whisper y el programa que genera el sintético |

Cada video es una carpeta con el original, un `edit.json` (la única fuente de verdad, con su `revision`) y un `history/` acotado que permite deshacer. La vista previa y la exportación usan la misma función, `compositionHtml`: cada tramo que se conserva es un clip de video con su audio. `npm test` no necesita red ni sesión: whisper, los agentes y el modelo de siluetas se reemplazan por respuestas fijas.

API (todo bajo `/api`): `GET /health`; `GET, POST /projects` y `PATCH /projects/:p`; `GET, PATCH /videos/:v/edit` (el PATCH exige la `revision` leída y responde 409 si cambió); `POST /videos/:v/undo`; `POST /videos/:v/jobs` con `transcribe`, `cuts`, `motions`, `matte` (siluetas que falten) o `export` (que calcula antes las que falten), y `GET /jobs/:j`; `GET /videos/:v/mattes` (qué tramos tienen silueta); `GET, POST /projects/:p/images` y `GET, DELETE /projects/:p/images/:i`. El `PATCH` de `edit` acepta `motions` (la lista completa: agrega, cambia por id, quita lo que falta) y `motionStyle` (`accent` `#rrggbb` y el interruptor `on`).

## Licencias

El código de easy2vid es MIT. HyperFrames es Apache 2.0. `fixtures/persona.mp4` son 4 s de _Tears of Steel_ © Blender Foundation | mango.blender.org, licencia CC BY 3.0 (https://creativecommons.org/licenses/by/3.0/), recortados y reducidos (ver `fixtures/LEEME.md`). whisper.cpp y los modelos de whisper, que se descargan al usarlos, son MIT. Los binarios de FFmpeg y ffprobe son GPL 3.0: no están en este repositorio, npm los descarga al instalar. Tenlo en cuenta si quieres distribuir easy2vid ya empaquetado.

---

## English

easy2vid is a local, open source video studio that you use from the browser.

**Status: recording mode with motions.** Import a talking video and easy2vid builds a first edit with cuts, subtitles and motions that you then correct. The original file is never modified; everything lives in each video's `edit.json`, which stores times in the original's clock.

What works:

- local word-level transcription with whisper, plus a per-project glossary (names and brands are spelled your way);
- silence cuts measured from the audio (also with background noise), with an adjustable margin;
- repeated takes, fillers and weak parts found by Claude or Gemini;
- every cut has a type, a reason and a switch, and every type has its own switch;
- a timeline with kept, cut and restored ranges, draggable (and keyboard-operable) edges, manual cuts and undo that survives a reload;
- editable subtitles (text, times, position, one of three looks, for all or for one) with the spoken word highlighted; lines follow the cuts and the pauses and try not to end on a dangling word ("de", "que"; not always possible, for example after a cut or when the next line is full); a line you delete stays deleted (it remembers the words it covers, not its window) and a button restores deleted lines; reloading keeps the video you were editing;
- motions: giant titles, side texts, cards, stats, full scenes and your own images, with animated entrance and exit, one look and one accent colour you choose (a master switch turns them all off). They go in front, full screen (the camera shrinks to a box when an image covers the frame) or **behind the person**, who covers the text. The agent proposes them in the first edit or you add them by hand; each has its switch, text, times, zone (one of nine), size and layer. They follow the cuts like subtitles do: a motion that is fully cut is not shown and comes back when you restore the cut, and subtitles always stay on top;
- MP4 export at 1080x1920 (9:16) or 1920x1080 (16:9) with the framing you choose, cuts applied and subtitles burned in (12 Mbps at most).

One button, `Create first edit`, transcribes, cuts and proposes motions; each step can be repeated on its own.

You need Node.js 22.19 or later. Run `npm ci`, then `npm start`, and open http://localhost:4810. Set `EASY2VID_PORT` and `EASY2VID_HOME` to change the port and the data folder. Tested on Windows 11 only. The interface is in Spanish and English.

Transcribing downloads whisper (a prebuilt binary on Windows x64, SHA-256 verified) and its `small` model the first time. Motions behind the person need HyperFrames' local person-segmentation model (`u2net_human_seg`, about 170 MB), downloaded the first time a silhouette is computed; it runs on the CPU at about 6.5 frames per second (4 s of 720p video take about 15 s), only for stretches that have a motion in layer "Behind", in the background, and the result is kept in the video's `mattes/` folder, outside `edit.json`. Until it is ready that motion is shown in front; exporting computes the missing ones first. It only cuts out people. Exporting takes longer than the video: measured here, a 38 s result (9:16) with every motion type took about 74 s, and a 4 s one with a motion behind the person about 37 s, plus 17 s for its silhouette. Images (PNG, JPEG or WebP up to 10 MB, no SVG) are uploaded to the project and checked by content. The agent cuts and motions need **Claude Code** (`claude`) or **Gemini CLI** (`gemini`) already installed and signed in; everything else works without them.

Privacy: your videos and audio stay on your computer. **With Claude or Gemini, the transcript text (not the video) leaves your computer**, to that program's service. easy2vid only runs the program you installed and signed in to yourself. It never reads, stores or asks for your credentials, gives it no tools, and the only thing its answer can do is propose cuts and motions (never images: it does not see them), which easy2vid validates before applying; for motions the text of what is kept after the cuts leaves your computer. HyperFrames telemetry is off.

If you distribute easy2vid to other people, use **API keys**: Anthropic does not allow third-party products to offer claude.ai login or to route requests through subscription credentials on behalf of users (https://code.claude.com/docs/en/legal-and-compliance).

The code is MIT. `fixtures/persona.mp4` is 4 s of _Tears of Steel_, (CC) Blender Foundation | mango.blender.org, licensed CC BY 3.0 (https://creativecommons.org/licenses/by/3.0/), cropped and scaled (see `fixtures/LEEME.md`). The FFmpeg binaries that npm downloads are GPL 3.0. whisper.cpp and the whisper model are MIT.
