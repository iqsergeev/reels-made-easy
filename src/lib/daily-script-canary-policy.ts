/** Review the same exact provider limits/price before enabling an isolated canary. */
export const DAILY_CANARY_MODEL = "grok-4.20-0309-non-reasoning";
export const DAILY_CANARY_INPUT_CONTEXT_MAX = 1_000_000;
export const DAILY_CANARY_OUTPUT_MAX = 1_750;
/** 1M inputs * $2.50/1M + 1750 outputs * $5/1M = $2.50875. Round up. */
export const DAILY_CANARY_RESERVE_MICROUSD = 2_510_000;
