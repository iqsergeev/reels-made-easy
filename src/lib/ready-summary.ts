import type { CabinetOutput } from "./cabinet.functions";

/** Итог партии: сколько роликов встало в календарь и какие остались без слота. */
export function readySummary(outputs: CabinetOutput[]): { added: number; unslotted: CabinetOutput[] } {
  const unslotted = outputs.filter((o) => !o.scheduledFor);
  return { added: outputs.length - unslotted.length, unslotted };
}
