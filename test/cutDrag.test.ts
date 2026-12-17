import { expect, test } from "vitest";
import { dropResult, moveEdge } from "../web/src/cutDrag.ts";

const from = { start: 5, end: 8 };

test("soltar tras arrastrar un borde devuelve el rango nuevo frente al de antes", () => {
  // 100 px a 50 px/s son 2 s.
  expect(dropResult("start", from, 5, 100, 50, 30)).toEqual({ start: 7, end: 8 });
  expect(dropResult("end", from, 8, -50, 50, 30)).toEqual({ start: 5, end: 7 });
});

test("si el borde vuelve donde estaba no hay nada que guardar", () => {
  expect(dropResult("start", from, 5, 0, 50, 30)).toBeNull();
  expect(dropResult("end", from, 8, 0.02, 50, 30)).toBeNull(); // 0,0004 s, redondea a lo mismo
});

test("un borde no cruza al otro ni se sale del video", () => {
  expect(moveEdge("start", from, 99, 30)).toEqual({ start: 7.95, end: 8 });
  expect(moveEdge("end", from, -3, 30)).toEqual({ start: 5, end: 5.05 });
  expect(moveEdge("start", from, -3, 30)).toEqual({ start: 0, end: 8 });
  expect(moveEdge("end", from, 99, 30)).toEqual({ start: 5, end: 30 });
});
