import type { ZernioMockState } from "@/components/cabinet/ZernioConnectMock";

const MOCK_STATES: readonly ZernioMockState[] = [
  "off",
  "connected",
  "picker",
  "explain",
  "waiting",
  "success",
];

/**
 * Показ состояний Zernio в «Модули» для разработки: ?mock=zernio-<состояние>, только в dev-сборке.
 * На сайте и без параметра - null (боевая карточка с настоящими аккаунтами).
 */
export function parseZernioMock(search: string): ZernioMockState | null {
  if (!import.meta.env.DEV) return null;
  const raw = new URLSearchParams(search).get("mock") ?? "";
  if (!raw.startsWith("zernio-")) return null;
  const state = raw.slice("zernio-".length) as ZernioMockState;
  return MOCK_STATES.includes(state) ? state : null;
}
