import { desktopLayout, mobileLayout, hookSlotCenter } from "./src/components/landing/assembly-scene";
import { FLOW, ease, mix, clamp } from "./src/lib/assembly-demo";
const LINE_JOIN = 0.45;
function lineY(srcY: number, lineY: number, endY: number, q: number) {
  if (q < LINE_JOIN) return mix(srcY, lineY, ease(q / LINE_JOIN));
  const u = (q - LINE_JOIN) / (1 - LINE_JOIN);
  return mix(lineY, endY, ease(u));
}
function run(name: string, lay: any, mobile: boolean) {
  const { tray, backs, pile, machine } = lay;
  const step = FLOW.intakeDuration / 6;
  console.log("==", name, "machine.cy", Math.round(machine.cy), "backs", Math.round(backs.y), Math.round(backs.h));
  for (const t of [2.6, 2.8, 3.0, 3.1, 3.2, 3.4]) {
    const out: string[] = [];
    for (let i = 0; i < 60; i++) {
      const start = FLOW.intakeStart + (mobile ? i - (i % 2) : i) * step;
      const q = clamp((t - start) / FLOW.intakeDuration);
      if (q <= 0 || q >= 1) continue;
      const e = ease(q);
      if (i % 2 === 0) {
        const s = hookSlotCenter(tray, i >> 1);
        const y = lineY(s.y, mobile ? backs.y + backs.h * 0.62 : machine.cy, machine.cy, q);
        const x = mix(s.x, mobile ? machine.cx - 40 : machine.cx - machine.w * 0.3, e);
        const sc = mix(1, 0.2, Math.pow(q, 0.65));
        out.push(`H${i} q${q.toFixed(2)} x${Math.round(x)} y${Math.round(y)} ${Math.round(tray.cardW*sc)}x${Math.round(tray.cardH*sc)}`);
      } else {
        const s = pile[(i >> 1) % pile.length]!;
        const y = lineY(s.y, mobile ? backs.y + backs.h * 0.62 : machine.cy, machine.cy, q);
        const x = mix(s.x, mobile ? machine.cx + 40 : machine.cx - machine.w * 0.25, e);
        const sc = mix(1, 0.22, Math.pow(q, 0.65));
        out.push(`B${i} q${q.toFixed(2)} x${Math.round(x)} y${Math.round(y)} ${Math.round(s.w*sc)}x${Math.round(s.h*sc)}`);
      }
    }
    console.log("t", t, out.join(" | "));
  }
}
run("desktop", desktopLayout(1280, 576), false);
run("mobile", mobileLayout(390, 626), true);
