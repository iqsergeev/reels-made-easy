/** OKI сообщает, что кредитов мало, они закончились или их не хватает. */
export function isLowCreditsText(text: string | null | undefined): boolean {
  const t = (text ?? "").toLowerCase().replace(/ё/g, "е");
  if (!t) return false;
  const patterns = [
    /(?:не\s*хватает|не\s*хватит|не\s*хватило|недостаточно|мало|нет|закончились|заканчиваются|кончились|кончилось)\s+(?:\S+\s+){0,2}?кредит/,
    /кредит(?:ы|ов|а)?\s+(?:(?:на|у|тебя|балансе|счету|счете|этот|месяц|твоем|совсем|почти|пока|уже|сейчас|скоро|текущем)\s+){0,5}(?:не\s*хватает|не\s*хватит|не\s*хватило|недостаточно|мало|нет|закончились|заканчиваются|кончились|на\s+исходе|(?:[:=]\s*)?0(?![\d.,]))/,
    /(?:пополни(?:ть|те)?|докупи(?:ть|те)?|купи(?:ть)?)\s+(?:свой\s+)?(?:баланс|кредит|пакет\s+кредит)/,
    /недостаточно баланса/,
    /not enough credits|out of credits|credits? (?:for this month )?(?:are |have )?(?:used up|run out|running low)|insufficient credits|top up your (?:balance|credits)/,
  ];
  if (patterns.some((p) => p.test(t))) return true;
  const m = t.match(/остал(?:ось|ся|ось всего)\s+(\d+)(?:[.,]\d+)?\s*(?:из\s+[\d\s]+\s*)?кредит/);
  return Boolean(m && Number(m[1]) <= 20);
}
