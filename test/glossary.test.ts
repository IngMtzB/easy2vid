import { expect, test } from "vitest";
import { applyGlossary } from "../server/glossary.ts";
import type { Word } from "../shared/api.ts";

const words = (text: string): Word[] => text.split(" ").map((t, i) => ({ id: `w${i}`, text: t, start: i, end: i + 1 }));
const fix = (text: string, glossary: string[]) =>
  applyGlossary(words(text), glossary)
    .map((w) => w.text)
    .join(" ");

test("corrige las mayúsculas y conserva la puntuación", () => {
  expect(fix("en el vivero espinaverde, encontré uno", ["Espinaverde"])).toBe("en el vivero Espinaverde, encontré uno");
  expect(fix("¿espinaverde? sí", ["Espinaverde"])).toBe("¿Espinaverde? sí");
});

test("corrige un parecido con mayúscula en medio de la frase", () => {
  expect(fix("hablé con Cloud ayer", ["Claude"])).toBe("hablé con Claude ayer");
});

test("nunca cambia una palabra común que está bien", () => {
  expect(fix("guardo todo en el cloud", ["Claude"])).toBe("guardo todo en el cloud");
  expect(fix("la clause dice", ["Claude"])).toBe("la clause dice");
  expect(fix("Cloud es una nube", ["Claude"])).toBe("Cloud es una nube");
  expect(fix("el cactus grande", ["Cactus Grande Co", "Cacto"])).toBe("el cactus grande");
});

test("un término puede tener varias palabras", () => {
  expect(fix("fui al vivero espina verde hoy", ["Espina Verde"])).toBe("fui al vivero Espina Verde hoy");
  expect(fix("el Vivero Espinaverda abre", ["Vivero Espinaverde"])).toBe("el Vivero Espinaverde abre");
  expect(fix("el vivero grande abre", ["Vivero Espinaverde"])).toBe("el vivero grande abre");
});

test("no toca los tiempos ni los ids", () => {
  const [word] = applyGlossary(words("espinaverde"), ["Espinaverde"]);
  expect(word).toEqual({ id: "w0", text: "Espinaverde", start: 0, end: 1 });
});
