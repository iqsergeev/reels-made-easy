import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import { reloadOnceOnChunkError } from "./chunk-reload";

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
  // Чанк раздела пропал после выкатки (вкладка открыта на старой сборке) - одна перезагрузка вместо экрана ошибки (1.486).
  const Comp = lazy(async () => {
    try {
      return { default: (await once())[key] };
    } catch (e) {
      if (reloadOnceOnChunkError(e)) return new Promise<never>(() => {});
      throw e;
    }
  }) as LazyExoticComponent<M[K]> & {
    preload: () => Promise<unknown>;
  };
  Comp.preload = () => once().catch(() => undefined);
  return Comp;
}
