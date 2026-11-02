import { useEffect, useState } from "react";

const KEY = "offer-deadline";
const DAY = 24 * 60 * 60 * 1000;

function format(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

export function Countdown() {
  const [left, setLeft] = useState<number | null>(null);

  useEffect(() => {
    let deadline = Number(localStorage.getItem(KEY));
    if (!deadline || deadline < Date.now()) {
      deadline = Date.now() + DAY;
      localStorage.setItem(KEY, String(deadline));
    }
    const tick = () => setLeft(deadline - Date.now());
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <span className="font-display tabular-nums">{left === null ? "--:--:--" : format(left)}</span>
  );
}
