/**
 * Можно ли удалить ролик из «Календаря».
 *
 *  Нельзя только ролик, который уже стоит в очереди Instagram (Zernio, scheduled):
 *  удаление здесь не отменит публикацию, и ролик выйдет, хотя в кабинете его уже нет.
 *  Опубликованный удалить можно: в Instagram он остаётся, из кабинета пропадает.
 */
export type CalendarDeleteBlock = "scheduled";

export function calendarDeleteBlock(publishStatus: string): CalendarDeleteBlock | null {
  return publishStatus === "scheduled" ? "scheduled" : null;
}
