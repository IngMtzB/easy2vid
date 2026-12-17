import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, open, readdir, readFile, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import type { Edit, Project, ProjectSummary } from "../shared/api.ts";
import { AppError } from "./errors.ts";

// <home>/projects/<proyecto>/project.json
// <home>/projects/<proyecto>/videos/<video>/{edit.json, original.*, export.mp4}
// <home>/tmp/<importación en curso>/

export const ID_PATTERN = "^[0-9a-f]{16}$";
const ID = new RegExp(ID_PATTERN);
export const newId = () => randomBytes(8).toString("hex");

/** En Windows el cambio de nombre falla mientras alguien (un lector, el antivirus) tiene abierto el archivo. */
export async function renameRetrying(from: string, to: string): Promise<void> {
  const deadline = Date.now() + 5000;
  for (;;) {
    try {
      return await rename(from, to);
    } catch (error) {
      const { code } = error as NodeJS.ErrnoException;
      if (Date.now() > deadline || (code !== "EPERM" && code !== "EBUSY" && code !== "EACCES")) throw error;
      await sleep(10);
    }
  }
}

/** Escribe completo o no escribe: un corte de luz deja el archivo anterior intacto. */
export async function writeJson(file: string, data: unknown): Promise<void> {
  const temp = `${file}.${newId()}.tmp`;
  try {
    const handle = await open(temp, "w");
    try {
      await handle.writeFile(`${JSON.stringify(data, null, 2)}\n`);
      await handle.sync();
    } finally {
      await handle.close();
    }
    await renameRetrying(temp, file);
  } catch (error) {
    await rm(temp, { force: true });
    throw error;
  }
}

const readJson = async (file: string) => JSON.parse(await readFile(file, "utf8"));

/** Nombres de subcarpetas con forma de id; lista vacía si la carpeta aún no existe. */
async function ids(dir: string): Promise<string[]> {
  try {
    return (await readdir(dir)).filter((name) => ID.test(name));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

export async function readEdit(videoDir: string): Promise<Edit> {
  const edit: Edit = await readJson(join(videoDir, "edit.json"));
  if (edit.version !== 1) throw new Error(`Unsupported edit.json version: ${edit.version}`);
  return edit;
}

export class Store {
  readonly tmp: string;
  readonly #projects: string;

  constructor(home: string) {
    this.tmp = join(home, "tmp");
    this.#projects = join(home, "projects");
  }

  #projectDir(id: string): string {
    const dir = join(this.#projects, id);
    if (!ID.test(id) || !existsSync(join(dir, "project.json"))) throw new AppError("not_found", "Project not found");
    return dir;
  }

  async createProject(name: string): Promise<ProjectSummary> {
    const project: Project = { id: newId(), name, createdAt: new Date().toISOString() };
    const dir = join(this.#projects, project.id);
    await mkdir(dir, { recursive: true });
    await writeJson(join(dir, "project.json"), project);
    return { ...project, videoCount: 0 };
  }

  async listProjects(): Promise<ProjectSummary[]> {
    const found = (await ids(this.#projects)).filter((id) => existsSync(join(this.#projects, id, "project.json")));
    const projects = await Promise.all(
      found.map(async (id): Promise<ProjectSummary> => {
        const dir = join(this.#projects, id);
        return { ...(await readJson(join(dir, "project.json"))), videoCount: (await ids(join(dir, "videos"))).length };
      }),
    );
    return projects.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async listVideos(projectId: string): Promise<{ id: string; dir: string; edit: Edit }[]> {
    const root = join(this.#projectDir(projectId), "videos");
    const videos = await Promise.all(
      (await ids(root)).map(async (id) => ({ id, dir: join(root, id), edit: await readEdit(join(root, id)) })),
    );
    return videos.sort((a, b) => b.edit.createdAt.localeCompare(a.edit.createdAt));
  }

  async videoDir(id: string): Promise<string> {
    if (ID.test(id)) {
      for (const project of await ids(this.#projects)) {
        const dir = join(this.#projects, project, "videos", id);
        if (existsSync(join(dir, "edit.json"))) return dir;
      }
    }
    throw new AppError("not_found", "Video not found");
  }

  /** Publica de una vez la carpeta de una importación terminada. */
  async addVideo(projectId: string, id: string, readyDir: string): Promise<void> {
    const root = join(this.#projectDir(projectId), "videos");
    await mkdir(root, { recursive: true });
    await renameRetrying(readyDir, join(root, id));
  }
}
