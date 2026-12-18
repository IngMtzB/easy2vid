import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { migrateEdit, newEdit } from "../server/model.ts";
import { applyPatch } from "../server/patch.ts";
import { groupWords, regroup } from "../server/subtitles.ts";
import type { Cut, Edit, SubtitleGroup } from "../shared/api.ts";
import { compositionHtml } from "../shared/composition.ts";
import { groupMoment, tieKeys } from "../shared/subtitles.ts";
import { editKept, finalToSource } from "../shared/timeline.ts";
import { fixedTranscriber, startApp, TRANSCRIPT } from "./harness.ts";

const base = newEdit({ file: "original.mp4", name: "c.mp4", duration: 30, width: 720, height: 1280, fps: 30 }, "9:16");
const group = (extra: Partial<SubtitleGroup> = {}): SubtitleGroup => ({
  id: "g1",
  cover: { start: 9.9, end: 12.5 },
  start: 10,
  end: 12,
  words: [
    { text: "hola", start: 10, end: 10.5 },
    { text: "amigos", start: 10.5, end: 11.2 },
    { text: "míos", start: 11.2, end: 12 },
  ],
  edited: false,
  ...extra,
});
const cut = (start: number, end: number, on = true): Cut => ({
  id: `c${start}`,
  type: "manual",
  start,
  end,
  reason: "",
  on,
  edited: true,
});
const withSubs = (cuts: Cut[], g = group()): Edit => ({ ...base, cuts, subtitles: { ...base.subtitles, groups: [g] } });
const tiles = (edit: Edit) =>
  [
    ...compositionHtml(edit).matchAll(
      /<div id="s(\d+)t\d+" [^>]*data-start="([\d.]+)" data-duration="([\d.]+)"[^>]*><p>(.*?)<\/p>/g,
    ),
  ].map((m) => ({ n: Number(m[1]), start: Number(m[2]), dur: Number(m[3]), html: m[4] as string }));
/** Lo que ocupa cada línea: de dónde a dónde, uniendo sus piezas. */
const subs = (edit: Edit) => {
  const lines = new Map<number, [number, number]>();
  for (const p of tiles(edit)) {
    const [from, to] = lines.get(p.n) ?? [p.start, p.start];
    lines.set(p.n, [Math.min(from, p.start), Math.max(to, p.start + p.dur)]);
  }
  return [...lines.values()].map(([from, to]) => [from, Math.round((to - from) * 1e4) / 1e4]);
};

