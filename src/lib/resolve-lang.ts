import { createIsomorphicFn } from "@tanstack/react-start";
import { getCookie, getRequest } from "@tanstack/react-start/server";
import {
  LANG_KEY,
  parseAcceptLanguage,
  parseLangCookie,
  readSavedLang,
  resolveLang,
  type LangResolution,
} from "./lang-detect";

/** Язык текущего запроса: на сервере — cookie и Accept-Language, в браузере — cookie и язык системы. */
export const resolveRequestLang = createIsomorphicFn()
  .server((): LangResolution => {
    const request = getRequest();
    return resolveLang({
      saved: getCookie(LANG_KEY) ?? parseLangCookie(request.headers.get("cookie")),
      languages: parseAcceptLanguage(request.headers.get("accept-language")),
    });
  })
  .client((): LangResolution =>
    resolveLang({
      saved: readSavedLang(),
      languages: navigator.languages ?? [navigator.language],
    }),
  );
