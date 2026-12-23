/** Полная навигация после входа: страница перезагружается и кабинет стартует с чистой сессией. */
/** После входа всегда главный экран кабинета - чат OKI, а не старый «Контент-завод». */
export const AFTER_LOGIN_PATH = "/cabinet?section=chat";

export function leaveToCabinet(path = AFTER_LOGIN_PATH): void {
  window.location.assign(path);
}
