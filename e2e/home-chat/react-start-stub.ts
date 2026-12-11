// Заглушка серверных функций для стенда: любой вызов без подмены отклоняется (код чата это переживает).
const chain: any = new Proxy(function () {}, {
  get: (_t, p) => (p === "then" ? undefined : chain),
  apply: () => chain,
});
export const createServerFn = () => {
  const rejecting: any = async () => {
    throw new Error("stub");
  };
  const builder: any = new Proxy(function () {}, {
    get: (_t, p) => (p === "handler" ? () => rejecting : () => builder),
  });
  return builder;
};
export const useServerFn = <T,>(fn: T) => fn;
export const createServerOnlyFn = (f: any) => f;
export const createMiddleware = () => chain;
export default chain;
export const createIsomorphicFn = () => ({ server: () => ({ client: (f: any) => f }), client: (f: any) => f });
export const createStart = () => ({});
export const createCsrfMiddleware = () => chain;
export const getRequest = () => new Request("http://localhost/");
export const getCookie = () => undefined;
export const setResponseStatus = () => {};
