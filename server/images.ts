import { cp, mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Readable } from "node:stream";
import { AppError } from "./errors.ts";
import { newId } from "./store.ts";

export const IMAGES_DIR = "images";
export const MAX_IMAGE = 10 * 1024 * 1024;
/** El id de una imagen es su nombre de archivo: un id generado y la extensión que le toca por su contenido. */
export const IMAGE_ID_PATTERN = "^[0-9a-f]{16}\\.(png|jpg|webp)$";
const IMAGE_ID = new RegExp(IMAGE_ID_PATTERN);

/** El tipo se saca de los primeros bytes, no del nombre ni de lo que diga el navegador. SVG y lo demás se rechaza. */
export function imageKind(head: Buffer): "png" | "jpg" | "webp" | null {
  if (head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return "jpg";
  if (head.subarray(0, 4).toString("latin1") === "RIFF" && head.subarray(8, 12).toString("latin1") === "WEBP")
    return "webp";
  return null;
}

export async function listImages(projectDir: string): Promise<string[]> {
  try {
    return (await readdir(join(projectDir, IMAGES_DIR))).filter((name) => IMAGE_ID.test(name)).sort();
  } catch {
    return [];
  }
}

/** Guarda lo que llegó si es PNG, JPEG o WebP de hasta 10 MB. Si no, no queda nada. */
export async function saveImage(projectDir: string, body: Readable): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  // Si es demasiado grande se sigue leyendo (sin guardar) para poder responder con el motivo.
  for await (const chunk of body) {
    size += (chunk as Buffer).length;
    if (size <= MAX_IMAGE) chunks.push(chunk as Buffer);
  }
  if (size > MAX_IMAGE) throw new AppError("image_too_big", "The image is larger than 10 MB");
  const data = Buffer.concat(chunks);
  const kind = imageKind(data);
  if (!kind) throw new AppError("unsupported_image", "The file is not a PNG, JPEG or WebP image");
  const id = `${newId()}.${kind}`;
  await mkdir(join(projectDir, IMAGES_DIR), { recursive: true });
  await writeFile(join(projectDir, IMAGES_DIR, id), data);
  return id;
}

export const imagePath = (projectDir: string, id: string) => join(projectDir, IMAGES_DIR, id);

/** Para exportar: las imágenes del proyecto se copian a la carpeta del video, de donde las lee la composición. */
export async function stageImages(projectDir: string, videoDir: string): Promise<string[]> {
  await rm(join(videoDir, IMAGES_DIR), { recursive: true, force: true, maxRetries: 5 });
  const images = await listImages(projectDir);
  if (images.length) await mkdir(join(videoDir, IMAGES_DIR), { recursive: true });
  for (const id of images) await cp(imagePath(projectDir, id), join(videoDir, IMAGES_DIR, id));
  return images;
}
