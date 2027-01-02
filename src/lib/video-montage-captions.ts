import { formatAssTime } from "./video-subtitles";

type Event = { start: number; end: number; text: string; plain: string; order: number };

function parseTime(value: string): number {
  const p = value.split(":").map(Number);
  return (p[0] ?? 0) * 3600 + (p[1] ?? 0) * 60 + (p[2] ?? 0);
}

function plain(value: string): string {
  return value
    .replace(/\{[^}]*\}/g, "")
    .replace(/\\N/g, " ")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Оставляет один слой субтитров и не повторяет первую фразу одновременно вторым текстом. */
export function deduplicateMontageAss(ass: string): string {
  const lines = ass.trimEnd().split("\n");
  const out: string[] = [];
  const defaults: Event[] = [];
  let hook: Event | null = null;

  for (const line of lines) {
    if (!line.startsWith("Dialogue:")) {
      out.push(line);
      continue;
    }
    const parts = line.split(",");
    if (parts.length < 10) {
      out.push(line);
      continue;
    }
    const text = parts.slice(9).join(",");
    const ev: Event = {
      start: parseTime(parts[1] ?? ""),
      end: parseTime(parts[2] ?? ""),
      text,
      plain: plain(text),
      order: defaults.length,
    };
    if (parts[3] === "Default") defaults.push(ev);
    else {
      if (parts[3] === "Hook") hook = ev;
      out.push(line);
    }
  }

  const points = new Set<number>();
  for (const e of defaults) {
    points.add(e.start);
    points.add(e.end);
  }
  if (hook) {
    points.add(hook.start);
    points.add(hook.end);
  }
  const times = [...points].sort((a, b) => a - b);
  const rendered: Array<{ start: number; end: number; event: Event }> = [];

  for (let i = 0; i + 1 < times.length; i++) {
    const start = times[i]!;
    const end = times[i + 1]!;
    const mid = (start + end) / 2;
    let active: Event | null = null;
    for (const e of defaults) {
      if (e.start <= mid && mid < e.end) {
        if (
          !active ||
          e.start > active.start ||
          (e.start === active.start && e.order > active.order)
        )
          active = e;
      }
    }
    if (!active) continue;
    if (
      hook &&
      hook.start <= mid &&
      mid < hook.end &&
      active.plain &&
      (hook.plain === active.plain ||
        (" " + hook.plain + " ").includes(" " + active.plain + " ") ||
        (" " + active.plain + " ").includes(" " + hook.plain + " "))
    ) {
      continue;
    }
    const prev = rendered[rendered.length - 1];
    if (prev && prev.event === active && Math.abs(prev.end - start) < 0.001) prev.end = end;
    else rendered.push({ start, end, event: active });
  }

  for (const r of rendered) {
    if (r.end - r.start < 0.005) continue;
    out.push(
      `Dialogue: 0,${formatAssTime(r.start)},${formatAssTime(r.end)},Default,,0,0,0,,${r.event.text}`,
    );
  }
  return out.join("\n") + "\n";
}
