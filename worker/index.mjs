import { createWriteStream } from "node:fs";
import { mkdtemp, open, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { cleanMp4FileInPlace } from "./mp4-metadata-strip.mjs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { HOOK_POSITIONS, SCENARIO_BOX_PADDING, SCENARIO_OVERLAY_ALIGN, SCENARIO_STYLE, buildRenderArgs, buildScenarioBlocksFilter, buildVideoFilter, hookFor, imageExtension, isImageSource, isScenarioAsset, overlayRegions, resolveFontFile, scenarioBlocksPlacement, scenarioLineHeight, scenarioParagraphs, scenarioPlacement, scenarioTextXExpr } from "./overlay.mjs";
import { mixMusic } from "./music-mix.mjs";
import { collectReel } from "./scenario-collector.mjs";
import { sanitizeDashes } from "./sanitize-dashes.mjs";
import { analyzeRegions, stylesFromAnalysis } from "./analysis.mjs";
import { detectFaces } from "./face-detect.mjs";
import { chooseHookPlacement, fixedHookPlacement } from "./face-placement.mjs";
import { parseHookStyle, plateDrawStyle, plateTextX } from "./hook-position.mjs";
import { readFontMetrics } from "./font-metrics.mjs";
import { formatFailure, renderEachSkippingBroken } from "./failure.mjs";
import { analyzeReachSource, pickBackingAsset, renderReachReel, runFfprobe, segmentFromClaim } from "./reach-pipeline.mjs";
import { CutError, checkInfo, clipCount, clipRenderArgs, downloadSource, fetchInfo, heatmapPerSecond, loudnessPerSecond, pickHighlights, scoreSeconds, speechPerSecond, transcriptFor } from "./video-cuts.mjs";
import { renderVideoTemplate } from "./template-render.mjs";
import { analyzeReferenceToSkeleton } from "./template-analyze.mjs";
import { renderStoryVideo } from "./story-render.mjs";

const execute = promisify(execFile);
const pollMs = Number(process.env.POLL_INTERVAL_MS ?? 2000);
const renderConcurrency = Math.max(1, Math.min(4, Math.floor(Number(process.env.RENDER_CONCURRENCY ?? 2) || 2)));
const refillMs = Number(process.env.AUTOPILOT_REFILL_MS ?? 20 * 60 * 1000);
let lastAutopilotRefill = 0;
// Образцы «Сценарных роликов» (1.168): раз в 10 минут спрашиваем сайт, что собрать (таблицу он перечитывает раз в сутки).
const samplesMs = Number(process.env.SCENARIO_SAMPLES_MS ?? 10 * 60 * 1000);
let lastSamplesRun = 0;
const base = (process.env.WORKER_API_URL ?? "").replace(/\/+$/, "");
const token = process.env.RENDER_WORKER_TOKEN;

if (!base || !token) {
  throw new Error("WORKER_API_URL and RENDER_WORKER_TOKEN must be configured for the render worker.");
}

let working = false;
// Позиция хука: center (по умолчанию) или top — верхняя треть над лицом.
const hookPosition = HOOK_POSITIONS.includes(process.env.REELS_HOOK_POSITION) ? process.env.REELS_HOOK_POSITION : "center";
// Автоконтраст текста по фону; REELS_AUTO_CONTRAST=0 возвращает нынешний вид.
const autoContrast = process.env.REELS_AUTO_CONTRAST !== "0";
// Хук обходит лицо (только обычные ролики); REELS_FACE_AWARE=0 возвращает прежнее место.
const faceAware = process.env.REELS_FACE_AWARE !== "0";
const fontFile = await resolveFontFile();
// Границы глифов нужны для подложки хука; без них раскладка берёт типовые значения.
const fontMetrics = await readFontMetrics(fontFile).catch((error) => {
  console.error("Could not read font metrics, using defaults", error instanceof Error ? error.message : error);
  return null;
});

async function api(path, body = {}) {
  const response = await fetch(`${base}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Worker API ${path} failed with ${response.status}: ${text}`);
  }
  const text = await response.text();
  if (!text) return {};
  return JSON.parse(text);
}

