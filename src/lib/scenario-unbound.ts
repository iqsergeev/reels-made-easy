/** Клиентский флаг: человек согласился собрать сценарные ролики без распаковки. */
const KEY = "xreels:scenario-unbound";

export function readScenarioUnbound(): boolean {
  try {
    return window.localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function writeScenarioUnbound(on: boolean): void {
  try {
    window.localStorage.setItem(KEY, on ? "1" : "0");
  } catch {
    /* ignore */
  }
}
