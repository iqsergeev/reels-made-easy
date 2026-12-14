import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { hydrateRoot } from "react-dom/client";
import { BootLoaderShell } from "@/components/cabinet/BootLoader";

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("заставка кабинета: гидратация (React #418)", () => {
  it("скрипт оболочки уже напечатал строку до гидратации - ошибки несовпадения нет", async () => {
    const container = document.createElement("div");
    container.innerHTML = renderToString(<BootLoaderShell lang="ru" />);
    document.body.appendChild(container);
    // То же, что делает bootLoaderShellScript, если React загрузился позже 300 мс: показ, печать строки и статуса.
    container.querySelector("#boot-loader")!.removeAttribute("hidden");
    container.querySelector("#boot-loader")!.classList.add("boot-loader-visible");
    container.querySelector("#boot-loader-line")!.textContent = "Собираю ролики из твоих подло";
    container.querySelector("#boot-loader-status")!.textContent = "Собираю ролики из твоих подложек";
    (container.querySelector("#boot-loader-caret") as HTMLElement).hidden = false;
    const errors: unknown[] = [];
    vi.spyOn(console, "error").mockImplementation((...a) => {
      errors.push(a);
    });
    await act(async () => {
      hydrateRoot(container, <BootLoaderShell lang="ru" />, { onRecoverableError: (e) => errors.push(e) });
    });
    expect(errors).toEqual([]);
    // Напечатанный скриптом текст на месте: React его не стёр.
    expect(container.querySelector("#boot-loader-line")!.textContent).toBe("Собираю ролики из твоих подло");
    expect(container.querySelector("#boot-loader-status")!.textContent).toBe("Собираю ролики из твоих подложек");
  });
});
