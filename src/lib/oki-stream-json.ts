/**
 * Потоковое извлечение поля "answer" из JSON-ответа classifyHelp ({"intent":...,"answer":"..."}).
 * Позволяет отдавать текст пользователю по мере генерации, не ломая классификацию intent и разметку [[oki-next:...]].
 */

const NEXT_TAG = "[[oki-next:";

/** Сколько символов в конце строки могут быть началом тега [[oki-next:... (их держим до прояснения). */
function pendingNextTagTail(s: string): number {
  const openIdx = s.lastIndexOf(NEXT_TAG);
  if (openIdx >= 0) {
    // Полный или незавершённый тег [[oki-next:... - всё начиная с него не показываем пользователю.
    return s.length - openIdx;
  }
  const maxCheck = Math.min(s.length, NEXT_TAG.length - 1);
  for (let len = maxCheck; len >= 1; len--) {
    if (s.endsWith(NEXT_TAG.slice(0, len))) return len;
  }
  return 0;
}

export type HelpJsonAnswerStreamer = {
  /** Добавить очередной кусок сырого JSON от модели; вернуть новую видимую дельту ответа (или ""). */
  push(chunk: string): string;
  /** Весь видимый текст ответа, уже отданный наружу. */
  visibleText(): string;
};

export function createHelpJsonAnswerStreamer(opts?: { forceHelp?: boolean | undefined }): HelpJsonAnswerStreamer {
  const forceHelp = Boolean(opts?.forceHelp);
  let raw = "";
  let intentChecked = false;
  let suppressed = false;
  let answerStart = -1; // индекс первого символа внутри кавычек значения "answer"
  let scanPos = 0; // текущая позиция в raw внутри строки "answer"
  let finished = false;
  let decoded = ""; // всё раскодированное из строки "answer" (включая возможный [[oki-next:...]])
  let emittedLen = 0; // сколько символов из decoded уже отдано наружу

  const checkIntent = () => {
    if (intentChecked) return;
    const m = raw.match(/"intent"\s*:\s*"([^"]+)"/);
    if (!m) return;
    intentChecked = true;
    const intent = m[1];
    if (intent !== "help" && !forceHelp) {
      suppressed = true;
    }
  };

  const findAnswerStart = () => {
    if (answerStart >= 0) return;
    const m = raw.match(/"answer"\s*:\s*/);
    if (!m || m.index === undefined) return;
    const valIdx = m.index + m[0].length;
    if (valIdx >= raw.length) return;
    const ch = raw[valIdx];
    if (ch === '"') {
      answerStart = valIdx + 1;
      scanPos = answerStart;
    } else if (ch === "n") {
      // "answer": null
      suppressed = true;
      finished = true;
    }
  };

  const scanAnswer = () => {
    while (scanPos < raw.length && !finished) {
      const ch = raw[scanPos]!;
      if (ch === '"') {
        finished = true;
        scanPos += 1;
        break;
      }
      if (ch === "\\") {
        if (scanPos + 1 >= raw.length) break; // ждём следующий символ escape-последовательности
        const next = raw[scanPos + 1]!;
        if (next === "u") {
          if (scanPos + 6 > raw.length) break; // ждём все 4 hex-цифры
          const hex = raw.slice(scanPos + 2, scanPos + 6);
          const code = Number.parseInt(hex, 16);
          decoded += Number.isFinite(code) ? String.fromCharCode(code) : raw.slice(scanPos, scanPos + 6);
          scanPos += 6;
          continue;
        }
        if (next === "n") decoded += "\n";
        else if (next === "r") decoded += "\r";
        else if (next === "t") decoded += "\t";
        else if (next === "b") decoded += "\b";
        else if (next === "f") decoded += "\f";
        else decoded += next; // ", \, /
        scanPos += 2;
        continue;
      }
      decoded += ch;
      scanPos += 1;
    }
  };

  return {
    push(chunk: string): string {
      if (!chunk || suppressed || finished) return "";
      raw += chunk;
      checkIntent();
      if (suppressed) return "";
      findAnswerStart();
      if (suppressed || answerStart < 0) return "";
      scanAnswer();

      // Если уже встретился [[oki-next:..., отрезаем хвост с него; иначе держим возможный префикс.
      const tail = pendingNextTagTail(decoded);
      const safeLen = Math.max(emittedLen, decoded.length - tail);
      if (safeLen <= emittedLen) return "";
      const delta = decoded.slice(emittedLen, safeLen);
      emittedLen = safeLen;
      return delta;
    },
    visibleText(): string {
      return decoded.slice(0, emittedLen);
    },
  };
}