async function downloadToFile(url, filePath) {
  const response = await fetch(url);
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Download failed with ${response.status}: ${text}`);
  }
  if (!response.body) throw new Error("Download failed: response has no body.");
  await pipeline(Readable.fromWeb(response.body), createWriteStream(filePath));
}


async function uploadFile(url, filePath, contentType) {
  // XR-META-019: готовые ролики уходят из воркера напрямую в хранилище, поэтому чистим метаданные здесь.
  if (contentType === "video/mp4") await cleanMp4FileInPlace(filePath, "worker-upload");
  const response = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: await readFile(filePath),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Upload failed with ${response.status}: ${text}`);
  }
}

// Повтор при временных сбоях хранилища.
async function withRetry(fn, tries = 3) {
  for (let i = 1; ; i += 1) {
    try {
      return await fn();
    } catch (error) {
      if (i >= tries) throw error;
      await new Promise((r) => setTimeout(r, 3000 * i));
    }
  }
}
const fetchTemplateInput = (url, filePath) => withRetry(() => downloadToFile(url, filePath));

async function claimAnalysisJob() {
  try {
    const data = await api("/reach-claim-analysis");
    if (!data.template) return null;
    return data;
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    // Старая версия сайта ещё без эндпоинтов охватных роликов.
    if (/failed with 404/.test(text)) return null;
    throw error;
  }
}

