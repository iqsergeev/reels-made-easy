/** Аккаунты кабинета.
 *
 *  Бэкенда у проекта пока нет: база и авторизация включаются на стороне
 *  Lovable (Cloud), из кода в репозитории их не поднять. Поэтому здесь
 *  описан интерфейс, на который уже опираются формы входа и регистрации,
 *  и одна заглушка. Когда Cloud будет включён, останется заменить тела
 *  функций вызовами его клиента — разметку и состояния форм трогать не надо.
 */

export type AuthResult = { ok: true } | { ok: false; message: string };

/** Правда ли, что аккаунты уже подключены. Формы по этому флагу решают,
 *  показывать ли предупреждение, что вход ещё не работает. */
export const AUTH_READY = false;

const NOT_READY: AuthResult = {
  ok: false,
  message: "Аккаунты ещё не подключены. Это последний шаг — скоро откроем вход.",
};

export async function signUp(_email: string, _password: string): Promise<AuthResult> {
  return NOT_READY;
}

export async function signIn(_email: string, _password: string): Promise<AuthResult> {
  return NOT_READY;
}

export async function signOut(): Promise<void> {
  /* подключится вместе с Cloud */
}

/** Минимальные проверки на стороне формы, чтобы не слать заведомо плохие данные. */
export function validate(email: string, password: string): { email?: string; password?: string } {
  const errors: { email?: string; password?: string } = {};
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
    errors.email = "Похоже, в адресе почты опечатка";
  }
  if (password.length < 8) {
    errors.password = "Пароль от 8 символов";
  }
  return errors;
}
