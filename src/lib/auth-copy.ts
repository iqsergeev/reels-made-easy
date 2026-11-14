import type { Lang } from "./lang-detect";

export const AUTH_COPY = {
  ru: {
    signin: {
      title: "Вход в кабинет",
      lead: "Партии, календарь и статистика — там же, где оставили.",
      submit: "Войти",
      switchText: "Ещё нет аккаунта?",
      switchLink: "Зарегистрироваться",
    },
    signup: {
      title: "Создать аккаунт",
      lead: "Первая партия Reels — бесплатно. Карта не нужна.",
      submit: "Создать аккаунт",
      switchText: "Уже есть аккаунт?",
      switchLink: "Войти",
    },
    email: "Почта",
    password: "Пароль",
    passwordPlaceholder: "от 8 символов",
    consentBefore: "Согласен с ",
    terms: "условиями использования",
    consentAnd: " и ",
    privacy: "обработкой персональных данных",
    consentError: "Подтверди согласие с условиями и обработкой данных",
    busy: "Секунду…",
    accountsSoon: "Аккаунты сейчас подключаем. Форма уже рабочая, но войти пока нельзя.",
    emailTypo: "Похоже, в адресе почты опечатка",
    passwordShort: "Пароль от 8 символов",
  },
  en: {
    signin: {
      title: "Sign in",
      lead: "Batches, calendar and stats — right where you left them.",
      submit: "Sign in",
      switchText: "Don't have an account?",
      switchLink: "Create one",
    },
    signup: {
      title: "Create an account",
      lead: "Your first batch of Reels is free. No card needed.",
      submit: "Create account",
      switchText: "Already have an account?",
      switchLink: "Sign in",
    },
    email: "Email",
    password: "Password",
    passwordPlaceholder: "at least 8 characters",
    consentBefore: "I agree to the ",
    terms: "terms of use",
    consentAnd: " and ",
    privacy: "processing of personal data",
    consentError: "Please accept the terms and the privacy policy",
    busy: "Just a moment…",
    accountsSoon: "Accounts are being connected. The form works, but you can't sign in yet.",
    emailTypo: "That email address looks like a typo",
    passwordShort: "Password must be at least 8 characters",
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
