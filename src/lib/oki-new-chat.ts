/**
 * «Новый чат» с клиента: пока один запрос на новый диалог ещё летит, повторное нажатие
 * (двойной клик, кнопка в боковом меню и в самом чате) получает тот же ответ, а не создаёт второй диалог.
 */
import { createOkiConversation } from "@/lib/oki-conversations.functions";

type Created = Awaited<ReturnType<typeof createOkiConversation>>;

let inflight: Promise<Created> | null = null;

export function startOkiConversation(): Promise<Created> {
  if (!inflight) {
    let call: Promise<Created>;
    try {
      call = Promise.resolve(createOkiConversation());
    } catch (e) {
      call = Promise.reject(e);
    }
    const run: Promise<Created> = call.finally(() => {
      if (inflight === run) inflight = null;
    });
    inflight = run;
  }
  return inflight;
}
