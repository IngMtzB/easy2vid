import type { Word } from "../shared/api.ts";

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");

/** Separa la puntuación de los bordes para devolverla intacta al corregir. */
function split(text: string): [string, string, string] {
  const [, lead = "", core = "", trail = ""] = text.match(/^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/su) ?? [];
  return [lead, core, trail];
}

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(
        (row[j] ?? 0) + 1,
        (next[j - 1] ?? 0) + 1,
        (row[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    row = next;
  }
  return row[b.length] ?? 0;
}

const startsSentence = (words: Word[], i: number) => i === 0 || /[.!?¿¡…]["')\]]*$/.test(words[i - 1]?.text ?? "");

/**
 * Pone cada término del glosario como lo escribió la persona.
 * - Si solo cambian mayúsculas ("espinaverde"), se corrige siempre.
 * - Si está cerca ("Cloud" por "Claude"), solo cuando empieza con mayúscula en medio de una frase: así una palabra
 *   común y correcta ("cloud", "clause") nunca se toca. Es una apuesta conservadora: algún error se queda.
 */
export function applyGlossary(words: Word[], glossary: string[]): Word[] {
  const out = words.map((w) => ({ ...w }));
  const entries = glossary
    .map((g) => g.split(/\s+/).filter(Boolean))
    .filter((tokens) => tokens.length > 0)
    .sort((a, b) => b.length - a.length);
  const done = new Set<number>();

  for (const tokens of entries) {
    const target = fold(tokens.join(""));
    for (let i = 0; i + tokens.length <= out.length; i++) {
      const window = out.slice(i, i + tokens.length);
      if (window.some((_, k) => done.has(i + k))) continue;
      const cores = window.map((w) => split(w.text)[1]);
      const heard = fold(cores.join(""));
      const exact = cores.every((core, k) => core.toLowerCase() === tokens[k]?.toLowerCase());
      const limit = target.length < 5 ? 0 : Math.floor(target.length / 3);
      const near =
        limit > 0 &&
        heard[0] === target[0] &&
        distance(heard, target) <= limit &&
        !startsSentence(out, i) &&
        cores.every((core) => /^\p{Lu}/u.test(core));
      if (!exact && !near) continue;
      window.forEach((w, k) => {
        const [lead, , trail] = split(w.text);
        w.text = `${lead}${tokens[k]}${trail}`;
        done.add(i + k);
      });
    }
  }
  return out;
}
