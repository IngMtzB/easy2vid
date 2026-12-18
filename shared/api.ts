export type Format = "9:16" | "16:9";
export type Language = "es" | "en";
export type ProviderId = "claude" | "gemini";

export const CUT_TYPES = ["silence", "retake", "filler", "loose", "manual"] as const;
export type CutType = (typeof CUT_TYPES)[number];
/** Los tipos que el agente puede proponer: los otros dos los pone el programa o la persona. */
export const AGENT_TYPES = ["retake", "filler", "loose"] as const;

export const SUBTITLE_PRESETS = ["clean", "box", "pop"] as const;
export type SubtitlePreset = (typeof SUBTITLE_PRESETS)[number];

/** Todos los tiempos de edit.json están en el reloj del video ORIGINAL. El tiempo final se calcula con shared/timeline.ts. */
export interface Word {
  id: string;
  text: string;
  start: number;
  end: number;
}

export interface Cut {
  id: string;
  type: CutType;
  start: number;
  end: number;
  reason: string;
  /** Interruptor propio. El corte rige si este y el de su tipo están encendidos. */
  on: boolean;
  /** La persona lo tocó: una detección nueva no lo reemplaza. */
  edited: boolean;
}

export interface SubtitleWord {
  text: string;
  start: number;
  end: number;
}

export interface SubtitleStyle {
  preset: SubtitlePreset;
  /** Centro del texto, de 0 (arriba) a 1 (abajo), como fracción del alto del cuadro. */
  y: number;
}

export interface SubtitleGroup {
  /**
   * Las palabras que esta línea representa, aparte de su ventana (start/end, lo que se ve y la persona puede mover):
   * un tramo del reloj del original; una palabra es de la línea si su inicio cae dentro. Editar no lo cambia.
   */
  cover: Range;
  id: string;
  /** Ventana en que se muestra. Las palabras llevan sus propios tiempos para resaltarlas. */
  start: number;
  end: number;
  words: SubtitleWord[];
  /** Cambios de esta línea sobre el estilo de todas. */
  style?: Partial<SubtitleStyle>;
  edited: boolean;
}

export const MOTION_TYPES = ["title", "side", "card", "stat", "scene", "image"] as const;
export type MotionType = (typeof MOTION_TYPES)[number];
/** frente, detrás de la persona o a pantalla completa. */
export const MOTION_LAYERS = ["front", "behind", "full"] as const;
export type MotionLayer = (typeof MOTION_LAYERS)[number];
/** Las capas que admite cada tipo; la primera es la de por defecto. */
export const LAYERS_OF: Record<MotionType, readonly MotionLayer[]> = {
  title: ["front", "behind"],
  side: ["front", "behind"],
  card: ["front"],
  stat: ["front", "behind"],
  scene: ["full"],
  image: ["front", "full"],
};
/** Las nueve zonas, de arriba a abajo y de izquierda a derecha. */
export const MOTION_ZONES = ["tl", "t", "tr", "l", "c", "r", "bl", "b", "br"] as const;
export type MotionZone = (typeof MOTION_ZONES)[number];
export const MOTION_SIZES = ["s", "m", "l"] as const;
export type MotionSize = (typeof MOTION_SIZES)[number];
/** Esquinas del recuadro de la cámara cuando una imagen cubre el cuadro. */
export const CORNERS = ["tl", "tr", "bl", "br"] as const;
export type Corner = (typeof CORNERS)[number];

/** Límites de los textos: los valida el servidor y los usa la interfaz. */
export const MOTION_LIMITS = {
  title: 40,
  kicker: 40,
  item: 40,
  value: 12,
  label: 40,
  titleWords: 3,
  /** Cuántos elementos admite cada tipo: [mínimo, máximo]. */
  items: { side: [1, 3], card: [0, 4], scene: [0, 4] } as Record<"side" | "card" | "scene", [number, number]>,
} as const;

export interface MotionFields {
  /** Título gigante, título de la tarjeta o de la escena. */
  title: string;
  /** Antetítulo de la escena. */
  kicker: string;
  /** Frases del texto lateral, elementos de la tarjeta o pasos de la escena. */
  items: string[];
  /** La cifra del dato y su etiqueta. */
  value: string;
  label: string;
  /** Id de una imagen del proyecto. */
  image: string;
  /** Dónde queda la cámara cuando la imagen cubre el cuadro. */
  corner: Corner;
}

export interface Motion {
  id: string;
  type: MotionType;
  /** Reloj del original, como todo en edit.json. */
  start: number;
  end: number;
  layer: MotionLayer;
  zone: MotionZone;
  size: MotionSize;
  fields: MotionFields;
  on: boolean;
  /** La persona lo tocó: repetir el paso del agente no lo reemplaza. */
  edited: boolean;
  source: "agent" | "manual";
  reason: string;
}

