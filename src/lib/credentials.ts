/**
 * Менеджеры паролей (Safari, Chrome на Mac и ПК) предлагают сохранить пароль, только когда
 * форма ушла вместе со страницей. SPA-переход оставляет форму на экране, поэтому после
 * успешного входа мы сами отдаём пару в Chrome и делаем полную навигацию.
 */
type PasswordCredentialCtor = new (form: HTMLFormElement) => Credential;

/** Отдаёт введённую пару браузеру (Chrome/Edge). Где API нет - молча ничего не делает. */
export async function storeFormCredential(form: HTMLFormElement | null): Promise<void> {
  try {
    const Ctor = (window as unknown as { PasswordCredential?: PasswordCredentialCtor })
      .PasswordCredential;
    if (!form || !Ctor || !navigator.credentials?.store) return;
    // Не ждём дольше секунды: сохранение не должно задерживать вход.
    await Promise.race([
      navigator.credentials.store(new Ctor(form)),
      new Promise((resolve) => setTimeout(resolve, 1000)),
    ]);
  } catch {
    /* браузер отказал или поля не подошли - вход всё равно успешен */
  }
}

/** Полная навигация: форма с паролем выгружается вместе со страницей - Safari и Chrome предлагают сохранить. */
export function leaveToCabinet(path = "/cabinet"): void {
  window.location.assign(path);
}
