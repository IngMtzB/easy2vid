import { createContext, useContext } from "react";
import type { ErrorCode } from "../../shared/api.ts";

const es = {
  language: "Idioma",
  projects: "Proyectos",
  projectName: "Nombre del proyecto",
  createProject: "Crear proyecto",
  noProjects: "Todavía no hay proyectos",
  noProjectsHint: "Escribe un nombre arriba para crear el primero.",
  videoCount: (n: number) => (n === 1 ? "1 video" : `${n} videos`),
  loading: "Cargando…",
  retry: "Reintentar",
  videos: "Videos",
  importVideo: "Importar video",
  importHint: "Hasta 10 minutos, con audio. El archivo original no se modifica.",
  noVideos: "Este proyecto no tiene videos",
  uploading: (name: string) => `Copiando ${name}`,
  analyzing: (name: string) => `Revisando ${name}`,
  cancel: "Cancelar",
  preview: "Vista previa",
  play: "Reproducir",
  pause: "Pausar",
  mute: "Silenciar",
  unmute: "Activar sonido",
  position: "Posición",
  positionOf: (time: string, total: string) => `${time} de ${total}`,
  previewFailed: "No se pudo mostrar la vista previa",
  previewFailedHint: "Puede que el navegador no reproduzca este formato. Aun así puedes exportarlo.",
  source: "Original",
  duration: "Duración",
  size: "Medidas",
  frameRate: "Cuadros por segundo",
  export: "Exportar",
  exportFormat: "Formato",
  exportAction: "Exportar MP4",
  exportAgain: "Exportar de nuevo",
  exportQueued: "En espera de otra exportación",
  exporting: "Exportando",
  exportReady: "MP4 listo",
  download: "Descargar MP4",
  details: "Detalles",
  toolMissing: (tool: string) =>
    `Falta ${tool}. Sin él no se puede importar ni exportar. Cierra easy2vid, ejecuta «npm ci» y vuelve a abrirlo.`,
  errors: {
    forbidden_host: "Abre easy2vid desde localhost.",
    forbidden_origin: "La petición vino de otra página y se rechazó.",
    invalid_request: "La petición no es válida.",
    not_found: "No se encontró. Puede que se haya borrado.",
    unreadable_file: "No se pudo leer el archivo como video. Prueba con otro MP4 o MOV.",
    no_video: "El archivo no tiene imagen. Elige un video.",
    no_audio: "El video no tiene audio. Elige uno con sonido.",
    too_long: "El video dura más de 10 minutos. Recórtalo antes de importarlo.",
    disk_full: "No queda espacio en el disco. Libera espacio y vuelve a intentarlo.",
    tool_missing: "Falta FFmpeg. Cierra easy2vid, ejecuta «npm ci» y vuelve a abrirlo.",
    export_failed: "La exportación falló. Vuelve a intentarlo.",
    internal: "Algo falló en easy2vid. Mira la terminal para ver el detalle.",
    network: "No hay conexión con easy2vid. Comprueba que siga abierto en la terminal.",
  } satisfies Record<ErrorCode | "network", string>,
};

// Cada idioma debe tener exactamente las mismas claves que el español, o no pasa el typecheck.
type Messages = {
  [K in keyof typeof es]: (typeof es)[K];
};

const en: Messages = {
  language: "Language",
  projects: "Projects",
  projectName: "Project name",
  createProject: "Create project",
  noProjects: "No projects yet",
  noProjectsHint: "Type a name above to create the first one.",
  videoCount: (n) => (n === 1 ? "1 video" : `${n} videos`),
  loading: "Loading…",
  retry: "Try again",
  videos: "Videos",
  importVideo: "Import video",
  importHint: "Up to 10 minutes, with audio. The original file is never modified.",
  noVideos: "This project has no videos",
  uploading: (name) => `Copying ${name}`,
  analyzing: (name) => `Checking ${name}`,
  cancel: "Cancel",
  preview: "Preview",
  play: "Play",
  pause: "Pause",
  mute: "Mute",
  unmute: "Unmute",
  position: "Position",
  positionOf: (time, total) => `${time} of ${total}`,
  previewFailed: "The preview could not be shown",
  previewFailedHint: "The browser may not play this format. You can still export it.",
  source: "Original",
  duration: "Duration",
  size: "Size",
  frameRate: "Frames per second",
  export: "Export",
  exportFormat: "Format",
  exportAction: "Export MP4",
  exportAgain: "Export again",
  exportQueued: "Waiting for another export",
  exporting: "Exporting",
  exportReady: "MP4 ready",
  download: "Download MP4",
  details: "Details",
  toolMissing: (tool) =>
    `${tool} is missing. Importing and exporting need it. Close easy2vid, run “npm ci” and open it again.`,
  errors: {
    forbidden_host: "Open easy2vid from localhost.",
    forbidden_origin: "The request came from another page and was rejected.",
    invalid_request: "The request is not valid.",
    not_found: "Not found. It may have been deleted.",
    unreadable_file: "The file could not be read as a video. Try another MP4 or MOV.",
    no_video: "The file has no picture. Choose a video.",
    no_audio: "The video has no audio. Choose one with sound.",
    too_long: "The video is longer than 10 minutes. Trim it before importing.",
    disk_full: "The disk is full. Free some space and try again.",
    tool_missing: "FFmpeg is missing. Close easy2vid, run “npm ci” and open it again.",
    export_failed: "The export failed. Try again.",
    internal: "Something failed in easy2vid. See the terminal for details.",
    network: "Cannot reach easy2vid. Check that it is still open in the terminal.",
  },
};

export const MESSAGES = { es, en };
export type Lang = keyof typeof MESSAGES;
export type ErrorKey = keyof Messages["errors"];

const STORED = "easy2vid.lang";

export function initialLang(): Lang {
  const stored = localStorage.getItem(STORED);
  if (stored === "es" || stored === "en") return stored;
  return navigator.language.toLowerCase().startsWith("es") ? "es" : "en";
}

export const rememberLang = (lang: Lang) => localStorage.setItem(STORED, lang);

export const LangContext = createContext<Lang>("es");
export const useT = (): Messages => MESSAGES[useContext(LangContext)];

export function clock(seconds: number): string {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}
