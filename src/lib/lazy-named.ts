import { lazy, type ComponentType, type LazyExoticComponent } from "react";

/**
 * React.lazy для именованного экспорта: разделы кабинета, которых нет на первом экране («Цех»),
 * уезжают в свои чанки и грузятся при открытии (или заранее, когда браузер свободен - см. preload).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyNamed<M extends Record<K, ComponentType<any>>, K extends keyof M>(
  load: () => Promise<M>,
  key: K,
): LazyExoticComponent<M[K]> & { preload: () => Promise<unknown> } {
  let pending: Promise<M> | null = null;
  const once = () =>
    (pending ??= load().catch((e) => {
      pending = null;
      throw e;
    }));
  const Comp = lazy(async () => ({ default: (await once())[key] })) as LazyExoticComponent<M[K]> & {
    preload: () => Promise<unknown>;
  };
  Comp.preload = () => once().catch(() => undefined);
  return Comp;
}
