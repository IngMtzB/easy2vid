import { mkdir, rm } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { buildApp } from "./app.ts";

const home = resolve(process.env.EASY2VID_HOME || join(homedir(), "easy2vid"));
const port = Number(process.env.EASY2VID_PORT || 4810);
await mkdir(home, { recursive: true });

const app = await buildApp(home, { dev: process.argv.includes("--dev") });
try {
  await app.listen({ host: "127.0.0.1", port });
} catch (error) {
  console.error(
    (error as NodeJS.ErrnoException).code === "EADDRINUSE"
      ? `El puerto ${port} está ocupado. Cierra la otra instancia o elige otro con EASY2VID_PORT.`
      : error,
  );
  process.exit(1);
}
// Importaciones que quedaron a medias. Después de ocupar el puerto, para no tocar las de otra instancia.
await rm(join(home, "tmp"), { recursive: true, force: true, maxRetries: 5 });
console.log(`easy2vid: http://localhost:${port}\nDatos: ${home}`);

for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => app.close().then(() => process.exit()));
