/** Ранее загруженные пользователем картинки-референсы (вложения из хранилища) для выбора в «Выбери картинку». */
export type ImageRefItem = {
  id: string;
  name: string;
  /** Стабильный адрес storage://chat-attachments/<uid>/... - его принимает сервер при запуске генерации. */
  ref: string;
  /** Подписанная ссылка для миниатюры. */
  url: string;
  createdAt: string;
};
