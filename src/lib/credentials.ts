/** Полная навигация после входа: страница перезагружается и кабинет стартует с чистой сессией. */
export function leaveToCabinet(path = "/cabinet"): void {
  window.location.assign(path);
}
