import type { ZernioMockState } from "@/components/cabinet/ZernioConnectMock";

const MOCK_STATES: readonly ZernioMockState[] = [
  "off",
  "connected",
  "picker",
  "explain",
  "waiting",
  "success",
];

/** Макет Zernio в «Модули»: ?mock=zernio-<состояние>. Без параметра - null (раздел как на сайте). */
export function parseZernioMock(search: string): ZernioMockState | null {
  const raw = new URLSearchParams(search).get("mock") ?? "";
  if (!raw.startsWith("zernio-")) return null;
  const state = raw.slice("zernio-".length) as ZernioMockState;
  return MOCK_STATES.includes(state) ? state : null;
}
