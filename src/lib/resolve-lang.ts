import { createIsomorphicFn } from "@tanstack/react-start";
import { getCookie, getRequest } from "@tanstack/react-start/server";
import {
  LANG_KEY,
  countryFromRequest,
  parseAcceptLanguage,
  parseLangCookie,
  readSavedLang,
  resolveLang,
  type LangResolution,
} from "./lang-detect";

/** Язык текущего запроса: на сервере — cookie, geo-заголовок и Accept-Language. */
export const resolveRequestLang = createIsomorphicFn()
  .server((): LangResolution => {
    const request = getRequest();
    return resolveLang({
      saved: getCookie(LANG_KEY) ?? parseLangCookie(request.headers.get("cookie")),
      country: countryFromRequest(request),
      languages: parseAcceptLanguage(request.headers.get("accept-language")),
    });
  })
  .client((): LangResolution =>
    resolveLang({
      saved: readSavedLang(),
      languages: navigator.languages ?? [navigator.language],
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone ?? "",
    }),
  );
