// Загрузка исходных видео в Supabase Storage с прогрессом и докачкой.
// Основной путь — TUS (/storage/v1/upload/resumable): при обрыве связи загрузка
// продолжается с того же места. Если сервер не поддерживает TUS, грузим одним PUT
// на подписанный URL через XMLHttpRequest, чтобы всё равно видеть прогресс.
import type * as Tus from "tus-js-client";

/** Библиотеку докачки (~50 КБ) грузим только при первой загрузке файла, не вместе с кабинетом. */
let tusModule: Promise<typeof Tus> | null = null;
function loadTus(): Promise<typeof Tus> {
  tusModule ??= import("tus-js-client").catch((e) => {
    tusModule = null;
    throw e;
  });
  return tusModule;
}
import { supabase } from "@/integrations/supabase/client";
import { resolveBrowserSupabaseUrl } from "@/integrations/supabase/browser-url";

/** Сколько раз повторяем запрос без ответа сервера (статус 0: блок CSP или сети) - потом сразу ошибка, без зависания на 0%. */
export const MAX_NETWORK_RETRIES = 2;

/** Адрес загрузки на том же origin, что и base: внешний Location от хранилища переписываем, иначе Safari CSP connect-src 'self' режет чанки. */
export function sameOriginUploadUrl(target: string, base: string): string {
  try {
    const b = new URL(base);
    const t = new URL(target, b);
    if (t.origin === b.origin) return t.toString();
    const prefix = b.pathname.replace(/\/+$/, "");
    const path = prefix && !t.pathname.startsWith(prefix + "/") ? prefix + t.pathname : t.pathname;
    return b.origin + path + t.search;
  } catch {
    return target;
  }
}

/** Supabase требует для TUS чанки ровно 6 МБ. */
export const TUS_CHUNK_SIZE = 6 * 1024 * 1024;
const RETRY_DELAYS = [0, 1000, 3000, 5000, 10000, 20000, 30000, 60000];

export type VideoUploadOptions = {
  bucket: string;
  path: string;
  file: File;
  contentType: string;
  onProgress: (loaded: number, total: number) => void;
};

export type VideoUpload = {
  /** Запускает или продолжает загрузку (после ошибки — с места обрыва). */
  start: () => Promise<void>;
  /** Останавливает загрузку и, если можно, удаляет незаконченный файл на сервере. */
  abort: () => void;
};

class AbortedError extends Error {
  constructor() {
    super("Upload aborted");
    this.name = "AbortedError";
  }
}

export function isAbortedUpload(error: unknown) {
  return error instanceof AbortedError;
}

function storageConfig() {
  const raw = (import.meta.env["VITE_SUPABASE_URL"] as string | undefined)?.replace(/\/+$/, "");
  // На xreels.one ходим через тот же origin: CSP connect-src 'self' не пускает прямой API-домен.
  const url = raw ? resolveBrowserSupabaseUrl(raw) : raw;
  const key = import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] as string | undefined;
  if (!url || !key) throw new Error("Supabase is not configured");
  return { url, key };
}

async function accessToken() {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Сессия закончилась. Войди в кабинет ещё раз.");
  return token;
}

function responseStatus(error: unknown): number | undefined {
  const response = (error as { originalResponse?: { getStatus?: () => number } | null })
    ?.originalResponse;
  return response?.getStatus?.();
}

/** Есть ли уже объект по этому пути (например, загрузка дошла, а ответ потерялся). */
async function objectExists(bucket: string, path: string) {
  const slash = path.lastIndexOf("/");
  const folder = slash === -1 ? "" : path.slice(0, slash);
  const name = path.slice(slash + 1);
  const { data } = await supabase.storage.from(bucket).list(folder, { search: name, limit: 100 });
  return Boolean(data?.some((entry) => entry.name === name));
}

