# easy2vid

Estudio de video que corre en tu computadora y se usa desde el navegador. Código abierto, licencia MIT.

**Estado: base.** Hoy hace esto y nada más:

- crear proyectos;
- importar videos de hasta 10 minutos, con audio;
- verlos en una vista previa y saltar a cualquier momento;
- exportarlos a MP4 de 1080x1920 (9:16) o 1920x1080 (16:9), según la orientación del original.

Todavía no corta, no transcribe, no pone subtítulos y no usa inteligencia artificial.

## Requisitos

- Node.js 22.19 o posterior.
- Cerca de 1 GB libre, más el espacio de tus videos: cada video importado se copia a la carpeta de datos.
- Internet al instalar y en la primera exportación, que puede descargar un Chrome sin ventana.

FFmpeg viene con la instalación. Está probado en Windows 11. En macOS y Linux debería funcionar, pero no se ha probado.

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

Exportar tarda más que la duración del video: un clip de 38 segundos tomó cerca de un minuto en una PC potente. Se exporta un video a la vez y los demás esperan su turno.

Si el navegador no reconoce el códec del original, por ejemplo ProRes, no hay vista previa, pero sí se puede exportar.

## Privacidad

- Tus videos no salen de tu computadora. El servidor solo escucha en `127.0.0.1` y rechaza peticiones de otras páginas.
- La telemetría y la búsqueda de actualizaciones de HyperFrames están apagadas, y no se usa ningún servicio en línea de HeyGen.
- El archivo original nunca se modifica.

Para borrar un proyecto, elimina su carpeta dentro de `projects`, en la carpeta de datos.

## Desarrollo

```bash
npm run dev        # servidor e interfaz en el mismo puerto, con recarga automática
npm run lint
npm run typecheck
npm test
npm run build
```

| Carpeta     | Contenido                                                                                |
| ----------- | ---------------------------------------------------------------------------------------- |
| `server/`   | API, almacenamiento, importación y exportación                                           |
| `shared/`   | Tipos y la función que convierte `edit.json` en la composición                           |
| `web/`      | Interfaz en React                                                                        |
| `fixtures/` | Clip de prueba sintético, con sus tiempos reales en un JSON, y el programa que lo genera |

Cada video es una carpeta con el original y un `edit.json`, que es la única fuente de verdad. La vista previa y la exportación usan la misma función, `compositionHtml`.

## Licencias

El código de easy2vid es MIT. HyperFrames es Apache 2.0. Los binarios de FFmpeg y ffprobe son GPL 3.0: no están en este repositorio, npm los descarga al instalar. Tenlo en cuenta si quieres distribuir easy2vid ya empaquetado.

---

## English

easy2vid is a local, open source video studio that you use from the browser.

**Status: base.** Today it creates projects, imports videos (up to 10 minutes, with audio), previews them and exports an MP4 at 1080x1920 or 1920x1080. It does not cut, transcribe, add subtitles or use AI yet.

You need Node.js 22.19 or later. Run `npm ci`, then `npm start`, and open http://localhost:4810. Set `EASY2VID_PORT` and `EASY2VID_HOME` to change the port and the data folder. Tested on Windows 11 only. The interface is in Spanish and English.

Your videos stay on your computer, and HyperFrames telemetry is off. The code is MIT. The FFmpeg binaries that npm downloads are GPL 3.0.
