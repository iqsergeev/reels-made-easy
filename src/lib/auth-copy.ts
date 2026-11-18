import type { Lang } from "./lang-detect";

export const AUTH_COPY = {
  ru: {
    signin: {
      title: "Вход в кабинет",
      lead: "Ролики, календарь и статистика - там же, где оставили.",
      submit: "Войти",
      switchText: "Ещё нет аккаунта?",
      switchLink: "Зарегистрироваться",
    },
    signup: {
      title: "Создать аккаунт",
      lead: "Первые Reels - бесплатно. Карта не нужна.",
      submit: "Создать аккаунт",
      switchText: "Уже есть аккаунт?",
      switchLink: "Войти",
    },
    email: "Почта",
    password: "Пароль",
    passwordPlaceholder: "от 8 символов",
    showPassword: "Показать пароль",
    hidePassword: "Скрыть пароль",
    consentBefore: "Согласен с ",
    terms: "условиями использования",
    consentAnd: " и ",
    privacy: "обработкой персональных данных",
    consentError: "Подтверди согласие с условиями и обработкой данных",
    busy: "Секунду…",
    accountsSoon: "Аккаунты сейчас подключаем. Форма уже рабочая, но войти пока нельзя.",
    emailTypo: "Похоже, в адресе почты опечатка",
    passwordShort: "Пароль от 8 символов",
    forgotLink: "Забыл пароль?",
    forgot: {
      title: "Сброс пароля",
      lead: "Напиши почту, с которой входишь - пришлём ссылку для нового пароля.",
      submit: "Прислать ссылку",
      sent: (email: string) =>
        `Если аккаунт с почтой ${email} есть, письмо со ссылкой уже в пути. Открой его и перейди по ссылке - ссылка действует 1 час. Письма нет - проверь «Спам».`,
      back: "Вернуться ко входу",
    },
    reset: {
      title: "Новый пароль",
      lead: "Придумай новый пароль - дальше входи с ним.",
      newPassword: "Новый пароль",
      repeat: "Повтори пароль",
      mismatch: "Пароли не совпадают",
      submit: "Сохранить и войти",
      checking: "Проверяем ссылку…",
      invalid: "Ссылка устарела или уже использована. Запроси новую - это займёт минуту.",
      again: "Запросить новую ссылку",
      saved: "Пароль сохранён. Открываем кабинет…",
    },
  },
  en: {
    signin: {
      title: "Sign in",
      lead: "Reels, calendar and stats - right where you left them.",
      submit: "Sign in",
      switchText: "Don't have an account?",
      switchLink: "Create one",
    },
    signup: {
      title: "Create an account",
      lead: "Your first Reels are free. No card needed.",
      submit: "Create account",
      switchText: "Already have an account?",
      switchLink: "Sign in",
    },
    email: "Email",
    password: "Password",
    passwordPlaceholder: "at least 8 characters",
    showPassword: "Show password",
    hidePassword: "Hide password",
    consentBefore: "I agree to the ",
    terms: "terms of use",
    consentAnd: " and ",
    privacy: "processing of personal data",
    consentError: "Please accept the terms and the privacy policy",
    busy: "Just a moment…",
    accountsSoon: "Accounts are being connected. The form works, but you can't sign in yet.",
    emailTypo: "That email address looks like a typo",
    passwordShort: "Password must be at least 8 characters",
    forgotLink: "Forgot password?",
    forgot: {
      title: "Reset password",
      lead: "Enter the email you sign in with - we'll send a link to set a new password.",
      submit: "Send link",
      sent: (email: string) =>
        `If an account with ${email} exists, the email with a link is on its way. Open it and follow the link - it works for 1 hour. No email - check Spam.`,
      back: "Back to sign in",
    },
    reset: {
      title: "New password",
      lead: "Choose a new password - use it to sign in from now on.",
      newPassword: "New password",
      repeat: "Repeat password",
      mismatch: "Passwords don't match",
      submit: "Save and sign in",
      checking: "Checking the link…",
      invalid: "This link has expired or was already used. Request a new one - it takes a minute.",
      again: "Request a new link",
      saved: "Password saved. Opening your account…",
    },
  },
} as const;

export function authCopy(lang: Lang = "en") {
  return AUTH_COPY[lang];
}

export const ERROR_COPY = {
  ru: {
    notFoundTitle: "Страница не найдена",
    notFoundText: "Такой страницы нет или её перенесли.",
    home: "На главную",
    errorTitle: "Страница не загрузилась",
    errorText: "Что-то пошло не так. Можно обновить или вернуться на главную.",
    retry: "Попробовать снова",
  },
  en: {
    notFoundTitle: "Page not found",
    notFoundText: "The page you're looking for doesn't exist or has been moved.",
    home: "Go home",
    errorTitle: "This page didn't load",
    errorText: "Something went wrong on our end. You can try refreshing or head back home.",
    retry: "Try again",
  },
} as const;
