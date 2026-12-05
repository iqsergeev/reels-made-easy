/** Заглушка TanStack Start для стенда вёрстки: серверные функции не вызываем. */
const api = {
  inputValidator() {
    return api;
  },
  validator() {
    return api;
  },
  handler(fn: unknown) {
    return fn;
  },
};
export function createServerFn() {
  return api;
}
export function useServerFn(fn: unknown) {
  return fn;
}