function xhrUpload(
  options: VideoUploadOptions,
  signal: { xhr?: XMLHttpRequest; aborted: boolean },
) {
  return (async () => {
    const { key, url } = storageConfig();
    const { data, error } = await supabase.storage
      .from(options.bucket)
      .createSignedUploadUrl(options.path);
    if (error || !data) throw error ?? new Error("Не удалось получить ссылку для загрузки");
    if (signal.aborted) throw new AbortedError();
    await new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      signal.xhr = xhr;
      xhr.open("PUT", sameOriginUploadUrl(data.signedUrl, url));
      xhr.setRequestHeader("apikey", key);
      xhr.setRequestHeader("content-type", options.contentType);
      xhr.setRequestHeader("cache-control", "max-age=3600");
      xhr.setRequestHeader("x-upsert", "false");
      xhr.upload.onprogress = (event) => {
        options.onProgress(event.loaded, event.lengthComputable ? event.total : options.file.size);
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) resolve();
        else reject(new Error(`Upload failed with status ${xhr.status}`));
      };
      xhr.onerror = () => reject(new Error("Network error"));
      xhr.onabort = () => reject(new AbortedError());
      xhr.send(options.file);
    });
  })();
}

export function createVideoUpload(options: VideoUploadOptions): VideoUpload {
  const { bucket, path, file, contentType, onProgress } = options;
  let upload: Tus.Upload | undefined;
  let useFallback = false;
  const xhrSignal: { xhr?: XMLHttpRequest; aborted: boolean } = { aborted: false };
  let rejectCurrent: ((error: unknown) => void) | undefined;

  function tusUpload(tus: typeof Tus) {
    const { url, key } = storageConfig();
    let networkRetries = 0;
    const base = new tus.DefaultHttpStack({});
    const httpStack: Tus.HttpStack = {
      createRequest: (method, target) => base.createRequest(method, sameOriginUploadUrl(target, url)),
      getName: () => "SameOriginHttpStack",
    };
    return new Promise<void>((resolve, reject) => {
      rejectCurrent = reject;
      if (!upload) {
        upload = new tus.Upload(file, {
          endpoint: `${url}/storage/v1/upload/resumable`,
          chunkSize: TUS_CHUNK_SIZE,
          httpStack,
          retryDelays: RETRY_DELAYS,
          uploadDataDuringCreation: true,
          removeFingerprintOnSuccess: true,
          // Докачка внутри сессии идёт по сохранённому URL загрузки. Между перезагрузками
          // страницы не возобновляем: у нового выбора файла другой путь в бакете.
          storeFingerprintForResuming: false,
          headers: { apikey: key, "x-upsert": "false" },
          metadata: {
            bucketName: bucket,
            objectName: path,
            contentType,
            cacheControl: "3600",
          },
          // Токен берём перед каждым запросом: длинная загрузка может пережить его обновление.
          onBeforeRequest: async (req) => {
            req.setHeader("authorization", `Bearer ${await accessToken()}`);
          },
          onShouldRetry: (error) => {
            const status = responseStatus(error);
            if (status === undefined || status === 0) {
              networkRetries += 1;
              return networkRetries <= MAX_NETWORK_RETRIES;
            }
            return status >= 500 || [401, 423, 429].includes(status);
          },
          onProgress: (loaded, total) => onProgress(loaded, total),
        });
      }
      upload.options.onSuccess = () => resolve();
      upload.options.onError = (error) => reject(error);
      upload.start();
    });
  }

  async function start() {
    xhrSignal.aborted = false;
    if (useFallback) return xhrUpload(options, xhrSignal);
    let tus: typeof Tus;
    try {
      tus = await loadTus();
    } catch {
      // Чанк библиотеки не загрузился (сеть) - обычная загрузка с прогрессом.
      useFallback = true;
      return xhrUpload(options, xhrSignal);
    }
    if (xhrSignal.aborted) throw new AbortedError();
    if (!tus.isSupported) {
      useFallback = true;
      return xhrUpload(options, xhrSignal);
    }
    try {
      await tusUpload(tus);
    } catch (error) {
      if (isAbortedUpload(error)) throw error;
      const status = responseStatus(error);
      if (status === 409 && (await objectExists(bucket, path))) {
        onProgress(file.size, file.size);
        return;
      }
      // Эндпоинт TUS недоступен — переходим на обычную загрузку с прогрессом.
      if (status === 404 || status === 405 || status === 501) {
        useFallback = true;
        upload = undefined;
        return xhrUpload(options, xhrSignal);
      }
      throw error;
    }
  }

  function abort() {
    xhrSignal.aborted = true;
    xhrSignal.xhr?.abort();
    if (upload) void upload.abort(true).catch(() => undefined);
    rejectCurrent?.(new AbortedError());
  }

  return { start, abort };
}
