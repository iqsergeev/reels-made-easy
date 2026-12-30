/**
 * Импорт готовой карусели (XR-CAR-014): сохраняет 2-20 готовых JPG/PNG как карусель в «Моём контенте»
 * (generated_content, kind = carousel) в исходном порядке, пропорциях и качестве.
 * Без генерации и без списания кредитов. Повторный импорт того же набора слайдов или с тем же
 * idempotencyKey возвращает уже созданную карусель.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { GENERATED_BUCKET } from "./content-generation.server";
import { blankSlide, type CarouselDoc } from "./carousel";
import {
  IMPORT_SLIDES_MAX,
  IMPORT_SLIDES_MIN,
  IMPORT_SLIDE_MAX_BYTES,
  IMPORTED_CAROUSEL_MODEL,
  IMPORTED_FLAG_KEY,
  IMPORTED_PATHS_KEY,
  aspectLabel,
  aspectSupported,
  deterministicUuid,
  idempotencyFingerprint,
  importFingerprint,
  importedSlidePaths,
  readSlideImageInfo,
  slideHash,
} from "./carousel-import";

export type ImportSlideInput =
  { mediaId: string } | { url: string } | { fileBase64: string } | { bytes: Uint8Array };

export type ImportCarouselInput = {
  slides: ImportSlideInput[];
  title?: string | undefined;
  caption?: string | undefined;
  idempotencyKey?: string | undefined;
};

export type ImportedSlideView = {
  index: number;
  url: string;
  width: number;
  height: number;
};

export type ImportCarouselResult =
  | {
      ok: true;
      carouselId: string;
      slideCount: number;
      slides: ImportedSlideView[];
      aspect: string;
      duplicate: boolean;
      creditsCharged: 0;
      title: string;
    }
  | { ok: false; error: string };

type LoadedSlide = {
  bytes: Uint8Array;
  mime: "image/jpeg" | "image/png";
  ext: "jpg" | "png";
  width: number;
  height: number;
  hash: string;
};

async function db(): Promise<SupabaseClient> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as SupabaseClient;
}

function decodeBase64(raw: string): Uint8Array | null {
  const clean = raw.replace(/^data:[^,]*,/, "").replace(/\s+/g, "");
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(clean)) return null;
  const bytes = new Uint8Array(Buffer.from(clean, "base64"));
  return bytes.byteLength ? bytes : null;
}

function isPrivateHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    h === "localhost" ||
    h.endsWith(".localhost") ||
    h.endsWith(".local") ||
    h.endsWith(".internal")
  )
    return true;
  if (h === "::1" || h.startsWith("fc") || h.startsWith("fd") || h.startsWith("fe80")) return true;
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(h);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return (
    a === 10 ||
    a === 127 ||
    a === 0 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

async function fetchUrlBytes(url: string): Promise<Uint8Array | { error: string }> {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return { error: "Некорректная ссылка на слайд." };
  }
  if (u.protocol !== "https:" || isPrivateHost(u.hostname))
    return { error: "Ссылка на слайд должна быть публичной https-ссылкой." };
  try {
    const res = await fetch(u, { redirect: "follow", signal: AbortSignal.timeout(30_000) });
    if (!res.ok) return { error: `Не получилось скачать слайд по ссылке (код ${res.status}).` };
    const len = Number(res.headers.get("content-length") ?? 0);
    if (len > IMPORT_SLIDE_MAX_BYTES) return { error: "Слайд больше 20 МБ." };
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength > IMPORT_SLIDE_MAX_BYTES) return { error: "Слайд больше 20 МБ." };
    return buf;
  } catch {
    return { error: "Не получилось скачать слайд по ссылке." };
  }
}

async function loadSlideBytes(
  userId: string,
  s: ImportSlideInput,
  n: number,
): Promise<Uint8Array | { error: string }> {
  if ("bytes" in s) return s.bytes;
  if ("fileBase64" in s) {
    const b = decodeBase64(s.fileBase64);
    return b ?? { error: `Слайд ${n}: не получилось прочитать fileBase64.` };
  }
  if ("mediaId" in s) {
    const refs = await import("./mcp-references.server");
    const src = await refs.findSource(userId, s.mediaId.trim());
    if (!src) return { error: `Слайд ${n}: файл «${s.mediaId}» не найден среди твоих загрузок.` };
    if (src.type !== "image") return { error: `Слайд ${n}: «${s.mediaId}» - не картинка.` };
    const bytes = await refs.downloadSource(src, IMPORT_SLIDE_MAX_BYTES);
    return bytes ?? { error: `Слайд ${n}: не получилось прочитать файл или он больше 20 МБ.` };
  }
  const got = await fetchUrlBytes(s.url.trim());
  if (!(got instanceof Uint8Array)) return { error: `Слайд ${n}: ${got.error}` };
  return got;
}

async function signedViews(
  admin: SupabaseClient,
  paths: string[],
  sizes: Array<{ width: number; height: number }>,
) {
  const { data } = await admin.storage.from(GENERATED_BUCKET).createSignedUrls(paths, 7 * 86_400);
  const byPath = new Map<string, string>();
  for (const d of data ?? []) if (d.path && d.signedUrl) byPath.set(d.path, d.signedUrl);
  return paths.map((p, i) => ({
    index: i + 1,
    url: byPath.get(p) ?? "",
    width: sizes[i]?.width ?? 0,
    height: sizes[i]?.height ?? 0,
  }));
}

function sizesFromParams(
  params: Record<string, unknown>,
): Array<{ width: number; height: number }> {
  const raw = params["imported_slide_sizes"];
  if (typeof raw !== "string") return [];
  return raw.split(",").map((x) => {
    const [w, h] = x.split("x").map(Number);
    return { width: w || 0, height: h || 0 };
  });
}

type ExistingRow = {
  id: string;
  prompt: string | null;
  params: Record<string, unknown> | null;
  aspect: string | null;
};

async function findExisting(
  admin: SupabaseClient,
  userId: string,
  fingerprint: string,
  keyFp: string | null,
): Promise<ExistingRow | null> {
  if (keyFp) {
    const { data } = await admin
      .from("generated_content")
      .select("id, prompt, params, aspect")
      .eq("user_id", userId)
      .eq("kind", "carousel")
      .eq("params->>imported_key_fp", keyFp)
      .limit(1);
    const row = (data as ExistingRow[] | null)?.[0];
    if (row) return row;
  }
  const { data } = await admin
    .from("generated_content")
    .select("id, prompt, params, aspect")
    .eq("user_id", userId)
    .eq("kind", "carousel")
    .eq("params->>imported_fingerprint", fingerprint)
    .limit(1);
  return (data as ExistingRow[] | null)?.[0] ?? null;
}

async function existingResult(
  admin: SupabaseClient,
  row: ExistingRow,
): Promise<ImportCarouselResult> {
  const params = row.params ?? {};
  const paths = importedSlidePaths(params);
  return {
    ok: true,
    carouselId: row.id,
    slideCount: paths.length,
    slides: await signedViews(admin, paths, sizesFromParams(params)),
    aspect: row.aspect ?? String(params["imported_aspect"] ?? ""),
    duplicate: true,
    creditsCharged: 0,
    title: row.prompt ?? "",
  };
}

export async function importCarousel(
  userId: string,
  input: ImportCarouselInput,
): Promise<ImportCarouselResult> {
  const list = Array.isArray(input.slides) ? input.slides : [];
  if (list.length < IMPORT_SLIDES_MIN || list.length > IMPORT_SLIDES_MAX) {
    return {
      ok: false,
      error: `В карусели должно быть от ${IMPORT_SLIDES_MIN} до ${IMPORT_SLIDES_MAX} слайдов, передано ${list.length}.`,
    };
  }
  const gen = await import("./content-generation.server");
  const block = await gen.checkGenerationAccess(userId).catch(() => "not_configured" as const);
  if (block === "subscription")
    return { ok: false, error: "Импорт каруселей доступен по подписке." };

  const slides: LoadedSlide[] = [];
  for (let i = 0; i < list.length; i++) {
    const got = await loadSlideBytes(userId, list[i]!, i + 1);
    if (!(got instanceof Uint8Array)) return { ok: false, error: got.error };
    if (got.byteLength > IMPORT_SLIDE_MAX_BYTES)
      return { ok: false, error: `Слайд ${i + 1} больше 20 МБ.` };
    const info = readSlideImageInfo(got);
    if (!info) return { ok: false, error: `Слайд ${i + 1}: подойдут только JPG и PNG.` };
    slides.push({ bytes: got, ...info, hash: slideHash(got) });
  }
  const first = slides[0]!;
  const ratio = first.width / first.height;
  for (let i = 0; i < slides.length; i++) {
    const s = slides[i]!;
    if (!aspectSupported(s.width, s.height)) {
      return {
        ok: false,
        error: `Слайд ${i + 1}: пропорции ${s.width}x${s.height} не подходят для карусели. Подойдут от 3:4 до 1.91:1, например 4:5, 3:4 или 1:1.`,
      };
    }
    if (Math.abs(s.width / s.height - ratio) / ratio > 0.02) {
      return {
        ok: false,
        error: `Слайд ${i + 1} (${s.width}x${s.height}) отличается по пропорциям от первого слайда (${first.width}x${first.height}). Все слайды карусели должны быть одного формата.`,
      };
    }
  }

  const admin = await db();
  const fingerprint = importFingerprint(
    userId,
    slides.map((s) => s.hash),
  );
  const key = input.idempotencyKey?.trim() || "";
  const keyFp = key ? idempotencyFingerprint(userId, key) : null;
  const existing = await findExisting(admin, userId, fingerprint, keyFp);
  if (existing) return existingResult(admin, existing);

  const id = deterministicUuid(fingerprint);
  const paths: string[] = [];
  for (let i = 0; i < slides.length; i++) {
    const s = slides[i]!;
    const path = `${userId}/carousel-import/${id}/slide-${String(i + 1).padStart(2, "0")}.${s.ext}`;
    const up = await admin.storage
      .from(GENERATED_BUCKET)
      .upload(path, s.bytes, { contentType: s.mime, upsert: true });
    if (up.error) {
      console.error("carousel import upload failed", up.error.message);
      if (paths.length) await admin.storage.from(GENERATED_BUCKET).remove(paths);
      return { ok: false, error: "Не получилось сохранить слайды. Попробуй ещё раз." };
    }
    paths.push(path);
  }

  const title = (input.title?.trim() || "").slice(0, 200);
  const caption = (input.caption ?? "").slice(0, 2200);
  const aspect = aspectLabel(first.width, first.height);
  const doc: CarouselDoc = {
    v: 1,
    topic: title || "Готовая карусель",
    angle: "checklist",
    label: "",
    slides: slides.slice(0, 12).map((_, i) => blankSlide({ title: i === 0 ? title : "" })),
    caption,
    palette: "night",
    font: "inter",
    format: "designer",
    bgIds: [],
  };
  const params: Record<string, unknown> = {
    carousel: JSON.stringify(doc),
    slides: slides.length,
    format: "imported",
    [IMPORTED_FLAG_KEY]: true,
    [IMPORTED_PATHS_KEY]: paths,
    imported_fingerprint: fingerprint,
    imported_aspect: aspect,
    imported_slide_sizes: slides.map((s) => `${s.width}x${s.height}`).join(","),
    ...(keyFp ? { imported_key_fp: keyFp } : {}),
  };
  const ins = await admin
    .from("generated_content")
    .insert({
      id,
      user_id: userId,
      kind: "carousel",
      model: IMPORTED_CAROUSEL_MODEL,
      prompt: title || "Готовая карусель",
      params,
      status: "ready",
      aspect,
      file_path: paths[0],
    })
    .select("id")
    .single();
  if (ins.error) {
    // Гонка одинаковых запросов: строка с тем же id уже создана параллельным вызовом.
    const { data: again } = await admin
      .from("generated_content")
      .select("id, prompt, params, aspect")
      .eq("id", id)
      .eq("user_id", userId)
      .maybeSingle();
    if (again) return existingResult(admin, again as ExistingRow);
    const dup = await findExisting(admin, userId, fingerprint, keyFp);
    if (dup) return existingResult(admin, dup);
    console.error("carousel import insert failed", ins.error.message);
    await admin.storage.from(GENERATED_BUCKET).remove(paths);
    return { ok: false, error: "Не получилось сохранить карусель. Попробуй ещё раз." };
  }
  return {
    ok: true,
    carouselId: id,
    slideCount: slides.length,
    slides: await signedViews(
      admin,
      paths,
      slides.map((s) => ({ width: s.width, height: s.height })),
    ),
    aspect,
    duplicate: false,
    creditsCharged: 0,
    title: title || "Готовая карусель",
  };
}

/** Подписывает импортированные слайды для списка «Моего контента» и Медиаплана. */
export async function signImportedCarouselSlides(
  rows: Array<{ kind: string; params: unknown }>,
): Promise<Map<string, string>> {
  const paths = [
    ...new Set(
      rows.filter((r) => r.kind === "carousel").flatMap((r) => importedSlidePaths(r.params)),
    ),
  ];
  const out = new Map<string, string>();
  if (!paths.length) return out;
  const admin = await db();
  const { data } = await admin.storage.from(GENERATED_BUCKET).createSignedUrls(paths, 7 * 86_400);
  for (const d of data ?? []) if (d.path && d.signedUrl) out.set(d.path, d.signedUrl);
  return out;
}
