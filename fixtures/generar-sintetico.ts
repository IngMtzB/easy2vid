// Genera fixtures/sintetico.mp4 y fixtures/sintetico.json. No forma parte de la app: solo hace falta
// para rehacer el clip de prueba.
//
// Cómo se hizo: cada tramo es una frase dicha por la voz sintética Kokoro (ef_dora, español) con
// `hyperframes tts`. A cada archivo se le quita el silencio de los bordes y todos se unen dejando
// pausas exactas, así que los tiempos del JSON salen de contar muestras y no de medir a oído.
// La imagen la dibuja FFmpeg: reloj, un cactus de rectángulos y una figura que cruza una vez por segundo.
//
// Uso: HYPERFRAMES_PYTHON=<python con kokoro-onnx y soundfile> node fixtures/generar-sintetico.ts
// En Linux o macOS, FUENTE=<ruta a un .ttf>. Las voces quedan en fixtures/.voces (fuera de Git).
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ffmpeg from "ffmpeg-static";

type Kind = "speech" | "silence" | "retake_discard" | "retake_keep" | "filler" | "loose";

const guion: [Kind, string | number][] = [
  ["loose", "¿Ya está grabando? A ver, creo que sí."],
  ["silence", 0.6],
  ["speech", "Hola, qué gusto saludarte. Hoy te cuento tres cosas sobre los cactus que casi nadie sabe."],
  ["silence", 1.5],
  ["retake_discard", "Un cactus grande puede guardar cientos de"],
  ["silence", 0.6],
  ["retake_keep", "Un cactus grande puede guardar cientos de litros de agua dentro de su tallo."],
  ["silence", 2.0],
  ["speech", "Si tienes uno en casa,"],
  ["silence", 0.2],
  ["filler", "este... eh..."],
  ["silence", 0.2],
  ["speech", "riégalo solo cuando la tierra esté completamente seca."],
  ["silence", 0.4],
  ["speech", "En el vivero Espinaverde encontré uno que abre sus flores de noche y las cierra al amanecer."],
  ["silence", 1.2],
  [
    "speech",
    "Eso es todo por hoy. Si te gustó, compártelo con alguien que ame las plantas. Gracias por ver el video y nos vemos en el próximo.",
  ],
];

const aqui = dirname(fileURLToPath(import.meta.url));
const voces = join(aqui, ".voces");
const cli = fileURLToPath(new URL("bin/hyperframes.mjs", import.meta.resolve("hyperframes/package.json")));
const env = {
  ...process.env,
  HYPERFRAMES_NO_TELEMETRY: "1",
  DO_NOT_TRACK: "1",
  HYPERFRAMES_FFMPEG_PATH: String(ffmpeg),
};
const HZ = 24000;
mkdirSync(voces, { recursive: true });

/** Voz del tramo como PCM mono de 16 bits, sin silencio al inicio ni al final. */
function voz(texto: string, i: number): Int16Array {
  const wav = join(voces, `${i}.wav`);
  if (!existsSync(wav))
    execFileSync(process.execPath, [cli, "tts", texto, "--voice", "ef_dora", "--lang", "es", "-o", wav], {
      env,
      stdio: "inherit",
    });
  const raw = execFileSync(String(ffmpeg), ["-v", "error", "-i", wav, "-ac", "1", "-ar", `${HZ}`, "-f", "s16le", "-"], {
    maxBuffer: 1 << 28,
  });
  const pcm = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  const suena = (m: number) => Math.abs(m) > 330; // unos -40 dB
  return pcm.slice(pcm.findIndex(suena), pcm.findLastIndex(suena) + 1);
}

const partes: Int16Array[] = [];
const segments: { kind: Kind; start: number; end: number; text: string }[] = [];
let muestras = 0;
for (const [i, [kind, valor]] of guion.entries()) {
  const pcm = typeof valor === "number" ? new Int16Array(Math.round(valor * HZ)) : voz(valor, i);
  const start = muestras / HZ;
  muestras += pcm.length;
  partes.push(pcm);
  segments.push({
    kind,
    start: +start.toFixed(3),
    end: +(muestras / HZ).toFixed(3),
    text: typeof valor === "string" ? valor : "",
  });
}
const relleno = Math.ceil((muestras / HZ) * 30) * (HZ / 30) - muestras; // termina justo en un cuadro
partes.push(new Int16Array(relleno));
const duration = (muestras + relleno) / HZ;
const pcm = join(voces, "todo.pcm");
writeFileSync(pcm, Buffer.concat(partes.map((p) => Buffer.from(p.buffer))));

const fuente = (process.env.FUENTE ?? "C:/Windows/Fonts/consolab.ttf").replace(":", "\\:");
const caja = (x: number, y: number, w: number, h: number) => `drawbox=${x}:${y}:${w}:${h}:0x3f8f5b:fill`;
const fondo = [
  caja(310, 560, 100, 500),
  caja(190, 780, 120, 60),
  caja(190, 660, 60, 180), // tronco y brazo izquierdo
  caja(410, 840, 120, 60),
  caja(470, 700, 60, 200), // brazo derecho
  "drawbox=230:1060:260:120:0xb5623a:fill", // maceta
  `drawtext=fontfile='${fuente}':text='%{eif\\:floor(t)\\:d\\:2}.%{eif\\:floor(mod(t*10\\,10))\\:d}':fontsize=230:fontcolor=white:x=(w-tw)/2:y=170`,
].join(",");
execFileSync(String(ffmpeg), [
  "-y",
  "-v",
  "error",
  "-f",
  "lavfi",
  "-i",
  `color=0x1d2430:s=720x1280:r=30:d=${duration}`,
  "-f",
  "lavfi",
  "-i",
  `color=0xf2b134:s=60x60:r=30:d=${duration}`,
  "-f",
  "s16le",
  "-ar",
  `${HZ}`,
  "-ac",
  "1",
  "-i",
  pcm,
  "-filter_complex",
  `[0]${fondo}[a];[a][1]overlay=x='mod(t,1)*(W-w)':y=450[v]`,
  "-map",
  "[v]",
  "-map",
  "2:a",
  "-c:v",
  "libx264",
  "-preset",
  "slow",
  "-crf",
  "24",
  "-pix_fmt",
  "yuv420p",
  "-g",
  "30",
  "-c:a",
  "aac",
  "-ar",
  "48000",
  "-b:a",
  "96k",
  "-movflags",
  "+faststart",
  "-map_metadata",
  "-1",
  join(aqui, "sintetico.mp4"),
]);
writeFileSync(
  join(aqui, "sintetico.json"),
  `${JSON.stringify({ file: "sintetico.mp4", language: "es", duration: +duration.toFixed(3), segments }, null, 2)}\n`,
);
console.log(`Listo: ${duration.toFixed(2)} s`);
