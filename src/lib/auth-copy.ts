import type { Lang } from "./lang-detect";

export const AUTH_COPY = {
  ru: {
    signin: {
      title: "Вход в кабинет",
      lead: "Напиши почту - пришлём код для входа. Пароль не нужен.",
      submit: "Получить код",
      switchText: "Ещё нет аккаунта?",
      switchLink: "Зарегистрироваться",
    },
    signup: {
      title: "Создать аккаунт",
      lead: "Первые Reels - бесплатно. Карта не нужна. Пароль не нужен - пришлём код на почту.",
      submit: "Получить код",
      switchText: "Уже есть аккаунт?",
      switchLink: "Войти",
    },
    email: "Почта",
    consentBefore: "Согласен с ",
    terms: "условиями использования",
    consentAnd: " и ",
    privacy: "обработкой персональных данных",
    consentError: "Подтверди согласие с условиями и обработкой данных",
    consentNoteBefore: "Если аккаунта ещё нет, он создастся сам. Продолжая, ты соглашаешься с ",
    busy: "Секунду…",
    sendCodeTimeout: "Ответ задерживается. Проверь почту, включая спам. Если кода нет, попробуй ещё раз - а если включён VPN, отключи его или добавь xreels.one в исключения.",
    sendCodeNetworkError: "Не удалось запросить код. Проверь интернет и попробуй ещё раз.",
    vpnHint: "При включённом VPN сайт и вход могут работать с перебоями - отключи его или добавь xreels.one в исключения.",
    verifyTimeout: "Нет связи с сервером - попробуй ещё раз. Если включён VPN, отключи его или добавь xreels.one в исключения.",
    accountsSoon: "Аккаунты сейчас подключаем. Форма уже рабочая, но войти пока нельзя.",
    emailEmpty: "Введи почту",
    emailTypo: "Похоже, в адресе почты опечатка",
    code: {
      title: "Введи код из письма",
      confirmLink: "Вход в xReels",
      confirmLinkLead: "Подтверди, что хочешь войти по ссылке из письма.",
      confirmLinkButton: "Подтвердить вход",
      linkConnection: "Не удалось подтвердить вход. Если кабинет не открылся, запроси новый код.",
      lead: (email: string) =>
        `Мы отправили код на ${email}. Он действует недолго. Письма нет - проверь «Спам».`,
      label: "Код из письма",
      placeholder: "00000000",
      submit: "Войти",
      incomplete: "Введи все цифры из письма",
      resend: "Отправить код ещё раз",
      resendIn: (seconds: number) => `Отправить код ещё раз через ${seconds} с`,
      resent: "Отправили новый код",
      changeEmail: "Изменить почту",
      linkExpired:
        "Ссылка из письма устарела или уже использована. Введи почту - пришлём новый код.",
      linkFailed:
        "Код из ссылки не подошёл: он устарел или уже использован. Введи почту - пришлём новый код.",
      linkBroken: "Ссылка из письма открылась не полностью. Введи почту - пришлём новый код.",
    },
  },
  en: {
    signin: {
      title: "Sign in",
      lead: "Enter your email - we'll send you a sign-in code. No password needed.",
      submit: "Get a code",
      switchText: "Don't have an account?",
      switchLink: "Create one",
    },
    signup: {
      title: "Create an account",
      lead: "Your first Reels are free. No card needed. No password - we'll email you a code.",
      submit: "Get a code",
      switchText: "Already have an account?",
      switchLink: "Sign in",
    },
    email: "Email",
    consentBefore: "I agree to the ",
    terms: "terms of use",
    consentAnd: " and ",
    privacy: "processing of personal data",
    consentError: "Please accept the terms and the privacy policy",
    consentNoteBefore: "If you don't have an account yet, one is created for you. By continuing you agree to the ",
    busy: "Just a moment…",
    sendCodeTimeout: "The response is taking longer than usual. Check your inbox and spam. If there is no code, try again shortly.",
    sendCodeNetworkError: "Could not request the code. Check your connection and try again.",
    vpnHint: "With a VPN on, the site and sign-in may be unstable - turn it off or add xreels.one to its exceptions.",
    verifyTimeout: "No connection to the server - try again. If a VPN is on, turn it off or add xreels.one to its exceptions.",
    accountsSoon: "Accounts are being connected. The form works, but you can't sign in yet.",
    emailEmpty: "Enter your email",
    emailTypo: "That email address looks like a typo",
    code: {
      title: "Enter the code from the email",
      confirmLink: "Sign in to xReels",
      confirmLinkLead: "Confirm you want to sign in using the link in your email.",
      confirmLinkButton: "Confirm sign-in",
      linkConnection: "Could not confirm sign-in. If the dashboard did not open, request a new code.",
      lead: (email: string) =>
        `We sent a code to ${email}. It works for a short time. No email - check Spam.`,
      label: "Code from the email",
      placeholder: "00000000",
      submit: "Sign in",
      incomplete: "Enter all the digits from the email",
      resend: "Send the code again",
      resendIn: (seconds: number) => `Send the code again in ${seconds} s`,
      resent: "We sent a new code",
      changeEmail: "Change email",
      linkExpired:
        "The link from the email has expired or was already used. Enter your email and we'll send a new code.",
      linkFailed:
        "The code from the link didn't work: it has expired or was already used. Enter your email and we'll send a new code.",
      linkBroken: "The link from the email didn't open fully. Enter your email and we'll send a new code.",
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