export interface MotionStyle {
  /** Color de acento de todos los motions, #rrggbb. */
  accent: string;
  /** Interruptor general: apagado, ningún motion se dibuja. */
  on: boolean;
}

export interface Range {
  start: number;
  end: number;
}

/** edit.json: la única fuente de verdad de cada video. */
export interface Edit {
  version: 2;
  revision: number;
  createdAt: string;
  source: {
    /** Archivo original, dentro de la carpeta del video. Nunca se modifica. */
    file: string;
    /** Nombre con el que se importó. */
    name: string;
    duration: number;
    /** Medidas como se ve el video, con la rotación ya aplicada. */
    width: number;
    height: number;
    fps: number;
  };
  format: Format;
  /** Dónde se encuadra el recorte a lo largo del eje libre: 0 al inicio, 0.5 centrado, 1 al final. */
  crop: number;
  words: Word[];
  cuts: Cut[];
  cutTypes: Record<CutType, boolean>;
  silence: {
    minDuration: number;
    /** Segundos de pausa que se dejan a cada lado de un silencio cortado. */
    margin: number;
    /** Pausas medidas en el audio (siempre desde 0,2 s). null si aún no se detectan. */
    found: Range[] | null;
  };
  subtitles: {
    style: SubtitleStyle;
    groups: SubtitleGroup[];
    /** Lo que la persona quitó (reloj del original): no vuelve aunque cambien los cortes o se transcriba de nuevo. */
    removed: Range[];
  };
  motions: Motion[];
  motionStyle: MotionStyle;
}

export interface Project {
  id: string;
  name: string;
  createdAt: string;
  language: Language;
  glossary: string[];
  provider: ProviderId;
}

export interface ProjectSummary extends Project {
  videoCount: number;
}

export type JobType = "transcribe" | "cuts" | "motions" | "matte" | "export";
export type CutMethod = "silence" | "agent";

export interface Job {
  id: string;
  videoId: string;
  type: JobType;
  status: "queued" | "running" | "done" | "failed";
  /** De 0 a 1. */
  progress: number;
  /** Qué hace ahora: descargando, transcribiendo, silencios, agente... */
  phase: string | null;
  methods?: CutMethod[];
  error: ApiError | null;
}

export interface Video {
  id: string;
  edit: Edit;
  /** El último trabajo de cada tipo. */
  jobs: Job[];
  exported: boolean;
  /** Revisión de edit.json con la que se hizo el MP4 listo, para saber si quedó atrás. */
  exportedRevision: number | null;
}

interface Tool {
  available: boolean;
  version: string | null;
}
export interface Health {
  ok: boolean;
  tools: Record<"ffmpeg" | "hyperframes" | "whisper" | "claude" | "gemini", Tool>;
}

/** Lo que PATCH /videos/:v/edit puede cambiar. `revision` es la que se leyó. */
export interface EditPatch {
  revision: number;
  cuts?: (Partial<Cut> & Pick<Cut, "start" | "end">)[];
  cutTypes?: Partial<Record<CutType, boolean>>;
  silence?: Partial<Pick<Edit["silence"], "minDuration" | "margin">>;
  groups?: (Partial<SubtitleGroup> & { id: string; text?: string })[];
  subtitleStyle?: Partial<SubtitleStyle>;
  /** Trae de vuelta las líneas que la persona quitó. */
  restoreSubtitles?: boolean;
  format?: Format;
  crop?: number;
  /** La lista completa: lo que lleva un id conocido se cambia, lo que no, se agrega; lo que falta se quita. */
  motions?: (Partial<Omit<Motion, "fields">> & { fields?: Partial<MotionFields> })[];
  motionStyle?: Partial<MotionStyle>;
}

/** Tramos del original con silueta lista, y el archivo de cada uno. */
export interface Matte extends Range {
  file: string;
}
export interface ProjectImage {
  id: string;
}

export type ErrorCode =
  | "forbidden_host"
  | "forbidden_origin"
  | "invalid_request"
  | "not_found"
  | "unreadable_file"
  | "no_video"
  | "no_audio"
  | "too_long"
  | "disk_full"
  | "tool_missing"
  | "export_failed"
  | "revision_conflict"
  | "nothing_to_undo"
  | "no_transcript"
  | "whisper_unavailable"
  | "transcribe_failed"
  | "provider_missing"
  | "provider_failed"
  | "unsupported_image"
  | "image_too_big"
  | "matte_failed"
  | "internal";

export interface ApiError {
  code: ErrorCode;
  message: string;
}