describe("subtítulos en la composición", () => {
  test("cada línea son piezas seguidas, sin solaparse, con una palabra encendida; sin animaciones ni GSAP", () => {
    const html = compositionHtml(withSubs([]));
    const parts = tiles(withSubs([]));
    expect(parts.map((p) => [p.start, p.dur])).toEqual([
      [10, 0.5],
      [10.5, 0.7],
      [11.2, 0.8],
    ]);
    expect(parts.map((p) => p.html)).toEqual([
      '<span class="on">hola</span> <span>amigos</span> <span>míos</span>',
      '<span>hola</span> <span class="on">amigos</span> <span>míos</span>',
      '<span>hola</span> <span>amigos</span> <span class="on">míos</span>',
    ]);
    expect(html).not.toMatch(/@keyframes|animation:|gsap|studio/i);
    expect(html).not.toMatch(/scale\(|\.hl /);
    expect(html).toMatch(/id="root"[^>]* data-no-timeline /);
  });

  test("la palabra sigue encendida hasta que empieza la siguiente, salvo en una pausa de verdad", () => {
    const g = group({
      end: 13,
      words: [
        { text: "uno", start: 10, end: 10.3 },
        { text: "dos", start: 10.4, end: 10.7 }, // hueco de 0,1 s: sigue encendida
        { text: "tres", start: 11.5, end: 12 }, // hueco de 0,8 s: se apaga y la línea queda simple
      ],
    });
    const parts = tiles(withSubs([], g));
    expect(parts.map((p) => [p.start, Math.round(p.dur * 100) / 100, p.html.includes("on")])).toEqual([
      [10, 0.4, true],
      [10.4, 0.3, true],
      [10.7, 0.8, false],
      [11.5, 0.5, true],
      [12, 1, false],
    ]);
    for (const [i, p] of parts.entries())
      if (i)
        expect(p.start).toBeCloseTo(
          (parts[i - 1] as { start: number; dur: number }).start + (parts[i - 1] as { dur: number }).dur,
          3,
        );
  });

  test("mover el inicio o el final de la línea no destruye sus palabras: la línea se ve y al volver sale igual", () => {
    const original = JSON.stringify(tiles(withSubs([])));
    for (const [start, end] of [
      [11.9, 12],
      [10, 10.05],
      [10, 12],
    ] as const) {
      const moved = withSubs([], group({ start, end }));
      expect(subs(moved).length).toBe(1);
      expect(subs(moved)[0]?.[0]).toBeCloseTo(start, 3);
      expect(tiles(moved).every((p) => p.html.includes("hola") && p.html.includes("míos"))).toBe(true);
      expect(tiles(moved).some((p) => p.html.includes("on"))).toBe(true);
    }
    expect(JSON.stringify(tiles(withSubs([], group({ start: 10, end: 12 }))))).toBe(original);
  });

  test("el tiempo de la línea sigue al audio: restaurar un corte no la desfasa", () => {
    const cuts = [cut(2, 4), cut(20, 22)];
    expect(subs(withSubs(cuts))).toEqual([[8, 2]]); // 10 - 2 s cortados antes
    expect(subs(withSubs([cut(2, 4, false), cut(20, 22)]))).toEqual([[10, 2]]); // restaurado: vuelve a su sitio
    for (const edit of [withSubs(cuts), withSubs([cut(2, 4, false)]), withSubs([cut(2, 6), cut(11.5, 11.6)])]) {
      const kept = editKept(edit);
      const [[at]] = subs(edit) as [[number, number]];
      // Lo que se oye en ese instante final es exactamente el audio original donde empieza la línea.
      expect(finalToSource(kept, at)).toBeCloseTo(10, 3);
    }
  });

  test("un corte dentro de la línea quita las palabras cortadas y junta las demás", () => {
    const edit = withSubs([cut(10.5, 11.2)]);
    const html = compositionHtml(edit);
    expect(html).not.toContain("amigos");
    expect(tiles(edit).every((p) => p.html.replace(/<[^>]+>/g, "") === "hola míos")).toBe(true);
    expect(tiles(edit).filter((p) => p.html.includes("on"))).toHaveLength(2);
    expect(subs(edit)).toEqual([[10, 1.3]]);
  });

  test("una línea que cae entera en un corte desaparece", () => {
    expect(subs(withSubs([cut(9, 13)]))).toEqual([]);
  });

  test("posición, apariencia de todas y apariencia de una", () => {
    const edit = withSubs([], group({ style: { preset: "box", y: 0.12 } }));
    edit.subtitles.style = { preset: "pop", y: 0.5 };
    const html = compositionHtml({
      ...edit,
      subtitles: {
        ...edit.subtitles,
        groups: [
          edit.subtitles.groups[0] as SubtitleGroup,
          group({ id: "g2", start: 14, end: 15, words: [{ text: "x", start: 14, end: 15 }] }),
        ],
      },
    });
    expect(html).toMatch(/class="clip sub sub-box"[^>]*style="top:12%"/);
    expect(html).toMatch(/class="clip sub sub-pop"[^>]*style="top:50%"/);
    for (const preset of ["clean", "box", "pop"]) expect(html).toContain(`.sub-${preset} {`);
  });

  test("escapa el texto de la persona y de la transcripción, y un estilo raro no pasa", () => {
    const evil = `<img src=x onerror=alert(1)> & "q" 'a' </div><script>x</script>`;
    const g = group({
      words: [{ text: evil, start: 10, end: 11 }],
      style: { preset: 'x"><script>' as never, y: Number.NaN },
    });
    const html = compositionHtml(withSubs([], g));
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<script>");
    expect(html).toContain(
      "&lt;img src=x onerror=alert(1)&gt; &amp; &quot;q&quot; &#39;a&#39; &lt;/div&gt;&lt;script&gt;x&lt;/script&gt;",
    );
    expect(html).toContain("sub-clean");
  });
});

describe("agrupar palabras", () => {
  test("líneas cortas que cortan en las pausas y no estiran la última palabra", () => {
    const words = TRANSCRIPT.map((w, i) => ({ ...w, id: `w${i}` }));
    const groups = groupWords(words);
    expect(groups.length).toBeGreaterThan(15);
    for (const g of groups) {
      expect(g.words.length).toBeLessThanOrEqual(5);
      expect(g.end).toBeGreaterThan(g.start);
      expect(g.words.every((w) => w.start >= g.start && w.end <= g.end + 1e-6)).toBe(true);
    }
    // "de," dura 0,8 s en whisper porque cubre una pausa; aquí se limita a lo que se dice.
    const stretched = groups.flatMap((g) => g.words).find((w) => w.text === "de,");
    expect((stretched?.end ?? 9) - (stretched?.start ?? 0)).toBeLessThan(0.5);
  });
});

describe("líneas sobre lo que queda tras los cortes", () => {
  const words = TRANSCRIPT.map((w, i) => ({ ...w, id: `w${i}` }));
  const full = { ...base, source: { ...base.source, duration: 38 }, words };
  const lines = (edit: Edit) => edit.subtitles.groups.map((g) => g.words.map((w) => w.text).join(" "));
  const cutting = (start: number, end: number, on = true): Edit => ({ ...full, cuts: [{ ...cut(start, end), on }] });

  test("ninguna línea cruza un corte ni queda a medias", () => {
    const edit = regroup(cutting(3.5, 6));
    const kept = editKept(edit);
    for (const g of edit.subtitles.groups) {
      const final = (s: number) => kept.find((k) => s >= k.start - 1e-6 && s <= k.end + 1e-6);
      // La primera y la última palabra de la línea están en el mismo tramo que se conserva.
      expect(final(g.words[0]?.start ?? 0)).toBe(final(g.words.at(-1)?.start ?? 0));
    }
    expect(lines(edit).join(" ")).not.toContain("tres cosas sobre los"); // lo cortado ya no está
  });

  test("una línea no termina con una palabra colgada si la frase sigue", () => {
    const edit = regroup(full);
    const hanging = /^(el|la|los|las|un|una|de|del|al|a|en|con|por|para|y|o|que|se)$/i;
    const found = edit.subtitles.groups.flatMap((g, i) => {
      const last = g.words.at(-1);
      const next = edit.subtitles.groups[i + 1];
      const close = next && next.start - (last?.end ?? 0) < 0.3 && g.words.length > 1;
      return close && last && hanging.test(last.text) ? [last.text] : [];
    });
    expect(found).toEqual([]);
  });

  test("cada línea se queda en pantalla lo suficiente para leerla, salvo que lo siguiente ya empiece", () => {
    const groups = regroup(full).subtitles.groups;
    for (const [i, g] of groups.entries()) {
      const next = groups[i + 1];
      if (next && next.start - g.end < 0.01) continue;
      if (g.end >= 37.6) continue;
      expect(g.end - g.start).toBeGreaterThanOrEqual(0.7);
    }
  });

  test("restaurar un corte devuelve sus palabras, y apagarlo otra vez las quita", () => {
    const original = lines(regroup(full));
    const off = regroup(cutting(3.5, 6));
    expect(lines(off).join(" ").split(" ").length).toBeLessThan(original.join(" ").split(" ").length);
    const back = regroup(cutting(3.5, 6, false));
    expect(lines(back)).toEqual(original);
  });

  test("las líneas editadas no se tocan y sus palabras no se repiten", () => {
    const first = regroup(full);
    const mine = { ...(first.subtitles.groups[3] as SubtitleGroup), edited: true };
    const edit = regroup({
      ...cutting(8, 9),
      subtitles: { ...first.subtitles, groups: first.subtitles.groups.map((g) => (g.id === mine.id ? mine : g)) },
    });
    expect(edit.subtitles.groups.find((g) => g.id === mine.id)).toEqual(mine);
    const start = mine.words[0]?.start;
    expect(edit.subtitles.groups.filter((g) => g.words.some((w) => w.start === start))).toHaveLength(1);
  });

  test("una línea quitada a mano sigue quitada aunque cambien los cortes, se cubra con un corte que se apaga, o se transcriba de nuevo", () => {
    const first = regroup(full);
    const [removed] = first.subtitles.groups.slice(5, 6) as SubtitleGroup[];
    const gone = (removed as SubtitleGroup).words.map((w) => w.text).join(" ");
    const range = { start: (removed as SubtitleGroup).start, end: (removed as SubtitleGroup).end };
    const without = {
      ...first,
      subtitles: { ...first.subtitles, groups: first.subtitles.groups.filter((g) => g !== removed), removed: [range] },
    };
    const covered = regroup({ ...without, cuts: [cut(range.start - 0.1, range.end + 0.1)] });
    const uncovered = regroup({ ...covered, cuts: [{ ...cut(range.start - 0.1, range.end + 0.1), on: false }] });
    const again = regroup({ ...uncovered, words: words.map((w, i) => ({ ...w, id: `n${i}` })) }); // otros ids
    for (const edit of [regroup({ ...without, cuts: [cut(20, 21)] }), covered, uncovered, again])
      expect(lines(edit).join(" | ")).not.toContain(gone);
    // y con todas quitadas no vuelve ninguna
    const none = { ...first, subtitles: { ...first.subtitles, groups: [], removed: [{ start: 0, end: 38 }] } };
    expect(regroup({ ...none, cuts: [cut(20, 21)] }).subtitles.groups).toEqual([]);
  });

  test("la ventana de una línea editada es exactamente la que se puso; la automática llega hasta su última palabra", () => {
    const end = (edit: Edit) => Math.max(...tiles(edit).map((p) => p.start + p.dur));
    expect(end(withSubs([], group({ edited: true, end: 10.3 })))).toBeCloseTo(10.3, 3);
    expect(end(withSubs([], group({ edited: true, end: 14 })))).toBeCloseTo(14, 3);
    expect(end(withSubs([], group({ edited: false, end: 10.3 })))).toBeCloseTo(12, 3);
  });

  test("las piezas no se solapan aunque las palabras tengan duración cero o se pisen", () => {
    const g = group({
      words: [
        { text: "a", start: 10, end: 10 },
        { text: "b", start: 10, end: 10.6 },
        { text: "c", start: 10.3, end: 10.4 },
        { text: "d", start: 11, end: 11.5 },
      ],
    });
    const parts = tiles(withSubs([], g));
    for (const [i, p] of parts.entries()) {
      const prev = parts[i - 1];
      if (prev) expect(p.start).toBeGreaterThanOrEqual(prev.start + prev.dur - 1e-3);
    }
  });
});

describe("lo que cubre una línea es aparte de su ventana", () => {
  const spec: [string, number, number][] = [
    ["Hola,", 2.76, 3.2],
    ["qué", 3.2, 3.5],
    ["gusto", 3.5, 3.9],
    ["saludarte,", 3.9, 4.67],
    ["hoy", 4.5, 4.7], // whisper solapa la palabra anterior
    ["te", 4.7, 4.8],
    ["cuento", 4.8, 5.1],
    ["tres", 5.1, 5.5],
    ["cosas.", 5.5, 6],
  ];
  const W = spec.map(([text, start, end], i) => ({ id: `w${i}`, text, start, end }));
  const fresh = () => regroup({ ...base, words: W, source: { ...base.source, duration: 38 } });
  const patch = (e: Edit, p: object) => applyPatch(e, { revision: e.revision, ...p }, "es");
  /** Cambia una línea y deja las demás como están. */
  const change = (e: Edit, id: string, c: object) =>
    patch(e, { groups: e.subtitles.groups.map((g) => (g.id === id ? { ...g, ...c } : g)) });
  const remove = (e: Edit, id: string) => patch(e, { groups: e.subtitles.groups.filter((g) => g.id !== id) });
  const toggle = (e: Edit) => patch(e, { cutTypes: { retake: !e.cutTypes.retake } });
  const texts = (e: Edit) => e.subtitles.groups.map((g) => g.words.map((w) => w.text).join(" "));
  const count = (e: Edit, word: string) =>
    texts(e)
      .join(" ")
      .split(" ")
      .filter((x) => x === word).length;

  test("partimos de dos líneas", () => {
    expect(texts(fresh())).toEqual(["Hola, qué gusto saludarte,", "hoy te cuento tres cosas."]);
  });

  test("acortar el final de una línea y cambiar un corte no repite sus palabras", () => {
    const e0 = fresh();
    const second = e0.subtitles.groups[1] as SubtitleGroup;
    const e1 = toggle(change(e0, second.id, { end: 5.1 }));
    expect(count(e1, "tres")).toBe(1);
    expect(count(e1, "cosas.")).toBe(1);
    expect(texts(e1)).toHaveLength(2);
  });

  test("mover el inicio más allá de algunas palabras, y volver, tampoco las repite", () => {
    const e0 = fresh();
    const second = e0.subtitles.groups[1] as SubtitleGroup;
    const later = toggle(change(e0, second.id, { start: 5.2 }));
    expect(count(later, "hoy")).toBe(1);
    expect(count(later, "cosas.")).toBe(1);
    const back = toggle(change(later, second.id, { start: second.start }));
    expect(texts(back)).toEqual(texts(e0));
  });

  test("quitar la línea acortada: sus palabras no vuelven al cambiar un corte", () => {
    const e0 = fresh();
    const second = e0.subtitles.groups[1] as SubtitleGroup;
    const e1 = toggle(remove(change(e0, second.id, { end: 5.1 }), second.id));
    expect(texts(e1)).toEqual(["Hola, qué gusto saludarte,"]);
  });

  test("quitar la primera línea no le quita palabras a la siguiente, que empieza antes de que ella acabe", () => {
    const e0 = fresh();
    const e1 = toggle(remove(e0, (e0.subtitles.groups[0] as SubtitleGroup).id));
    expect(texts(e1)).toEqual(["hoy te cuento tres cosas."]);
  });

  test("quitar a una vecina no toca la línea editada", () => {
    const e0 = fresh();
    const [a, b] = e0.subtitles.groups as [SubtitleGroup, SubtitleGroup];
    const e1 = toggle(remove(change(e0, b.id, { text: "hoy mismo", end: 5 }), a.id));
    expect(e1.subtitles.groups).toHaveLength(1);
    expect(e1.subtitles.groups[0]).toMatchObject({ id: b.id, edited: true, end: 5 });
    expect(e1.subtitles.groups[0]?.cover).toEqual(b.cover);
  });

  test("tras transcribir de nuevo (otros ids, tiempos algo corridos) siguen cubiertas y quitadas las mismas palabras", () => {
    const e0 = fresh();
    const [a, b] = e0.subtitles.groups as [SubtitleGroup, SubtitleGroup];
    const edited = change(e0, b.id, { end: 5.1 });
    const shifted = W.map((w, i) => ({
      ...w,
      id: `n${i}`,
      start: w.start + (i % 2 ? 0.05 : -0.04),
      end: w.end + 0.03,
    }));
    const again = regroup({ ...edited, words: shifted });
    expect(count(again, "tres")).toBe(1);
    expect(texts(again)).toHaveLength(2);
    const deleted = regroup({ ...remove(edited, a.id), words: shifted });
    expect(texts(deleted)).toEqual(["hoy te cuento tres cosas."]); // la editada sigue; la quitada no vuelve
  });

  test("restaurar lo quitado vuelve a generar todas las líneas", () => {
    const e0 = fresh();
    const gone = remove(e0, (e0.subtitles.groups[0] as SubtitleGroup).id);
    expect(gone.subtitles.removed).not.toEqual([]);
    const back = patch(gone, { restoreSubtitles: true });
    expect(back.subtitles.removed).toEqual([]);
    expect(texts(back)).toEqual(texts(e0));
  });

  test("un edit.json anterior: cubre lo que dicen sus palabras, o su ventana si no tiene; lo quitado sigue valiendo", () => {
    const e0 = fresh();
    const old = (groups: object[], removed?: object[]) =>
      migrateEdit({
        ...e0,
        subtitles: { style: e0.subtitles.style, groups, ...(removed ? { removed } : {}) },
      } as never);
    const noCover = e0.subtitles.groups.map(({ cover, ...g }) => g);
    const migrated = old(noCover);
    expect(migrated.subtitles.groups.map((g) => g.cover)).toEqual(e0.subtitles.groups.map((g) => g.cover));
    expect(migrated.subtitles.removed).toEqual([]);
    const empty = old([{ id: "a", start: 7, end: 8, words: [], edited: true }]);
    expect(empty.subtitles.groups[0]?.cover).toEqual({ start: 7, end: 8 });
    const keeps = regroup(old([], [{ start: 2.76, end: 4.2 }]));
    expect(texts(keeps)).toEqual(["hoy te cuento tres cosas."]);
  });

  test("al azar: ediciones de ventana, quitar, cambiar cortes y deshacer; ninguna palabra sale en dos líneas ni se pierde una intacta", () => {
    let seed = 7;
    const rnd = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    const key = (w: { text: string; start: number }) => `${w.text}@${Math.round(w.start * 100)}`;
    let state = { edit: fresh(), deleted: new Set<string>() };
    const history: (typeof state)[] = [];
    for (let step = 0; step < 300; step++) {
      const groups = state.edit.subtitles.groups;
      const g = groups[rnd(groups.length) || 0];
      const op = rnd(6);
      const before = state;
      if (op === 0 && g) state = { ...state, edit: change(state.edit, g.id, { end: g.start + 0.05 + rnd(300) / 100 }) };
      else if (op === 1 && g)
        state = { ...state, edit: change(state.edit, g.id, { start: Math.max(0, g.start + (rnd(200) - 100) / 50) }) };
      else if (op === 2 && g && groups.length > 1) {
        state = { edit: remove(state.edit, g.id), deleted: new Set([...state.deleted, ...g.words.map(key)]) };
      } else if (op === 3) state = { ...state, edit: toggle(state.edit) };
      else if (op === 4 && history.length) {
        state = history.pop() as typeof state;
        continue;
      } else if (op === 5 && g) state = { ...state, edit: change(state.edit, g.id, { style: { preset: "box" } }) };
      if (state !== before) history.push(before);
      const seen = new Map<string, number>();
      for (const gr of state.edit.subtitles.groups)
        for (const w of gr.words) seen.set(key(w), (seen.get(key(w)) ?? 0) + 1);
      for (const w of W) {
        const n = seen.get(key({ text: w.text, start: w.start })) ?? 0;
        expect(n, `paso ${step} palabra ${w.text}`).toBe(state.deleted.has(key(w)) ? 0 : 1);
      }
    }
  });
});

describe("el momento al que lleva elegir una línea", () => {
  test("cae dentro de lo que se ve de esa línea, también con cortes antes y dentro", () => {
    for (const cuts of [[], [cut(2, 4)], [cut(2, 4), cut(10.5, 11.2)], [cut(9, 10.4)]]) {
      const edit = withSubs(cuts);
      const kept = editKept(edit);
      const moment = groupMoment(group(), kept);
      const visible = tiles(edit).some((p) => p.start <= moment && moment < p.start + p.dur);
      expect(visible, JSON.stringify(cuts.map((c) => [c.start, c.end]))).toBe(true);
    }
  });
});

describe("una palabra dentro de una pausa medida", () => {
  // Whisper situó "me" entera dentro de la pausa: el audio la tiene, así que el subtítulo también.
  const spoken = [
    ["a", 16.4, 16.5],
    ["pegar", 16.5, 16.9],
    ["se", 16.9, 17.18],
    ["me", 17.25, 17.33],
    ["olvidaba", 17.49, 18],
    ["decirles", 18, 18.6],
    ["que", 18.6, 18.8],
  ] as const;
  const words = spoken.map(([text, start, end], i) => ({ id: `w${i}`, text, start, end }));
  const make = (type: Cut["type"], silence = true): Edit => {
    const edit = { ...base, words, cuts: [{ ...cut(17.18, 17.49), type }] };
    return regroup({ ...edit, cutTypes: { ...edit.cutTypes, silence, manual: true } });
  };
  const texts = (edit: Edit) => tiles(edit).map((p) => p.html.replace(/<[^>]+>/g, ""));
  const grouped = (edit: Edit) => edit.subtitles.groups.map((g) => g.words.map((w) => w.text).join(" ")).join(" ");

  test("dentro de un corte de silencio se queda, en orden y con duración visible", () => {
    const edit = make("silence");
    expect(grouped(edit)).toBe("a pegar se me olvidaba decirles que");
    expect(texts(edit).some((x) => x.includes("se me"))).toBe(true);
    const lit = tiles(edit).filter((p) => p.html.includes('class="on">me<'));
    expect(lit).toHaveLength(1);
    expect(lit[0]?.dur).toBeGreaterThan(0.05);
  });

  test("dentro de un corte manual desaparece", () => {
    const edit = make("manual");
    expect(grouped(edit)).toBe("a pegar se olvidaba decirles que");
    expect(texts(edit).join(" ")).not.toContain(" me ");
  });

  test("apagar y encender los silencios deja el mismo texto", () => {
    const on = make("silence");
    const off = make("silence", false);
    expect(grouped(off)).toBe(grouped(on));
    expect(
      regroup({ ...off, cutTypes: { ...off.cutTypes, silence: true } }).subtitles.groups.map((g) =>
        g.words.map((w) => w.text),
      ),
    ).toEqual(on.subtitles.groups.map((g) => g.words.map((w) => w.text)));
  });
});

describe("editar subtítulos por la API", () => {
  let t: Awaited<ReturnType<typeof startApp>>;
  beforeAll(async () => {
    t = await startApp({ transcribe: fixedTranscriber });
  });
  afterAll(() => t.close());

  const setup = async () => {
    const v = await t.video();
    await v.job("transcribe");
    const edit = await v.edit();
    return { v, edit, first: edit.subtitles.groups[0] as SubtitleGroup };
  };

  test("la transcripción deja líneas y ninguna está tocada", async () => {
    const { edit } = await setup();
    expect(edit.subtitles.groups.length).toBeGreaterThan(15);
    expect(edit.subtitles.groups.every((g) => !g.edited)).toBe(true);
    expect(edit.subtitles.style).toEqual({ preset: "clean", y: 0.78 });
  });

  test("cambiar el texto, los tiempos, la posición y el estilo de una línea", async () => {
    const { v, first } = await setup();
    const same = first.words.length;
    expect(
      (await v.patchEdit({ groups: [{ id: first.id, text: first.words.map((w) => w.text.toUpperCase()).join(" ") }] }))
        .status,
    ).toBe(200);
    let g = (await v.edit()).subtitles.groups[0] as SubtitleGroup;
    expect(g.words.map((w) => [w.start, w.end])).toEqual(first.words.map((w) => [w.start, w.end])); // mismas palabras: mismos tiempos
    expect(g.words.map((w) => w.text)).toEqual(first.words.map((w) => w.text.toUpperCase()));
    expect(g.edited).toBe(true);

    await v.patchEdit({
      groups: [
        {
          id: first.id,
          text: "una frase nueva y más larga que antes sí",
          start: 1,
          end: 3,
          style: { preset: "pop", y: 0.2 },
        },
      ],
    });
    g = (await v.edit()).subtitles.groups[0] as SubtitleGroup;
    expect(g.words).toHaveLength(9);
    expect([g.start, g.end, g.style]).toEqual([1, 3, { preset: "pop", y: 0.2 }]);
    expect(g.words[0]?.start).toBe(1);
    expect(g.words.at(-1)?.end).toBe(3);
    expect(same).toBeGreaterThan(0);

    await v.patchEdit({ subtitleStyle: { preset: "box", y: 0.5 } });
    expect((await v.edit()).subtitles.style).toEqual({ preset: "box", y: 0.5 });
    const html = (await t.call("GET", `/api/videos/${v.id}/composition/`)).body.toString();
    expect(html).toContain("sub-pop");
    expect(html).toContain(">frase<");
  });

  test("la ventana pasa por encima de todas las palabras y vuelve: la línea se ve y las palabras no cambian", async () => {
    const { v, first } = await setup();
    const shown = async () => {
      const html = (await t.call("GET", `/api/videos/${v.id}/composition/`)).body.toString();
      const text = first.words.map((w) => w.text).join(" ");
      return [...html.matchAll(/<p>(.*?)<\/p>/g)].some((m) => (m[1] ?? "").replace(/<[^>]+>/g, "") === text);
    };
    const last = first.words.at(-1) as { end: number };
    for (const window of [
      { start: last.end + 0.1, end: last.end + 1 }, // el inicio pasa de todas las palabras
      { start: Math.max(0, first.start - 1), end: Math.max(0.1, first.words[0]?.start ?? 0) - 0.01 }, // el final antes de todas
      { start: first.start, end: first.end },
    ]) {
      expect((await v.patchEdit({ groups: [{ id: first.id, ...window }] })).status).toBe(200);
      const g = (await v.edit()).subtitles.groups.find((x) => x.id === first.id) as SubtitleGroup;
      expect(g.words).toEqual(first.words);
      expect(await shown()).toBe(true);
    }
  });

  test("texto vacío o demasiado largo, ventana invertida: se rechazan", async () => {
    const { v, first, edit } = await setup();
    for (const change of [{ text: " " }, { text: "x".repeat(301) }, { start: 5, end: 4 }, { end: 9999 }])
      expect((await v.patchEdit({ groups: [{ id: first.id, ...change }] })).status).toBe(400);
    expect(await v.edit()).toEqual(edit);
  });

  test("quitar todas las líneas: no vuelven al cambiar un corte, correr el trabajo de cortes ni transcribir de nuevo", async () => {
    const { v } = await setup();
    expect((await v.patchEdit({ groups: [] })).status).toBe(200);
    expect((await v.edit()).subtitles.removed.length).toBeGreaterThan(0);
    await v.patchEdit({ cuts: [{ type: "manual", start: 20, end: 21, on: true, reason: "r" }] });
    expect((await v.edit()).subtitles.groups).toEqual([]);
    await v.job("cuts", { methods: ["silence"] });
    expect((await v.edit()).subtitles.groups).toEqual([]);
    await v.job("transcribe");
    expect((await v.edit()).subtitles.groups).toEqual([]);
  });

  test("deshacer devuelve la línea quitada y la marca a la vez", async () => {
    const { v, edit, first } = await setup();
    await v.patchEdit({ groups: edit.subtitles.groups.slice(1) });
    expect((await v.edit()).subtitles.removed).toHaveLength(1);
    expect((await t.call("POST", `/api/videos/${v.id}/undo`)).status).toBe(200);
    const back = await v.edit();
    expect(back.subtitles.removed).toEqual([]);
    expect(back.subtitles.groups.map((g) => g.id)).toContain(first.id);
    // sin la marca, un cambio de cortes no la vuelve a quitar ni a duplicar
    await v.patchEdit({ cuts: [{ type: "manual", start: 20, end: 21, on: true, reason: "r" }] });
    expect((await v.edit()).subtitles.groups.filter((g) => g.words[0]?.start === first.words[0]?.start)).toHaveLength(
      1,
    );
  });

  test("un edit.json anterior, sin lo quitado, se abre sin nada quitado", () => {
    const { subtitles, ...rest } = base;
    const migrated = migrateEdit({
      ...rest,
      version: 2,
      subtitles: { style: base.subtitles.style, groups: [] },
    } as never);
    expect(migrated.subtitles.removed).toEqual([]);
    expect(migrateEdit({ ...rest, version: 1 } as never).subtitles).toEqual(subtitles);
  });

  test("quitar una línea, y que transcribir de nuevo no pise una línea editada", async () => {
    const { v, edit, first } = await setup();
    const [, removed, ...others] = edit.subtitles.groups;
    expect(removed).toBeDefined();
    expect((await v.patchEdit({ groups: [{ ...first, text: "editada" }, ...others] })).status).toBe(200);
    const mid = await v.edit();
    expect(mid.subtitles.groups).toHaveLength(edit.subtitles.groups.length - 1);
    await v.job("transcribe");
    const after = (await v.edit()).subtitles.groups;
    expect(after.find((g) => g.words.map((w) => w.text).join(" ") === "editada")).toMatchObject({ edited: true });
  });
});

describe("dos palabras con el mismo inicio en líneas distintas", () => {
  test("quitar una línea no le quita la palabra a la otra", () => {
    const words = [
      { id: "w0", text: "Hola.", start: 1, end: 1.3 },
      { id: "w1", text: "amigos", start: 1, end: 1.4 }, // whisper la empalma con la anterior
      { id: "w2", text: "míos", start: 1.5, end: 1.9 },
      { id: "w3", text: "bien", start: 5, end: 5.4 },
    ];
    const edit = regroup({ ...base, words });
    const text = (e: Edit) => e.subtitles.groups.map((g) => g.words.map((w) => w.text).join(" "));
    expect(text(edit)).toEqual(["Hola.", "amigos míos", "bien"]);
    const [first, second] = edit.subtitles.groups;
    // Los tramos de las dos líneas ya no se tocan en el inicio compartido.
    expect(first?.cover.end).toBeLessThanOrEqual(second?.cover.start ?? 0);
    const gone = applyPatch(
      edit,
      { revision: 1, groups: edit.subtitles.groups.filter((g) => g.id !== first?.id) },
      "es",
    );
    expect(text(gone)).toEqual(["amigos míos", "bien"]);
    // Y al revés: quitar la segunda deja la primera.
    const other = applyPatch(
      edit,
      { revision: 1, groups: edit.subtitles.groups.filter((g) => g.id !== second?.id) },
      "es",
    );
    expect(text(other)).toEqual(["Hola.", "bien"]);
  });
});

describe("tieKeys", () => {
  test("las claves son estrictamente crecientes aunque la palabra corrida alcance a la siguiente", () => {
    const words = [1, 1, 1.01, 1.01, 1.02, 3].map((start, i) => ({ id: `w${i}`, start }));
    const keys = [...tieKeys(words).values()];
    for (let i = 1; i < keys.length; i++) expect((keys[i] ?? 0) - (keys[i - 1] ?? 0)).toBeGreaterThanOrEqual(0.0099);
    expect(keys[0]).toBe(1);
    expect(keys.at(-1)).toBe(3); // lo que no empata no se mueve
    expect(tieKeys(words).get("w3")).toBeCloseTo(1.03, 9);
  });
});
