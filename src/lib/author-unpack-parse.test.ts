import { describe, expect, it } from "vitest";
import { parseJsonLoose } from "./author-unpack.server";

describe("parseJsonLoose", () => {
  it("снимает ```json-обёртку и лишний текст", () => {
    expect(parseJsonLoose('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(parseJsonLoose('Вот ответ: {"a":2} готово')).toEqual({ a: 2 });
  });
  it("пустой ответ и не-JSON - ошибка", () => {
    expect(() => parseJsonLoose("")).toThrow();
    expect(() => parseJsonLoose("просто текст")).toThrow();
  });
});
