import { useState } from "react";

/** true с того момента, как flag впервые стал true (лист или диалог монтируем только после первого открытия). */
export function useEverTrue(flag: boolean): boolean {
  const [seen, setSeen] = useState(flag);
  if (flag && !seen) setSeen(true);
  return seen || flag;
}