async function processAnalysis(claimed) {
  const template = claimed.template;
  if (!template?.download_url || !template.uploads) throw new Error("Reach analysis claim is incomplete.");
  const folder = await mkdtemp(join(tmpdir(), "reels-reach-analysis-"));
  try {
    const input = join(folder, "source.mp4");
    await downloadToFile(template.download_url, input);
    const analysis = await analyzeReachSource(input, {
      workdir: join(folder, "out"),
      manualLayers: template.manual_layers,
      manualHookType: template.hook_type,
      // Ручной кусок из шаблона (если задан) важнее автоматического разбора.
      manualSegment: template.insert_position
        ? { position: template.insert_position, start_sec: template.insert_start_sec, end_sec: template.insert_end_sec }
        : null,
      // Старый сайт не выдаёт upload для head — тогда только «начало».
      allowMiddle: Boolean(template.uploads.head?.upload_url),
    });
    const middle = analysis.insert_position === "middle" && analysis.head_path;
    if (middle) await uploadFile(template.uploads.head.upload_url, analysis.head_path, "video/mp4");
    await uploadFile(template.uploads.tail.upload_url, analysis.tail_path, "video/mp4");
    await uploadFile(template.uploads.audio.upload_url, analysis.audio_path, "audio/mp4");
    await uploadFile(template.uploads.preview.upload_url, analysis.preview_path, "image/png");
    await api("/reach-complete-analysis", {
      template_id: template.id,
      status: analysis.status,
      cut_point_sec: analysis.cut_point_sec,
      cut_frame: analysis.cut_frame,
      duration_sec: analysis.probe.duration,
      fps: analysis.probe.fps,
      width: analysis.probe.width,
      height: analysis.probe.height,
      hook_type: analysis.hook_type,
      hook_duration_sec: analysis.hook_duration_sec,
      tail_path: template.uploads.tail.object_path,
      audio_path: template.uploads.audio.object_path,
      preview_path: template.uploads.preview.object_path,
      text_layers: analysis.text_layers,
      insert_position: analysis.insert_position,
      insert_start_sec: analysis.insert_start_sec,
      insert_end_sec: analysis.insert_end_sec,
      ...(middle ? { head_path: template.uploads.head.object_path } : {}),
    });
    console.log(`Reach template ${template.id} analyzed (${analysis.status}, ${analysis.insert_position} ${analysis.insert_start_sec}-${analysis.insert_end_sec}s, ${analysis.insert_reason}).`);
  } catch (error) {
    const message = formatFailure(error);
    try {
      await api("/reach-complete-analysis", {
        template_id: template.id,
        status: "failed",
        error: message.slice(0, 2000),
      });
    } catch (reportError) {
      console.error(`Could not report reach analysis failure for ${template.id}`, reportError);
    }
    throw error;
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

async function processReachBatch(claimed) {
  const { batch, assets, reach } = claimed;
  if (!reach?.tail_download_url || !reach.audio_download_url) throw new Error("Reach claim is missing tail or audio.");
  const backing = pickBackingAsset(assets, reach.hook_type);
  if (!backing?.download_url) throw new Error("The reach batch has no подложка.");
  const watermark = watermarkFromClaim(claimed);
  const folder = await mkdtemp(join(tmpdir(), "reels-reach-"));
  const outputs = [];
  try {
    const backingFile = join(folder, "backing.mp4");
    const tailFile = join(folder, "tail.mp4");
    const audioFile = join(folder, "audio.m4a");
    const headFile = join(folder, "head.mp4");
    const output = join(folder, "reel-1.mp4");
    // Нет insert_position (шаблон до этого PR) или нет head — подложка в начало, как раньше.
    const segment = segmentFromClaim(reach, { hasHead: Boolean(reach.head_download_url) });
    await downloadToFile(backing.download_url, backingFile);
    if (segment.position === "middle") await downloadToFile(reach.head_download_url, headFile);
    await downloadToFile(reach.tail_download_url, tailFile);
    await downloadToFile(reach.audio_download_url, audioFile);
    const probe = await runFfprobe(backingFile);
    const hook = sanitizeDashes(typeof assets[0]?.hook_text === "string" ? assets[0].hook_text.trim() : "");
    await renderReachReel({
      backing: backingFile,
      ...(segment.position === "middle"
        ? { head: headFile, insertPosition: "middle", insertStartSec: segment.start_sec, insertEndSec: segment.end_sec }
        : {}),
      tail: tailFile,
      audio: audioFile,
      output,
      cutFrame: reach.cut_frame,
      cutPointSec: reach.cut_point_sec,
      backingDuration: probe.duration,
      layers: reach.text_layers ?? [],
      workdir: join(folder, "layers"),
    });
    // Водяной знак демо для охватных роликов в этом PR не рисуем: слои шаблона уже на хуке.
    void watermark;
    const { object_path: objectPath, upload_url: uploadUrl } = await api("/upload-url", { batch_id: batch.id, sequence: 1 });
    await uploadFile(uploadUrl, output, "video/mp4");
    outputs.push({ sequence: 1, object_path: objectPath, hook_text: hook || " " });
    await api("/complete", { batch_id: batch.id, outputs });
    console.log(`Reach batch ${batch.id} is ready.`);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

async function readHead(filePath, bytes = 16) {
  const handle = await open(filePath, "r");
  try {
    const buffer = Buffer.alloc(bytes);
    const { bytesRead } = await handle.read(buffer, 0, bytes, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

async function claimNextBatch() {
  const data = await api("/claim");
  if (!data.batch) return null;
  return data;
}

function watermarkFromClaim(claimed) {
  return typeof claimed.watermark_text === "string" && claimed.watermark_text.trim()
    ? claimed.watermark_text.trim()
    : "";
}

async function uploadReel(batchId, sequence, file) {
  const { object_path: objectPath, upload_url: uploadUrl } = await api("/upload-url", {
    batch_id: batchId,
    sequence,
  });
  // XR-META-019: ffmpeg оставляет compressorname "Lavc libx264" и пустой moov/udta даже с bitexact.
  await cleanMp4FileInPlace(file, "worker-upload-reel");
  const uploadResponse = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": "video/mp4" },
    body: await readFile(file),
  });
  if (!uploadResponse.ok) {
    const text = await uploadResponse.text();
    throw new Error(`Upload failed with ${uploadResponse.status}: ${text}`);
  }
  return objectPath;
}

/** Образцы «Сценарных роликов»: забрать у сайта несобранные ссылки и прислать кадр и подпись. */
async function maybeCollectScenarioSamples(now = Date.now()) {
  if (now - lastSamplesRun < samplesMs) return;
  lastSamplesRun = now;
  const jobs = await api("/scenario-samples").catch((error) => {
    console.error("Scenario samples poll failed", error instanceof Error ? error.message.slice(0, 160) : error);
    return null;
  });
  const items = Array.isArray(jobs?.items) ? jobs.items : [];
  if (jobs?.sync) console.log(`Scenario samples sheet sync: ${JSON.stringify(jobs.sync)}`);
  if (!items.length) return;
  const folder = await mkdtemp(join(tmpdir(), "reels-samples-"));
  try {
    for (const item of items) {
      if (typeof item?.code !== "string") continue;
      const result = await collectReel(item.code, { folder });
      await api("/scenario-sample-collect", { code: item.code, frame: result.frame, caption: result.caption, error: result.error }).catch((error) => {
        console.error(`Scenario sample ${item.code}: report failed`, error instanceof Error ? error.message.slice(0, 160) : error);
      });
      console.log(`Scenario sample ${item.code}: ${result.frame ? "frame" : "no frame"}, caption ${result.caption.length}${result.error ? `, ${result.error}` : ""}`);
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

async function processBatch(claimed) {
  const { batch, assets } = claimed;
  if (!assets?.length) throw new Error("The queued batch has no source videos.");
  const watermark = watermarkFromClaim(claimed);

  const folder = await mkdtemp(join(tmpdir(), "reels-worker-"));
  try {
    // Трендовый трек для сценарных роликов (1.168): один файл на партию. Не скачался - ролики со своим звуком.
    let musicFile = null;
    if (claimed.music?.download_url && assets.some((a) => isScenarioAsset(a))) {
      try {
        musicFile = join(folder, "music-track");
        await downloadToFile(claimed.music.download_url, musicFile);
      } catch (error) {
        musicFile = null;
        console.error(`Batch ${batch.id}: music track download failed`, error instanceof Error ? error.message.slice(0, 160) : error);
      }
    }
    // Один битый файл не роняет всю партию: его пропускаем, остальные ролики собираем.
    const renderOne = async (asset, index) => {
      const sequence = asset.sequence ?? index + 1;
      let input = join(folder, `source-${sequence}`);
      const hookFile = join(folder, `hook-${sequence}.txt`);
      const output = join(folder, `reel-${sequence}.mp4`);
      // The site sends the approved/generated hook per asset; older API versions did not.
      const hook = sanitizeDashes((typeof asset.hook_text === "string" && asset.hook_text.trim()) || hookFor(sequence));

      await downloadToFile(asset.download_url, input);
      // Фото: ffmpeg читает кадр через image2, ему нужно правильное расширение.
      const head = await readHead(input);
      const image = isImageSource(asset, head);
      const extension = image ? imageExtension(head) ?? ".jpg" : ".mp4";
      await rename(input, `${input}${extension}`);
      input = `${input}${extension}`;
      // Сценарный ролик: белые плашки в левой колонке, без учёта лиц и фона.
      const scenario = isScenarioAsset(asset);
      // Вид и позиция текста из превью (text_style, 1.436). Нет - прежнее поведение (место по умолчанию, обход лиц, автоконтраст).
      const chosen = parseHookStyle(asset.text_style);
      const scenarioDraw = chosen?.background ? { ...SCENARIO_STYLE, boxAlpha: plateDrawStyle(chosen.background).boxAlpha } : SCENARIO_STYLE;
      // Сценарий по образцам (1.168): 3 абзаца - отдельные плашки.
      const paragraphs = scenario ? scenarioParagraphs(asset) : [];
      let finalOutput = output;
      if (paragraphs.length >= 2) {
        const placed = scenarioBlocksPlacement(paragraphs, fontMetrics, chosen?.align ? { align: chosen.align } : {});
        const blocks = [];
        for (const [b, block] of placed.blocks.entries()) {
          const textFile = join(folder, `hook-${sequence}-p${b + 1}.txt`);
          await writeFile(textFile, block.lines.join("\n"), "utf8");
          const lineFiles = [];
          for (const [l, line] of block.lines.entries()) {
            const lineFile = join(folder, `hook-${sequence}-p${b + 1}-l${l + 1}.txt`);
            await writeFile(lineFile, line, "utf8");
            lineFiles.push(lineFile);
          }
          blocks.push({ textFile, lineFiles, lines: block.lines, center: block.center });
        }
        let markFile;
        if (watermark) {
          markFile = join(folder, `watermark-${sequence}.txt`);
          await writeFile(markFile, watermark, "utf8");
        }
        const filter = buildScenarioBlocksFilter({ fontFile, blocks, metrics: fontMetrics, fontsize: placed.fontsize, watermarkTextFile: markFile, styles: { hook: scenarioDraw }, align: placed.align });
        await execute("ffmpeg", buildRenderArgs({ input, output, filter, image }), { maxBuffer: 1024 * 1024 * 4 });
        console.log(`Batch ${batch.id} reel ${sequence}: scenario paragraphs ${paragraphs.length}, ${placed.fontsize}px`);
        if (musicFile) {
          try {
            finalOutput = await mixMusic({ video: output, track: musicFile, output: join(folder, `reel-${sequence}-music.mp4`) });
            console.log(`Batch ${batch.id} reel ${sequence}: music track added`);
          } catch (error) {
            finalOutput = output;
            console.error(`Batch ${batch.id} reel ${sequence}: music mix failed, keeping reel sound`, error instanceof Error ? error.message.slice(0, 160) : error);
          }
        }
        const uploaded = await uploadReel(batch.id, sequence, finalOutput);
        return { sequence, object_path: uploaded, hook_text: paragraphs.join("\n\n") };
      }
      // Лица на кадрах ролика → место и кегль хука. Ошибка или лиц нет — прежнее место.
      const fixed = !scenario && chosen?.position ? chosen.position : null;
      const detection = !scenario && !fixed && faceAware ? await detectFaces(input, { image }) : null;
      const placement = scenario
        ? scenarioPlacement(hook, { metrics: fontMetrics })
        : fixed
          ? fixedHookPlacement({ hook, position: fixed, metrics: fontMetrics })
          : chooseHookPlacement({ hook, detection, preferred: hookPosition, metrics: fontMetrics });
      if (placement.faces) {
        console.log(`Batch ${batch.id} reel ${sequence}: face-aware hook ${placement.zone} at ${placement.position}, ${placement.fontsize}px, overlap ${placement.cost}`);
      }
      const { lines, position, fontsize } = placement;
      await writeFile(hookFile, lines.join("\n"), "utf8");
      // ffmpeg 5.1 (Debian 12) не знает text_align: каждую строку рисуем отдельно по центру.
      const hookLineFiles = [];
      for (let line = 0; line < lines.length; line += 1) {
        const lineFile = join(folder, `hook-${sequence}-line-${line + 1}.txt`);
        await writeFile(lineFile, lines[line], "utf8");
        hookLineFiles.push(lineFile);
      }
      let watermarkTextFile;
      if (watermark) {
        watermarkTextFile = join(folder, `watermark-${sequence}.txt`);
        await writeFile(watermarkTextFile, watermark, "utf8");
      }

      // Яркость фона там, где будет текст; при любой ошибке — нынешний стиль.
      // У фото один кадр: анализ читает его без поиска по времени.
      const analyzed = autoContrast && (!scenario || watermarkTextFile)
        ? stylesFromAnalysis(await analyzeRegions(input, overlayRegions({
          lines, metrics: fontMetrics, position, fontsize, watermark: Boolean(watermarkTextFile),
        }), { image }))
        : {};
      // Выбран вид в превью: плашка как в превью (белая, плотность по выбору, чёрный текст), автоконтраст для хука не нужен.
      const styles = scenario
        ? { ...analyzed, hook: scenarioDraw }
        : chosen ? { ...analyzed, hook: plateDrawStyle(chosen.background) } : analyzed;
      if (styles.hook) {
        console.log(`Batch ${batch.id} reel ${sequence}: text style ${styles.hook.name} (box ${styles.hook.boxAlpha}, contrast ${styles.hook.contrast})`);
      }

      const filter = buildVideoFilter({
        fontFile, hookTextFile: hookFile, hookLineFiles, lines, metrics: fontMetrics, watermarkTextFile, position, fontsize, styles,
        ...(!scenario && chosen ? { textX: plateTextX(chosen.align ?? "center") } : {}),
        ...(scenario ? {
          textX: scenarioTextXExpr(chosen?.align ?? placement.align ?? SCENARIO_OVERLAY_ALIGN),
          lineHeight: scenarioLineHeight(fontsize),
          boxPadding: SCENARIO_BOX_PADDING,
        } : {}),
      });
      await execute("ffmpeg", buildRenderArgs({ input, output, filter, image }), { maxBuffer: 1024 * 1024 * 4 });
      if (scenario && musicFile) {
        try {
          finalOutput = await mixMusic({ video: output, track: musicFile, output: join(folder, `reel-${sequence}-music.mp4`) });
        } catch (error) {
          finalOutput = output;
          console.error(`Batch ${batch.id} reel ${sequence}: music mix failed, keeping reel sound`, error instanceof Error ? error.message.slice(0, 160) : error);
        }
      }
      const objectPath = await uploadReel(batch.id, sequence, finalOutput);
      return { sequence, object_path: objectPath, hook_text: hook };
    };
    const { outputs, skipped } = await renderEachSkippingBroken(
      assets,
      renderOne,
      (asset, index) => asset.sequence ?? index + 1,
      (message) => console.error(`Batch ${batch.id}: ${message}`),
      { concurrency: renderConcurrency },
    );
    await api("/complete", { batch_id: batch.id, outputs, ...(skipped.length ? { skipped } : {}) });
    console.log(`Batch ${batch.id} is ready${skipped.length ? `, skipped ${skipped.length} broken source(s)` : ""}.`);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/** /fail с повторами: без него партия остаётся в processing и на сайте вечный «Монтаж». */
async function reportFailure(batchId, message) {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      await api("/fail", { batch_id: batchId, error: message });
      return;
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      console.error(`Could not report failure for batch ${batchId} (attempt ${attempt})`, text);
      // 4xx не исправится повтором.
      if (/failed with 4\d\d/.test(text) || attempt === 3) return;
      await new Promise((resolve) => setTimeout(resolve, attempt * 2000));
    }
  }
}

async function maybeRefillAutopilot(now = Date.now()) {
  if (lastAutopilotRefill && now - lastAutopilotRefill < refillMs) return;
  lastAutopilotRefill = now;
  try {
    const result = await api("/autopilot-refill", {});
    const users = result?.users ?? 0;
    const queued = result?.queued ?? 0;
    const scheduled = result?.scheduled ?? 0;
    console.log(`Autopilot refill: ${users} user(s), queued ${queued}, scheduled ${scheduled}.`);
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    // Пока сайт ещё без адреса, не долбить его каждые 15 секунд.
    if (/failed with 404/.test(text)) lastAutopilotRefill = now;
    else lastAutopilotRefill = 0;
    console.error("Autopilot refill failed", text);
  }
}

async function claimCutJob() {
  try {
    const data = await api("/cuts-claim");
    if (!data.job) return null;
    return data;
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    // Сайт ещё без «Нарезки видео».
    if (/failed with 404/.test(text)) return null;
    throw error;
  }
}

/** «Нарезка видео»: ссылка YouTube -> клипы 1080x1920 -> загрузка -> /cuts-complete (подписи пишет сайт). */
async function processCutJob(claimed) {
  const job = claimed.job;
  const uploads = new Map((claimed.uploads ?? []).map((u) => [u.sequence, u]));
  const folder = await mkdtemp(join(tmpdir(), "reels-cuts-"));
  const started = Date.now();
  try {
    const info = await fetchInfo(job.source_url);
    const duration = checkInfo(info);
    const source = await downloadSource(job.source_url, info, folder);
    const probe = await runFfprobe(source.video).catch(() => null);
    const hasAudio = probe ? probe.hasAudio : true;
    const seconds = Math.max(1, Math.floor(duration));
    const analysisStarted = Date.now();
    const loudness = hasAudio ? await loudnessPerSecond(source.video, seconds).catch(() => null) : null;
    const heat = heatmapPerSecond(info.heatmap, seconds);
    const speech = source.cues.length ? speechPerSecond(source.cues, seconds) : null;
    const scores = scoreSeconds({ seconds, heat, loudness, speech });
    const moments = pickHighlights({ duration, scores, cues: source.cues, count: Math.min(clipCount(duration), uploads.size || 5) });
    if (!moments.length) throw new CutError("too_short", "No moments found");
    const analysisMs = Date.now() - analysisStarted;
    const renderStarted = Date.now();
    const clips = [];
    let outBytes = 0;
    for (let i = 0; i < moments.length; i += 1) {
      const m = moments[i];
      const sequence = i + 1;
      const target = uploads.get(sequence);
      if (!target) break;
      const output = join(folder, `clip-${sequence}.mp4`);
      await execute("ffmpeg", clipRenderArgs({ input: source.video, output, start: m.start, duration: m.end - m.start, hasAudio }), { timeout: 10 * 60_000, maxBuffer: 16 * 1024 * 1024 });
      const { size } = await stat(output);
      outBytes += size;
      await uploadFile(target.upload_url, output, "video/mp4");
      clips.push({ sequence, start_sec: m.start, end_sec: m.end, transcript: transcriptFor(source.cues, m.start, m.end) });
    }
    const renderMs = Date.now() - renderStarted;
    await api("/cuts-complete", {
      job_id: job.id,
      title: String(info.title ?? "").slice(0, 300),
      description: String(info.description ?? "").slice(0, 5000),
      duration_sec: duration,
      clips,
      stats: {
        source_bytes: source.bytes,
        source_height: probe?.height || Number(info.height) || null,
        out_bytes: outBytes,
        download_ms: source.downloadMs,
        analysis_ms: analysisMs,
        render_ms: renderMs,
        total_ms: Date.now() - started,
        heatmap: Boolean(heat),
        subtitles: source.subLang,
        loudness: Boolean(loudness),
      },
    });
    console.log(`Cut job ${job.id}: ${clips.length} clip(s) in ${Math.round((Date.now() - started) / 1000)} s.`);
  } catch (error) {
    const code = error instanceof CutError ? error.code : "render";
    console.error(`Cut job ${job.id} failed (${code})`, formatFailure(error));
    try {
      await api("/cuts-fail", { job_id: job.id, code, error: formatFailure(error) });
    } catch (failError) {
      console.error("Could not report cut failure", failError instanceof Error ? failError.message.slice(0, 200) : "");
    }
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

async function claimTemplateJob() {
  try {
    const data = await api("/template-claim", { story: true });
    if (!data.job) return null;
    return data;
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    // Сайт ещё без очереди 1-клик шаблонов.
    if (/failed with 404/.test(text)) return null;
    throw error;
  }
}

/** 1-клик видео-шаблон: скачивание слотов -> HyperFrames + FFmpeg + уникализация -> загрузка -> /template-complete. */
async function processTemplateJob(claimed) {
  const job = claimed.job;
  const folder = await mkdtemp(join(tmpdir(), "reels-template-"));
  try {
    if (job.mode === "story") {
      const voicePath = join(folder, "voice.mp3");
      await downloadToFile(job.voice_url, voicePath);
      let musicPath = null;
      if (job.music_url) {
        musicPath = join(folder, "music.ogg");
        await downloadToFile(job.music_url, musicPath);
      }
      const assets = new Map();
      for (const [i, a] of job.assets.entries()) {
        const path = join(folder, `asset-${i}.${a.kind === "image" ? "jpg" : "mp4"}`);
        await downloadToFile(a.url, path);
        assets.set(a.id, { kind: a.kind, path });
      }
      const outputPath = join(folder, "output.mp4");
      const result = await renderStoryVideo({
        job: {
          voicePath,
          musicPath,
          hook: job.hook,
          targetSec: job.target_sec,
          asrWords: job.asr_words,
          scenes: job.scenes.map((s) => ({ ...s, ...assets.get(s.asset_id) })),
        },
        dir: join(folder, "render"),
        outputPath,
      });
      // Ссылка на загрузку живёт минуту, поэтому берём свежую после сборки.
      const fresh = await api("/template-complete", { mode: "story-upload", job_id: job.id, object_path: job.object_path });
      await uploadFile(fresh.upload_url, outputPath, "video/mp4");
      await api("/template-complete", {
        mode: "story",
        job_id: job.id,
        object_path: job.object_path,
        duration_sec: result.durationSec,
        qc: result.qc,
        timeline: result.timeline,
      });
      console.log(`Story job ${job.id}: rendered in ${Math.round(result.totalMs / 1000)} s.`);
      return;
    }
    if (job.mode === "analyze_reference") {
      const refPath = join(folder, "reference.mp4");
      await downloadToFile(job.reference_url, refPath);
      const analysis = await analyzeReferenceToSkeleton(refPath, {
        workDir: join(folder, "analysis"),
        templateId: job.template_id ?? "reference-draft-01",
      });
      if (job.contact_sheet_upload_url && analysis.contactSheetPath) {
        await uploadFile(job.contact_sheet_upload_url, analysis.contactSheetPath, "image/jpeg");
      }
      await api("/template-complete", {
        job_id: job.id,
        mode: "analyze_reference",
        template: analysis.template,
        probe: analysis.probe,
        scene_detector: analysis.sceneDetector,
      });
      return;
    }

    let avatarPath = null;
    if (job.avatar_url) {
      avatarPath = join(folder, "avatar.mp4");
      await fetchTemplateInput(job.avatar_url, avatarPath);
    }
    let assembly = null;
    if (Array.isArray(job.assembly) && job.assembly.length) {
      const cache = new Map();
      if (job.avatar_url) cache.set(job.avatar_url, avatarPath);
      const fetchOnce = async (url) => {
        if (cache.has(url)) return cache.get(url);
        const p = join(folder, `scene-${cache.size}.bin`);
        await fetchTemplateInput(url, p);
        cache.set(url, p);
        return p;
      };
      assembly = [];
      for (const s of job.assembly.slice(0, 16)) {
        assembly.push({
          kind: s.kind,
          path: await fetchOnce(s.url),
          afterPath: s.after_url ? await fetchOnce(s.after_url) : undefined,
          weight: s.weight,
          sync: Boolean(s.sync),
          offset: s.offset,
        });
      }
    }
    let voicePath = null;
    if (job.voice_url) {
      voicePath = join(folder, "voice.audio");
      await fetchTemplateInput(job.voice_url, voicePath);
    }
    let musicPath = null;
    if (job.music_url) {
      musicPath = join(folder, "music.audio");
      await fetchTemplateInput(job.music_url, musicPath);
    }
    const outputPath = join(folder, "output.mp4");
    const result = await renderVideoTemplate({
      template: job.template,
      inputs: {
        avatarVideoPath: avatarPath,
        assembly,
        overlayEngine: job.overlay_engine ?? undefined,
        voicePath,
        musicPath,
        scriptText: job.script_text ?? "",
        language: job.language ?? "ru",
        slotValues: job.slot_values ?? {},
      },
      outputPath,
      workDir: join(folder, "render"),
      workers: renderConcurrency,
    });
    // Ссылка на загрузку живёт минуту, поэтому берём свежую после сборки.
    await withRetry(async () => {
      const fresh = await api("/template-complete", { mode: "template-upload", job_id: job.id, object_path: job.object_path });
      await uploadFile(fresh.upload_url, outputPath, "video/mp4");
    });
    await api("/template-complete", {
      job_id: job.id,
      object_path: job.object_path,
      duration_sec: result.durationSec,
      alignment: result.alignment,
      qa: result.qa,
    });
    console.log(`Template job ${job.id}: rendered in ${Math.round(result.totalMs / 1000)} s.`);
  } catch (error) {
    console.error(`Template job ${job.id} failed`, formatFailure(error));
    try {
      await withRetry(() => api("/template-fail", { job_id: job.id, error: formatFailure(error), ...(job.mode === "story" ? { mode: "story" } : {}) }));
    } catch (failError) {
      console.error("Could not report template failure", failError instanceof Error ? failError.message.slice(0, 200) : "");
    }
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

async function tick() {
  if (working) return;
  working = true;
  let batch = null;
  try {
    await maybeRefillAutopilot();
    const analysis = await claimAnalysisJob();
    if (analysis) {
      await processAnalysis(analysis);
      return;
    }
    const claimed = await claimNextBatch();
    if (!claimed) {
      const cut = await claimCutJob();
      if (cut) {
        await processCutJob(cut);
        return;
      }
      const tpl = await claimTemplateJob();
      if (tpl) await processTemplateJob(tpl);
      else await maybeCollectScenarioSamples();
      return;
    }
    batch = claimed.batch;
    if (claimed.reach) await processReachBatch(claimed);
    else await processBatch(claimed);
  } catch (error) {
    if (batch) {
      console.error(`Batch ${batch.id} failed`, error);
      await reportFailure(batch.id, formatFailure(error));
    } else {
      console.error("Could not claim a reach job or batch", error);
    }
  } finally {
    working = false;
  }
}

console.log(`Reels worker started. Polling every ${pollMs} ms (concurrency ${renderConcurrency}).`);
setInterval(() => void tick().catch((error) => console.error("Worker tick failed", error)), pollMs);
void tick().catch((error) => console.error("Worker tick failed", error));
