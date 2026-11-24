import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import {
  EMPTY_BRIEF,
  NICHES,
  NICHE_HOOKS,
  cleanSubtype,
  fallbackHooks,
  nichePrompt,
  normalizeNicheId,
  type Brief,
} from "@/lib/cabinet-content";
import { cabinetDict } from "@/lib/cabinet-i18n";
import { nicheDisplayLabel } from "@/lib/niche-label";
import { LangProvider } from "@/lib/i18n";
import { DirectionPicker } from "@/components/cabinet/DirectionPicker";

describe("направления", () => {
  it("ровно три: недвижимость, МЛМ, личный блог / эксперт", () => {
    expect(NICHES.map((n) => n.id)).toEqual(["realty", "mlm", "blog"]);
    expect(Object.keys(NICHE_HOOKS)).toEqual(["realty", "mlm", "blog"]);
    for (const id of ["realty", "mlm", "blog"] as const) {
      expect(NICHE_HOOKS[id].ru).toHaveLength(3);
      expect(NICHE_HOOKS[id].en).toHaveLength(3);
    }
  });
  it("старые ниши читаются как «Личный блог / эксперт»", () => {
    for (const old of ["expert", "beauty", "auto", "fitness", "food"])
      expect(normalizeNicheId(old)).toBe("blog");
    expect(normalizeNicheId("realty")).toBe("realty");
    expect(normalizeNicheId(null)).toBeNull();
    expect(normalizeNicheId("nope")).toBeNull();
    expect(fallbackHooks("food", "ru", 1)[0]).toBe(NICHE_HOOKS.blog.ru[0]);
  });
  it("подтип: известный id, свой текст только там, где есть «Другое»", () => {
    expect(cleanSubtype("realty", "broker")).toBe("broker");
    expect(cleanSubtype("realty", "Коуч")).toBe("");
    expect(cleanSubtype("mlm", "psychologist")).toBe("");
    expect(cleanSubtype("blog", "  Нутрициолог  ")).toBe("Нутрициолог");
    expect(cleanSubtype("blog", "x".repeat(80))).toHaveLength(40);
    expect(cleanSubtype("", "tarot")).toBe("");
  });
  it("подтип уходит в промпт генерации, личный блог - отдельная подача", () => {
    expect(nichePrompt("realty", "realtor")).toEqual({
      id: "realty",
      label: "Недвижимость (риелтор)",
      personal: false,
    });
    expect(nichePrompt("blog", "psychologist").label).toBe("Личный блог / эксперт (психолог)");
    expect(nichePrompt("blog", "Коуч").label).toBe("Личный блог / эксперт (Коуч)");
    expect(nichePrompt("blog", "personal").personal).toBe(true);
    expect(nichePrompt("expert", null)).toEqual({
      id: "blog",
      label: "Личный блог / эксперт",
      personal: false,
    });
    expect(nichePrompt(null).id).toBe("blog");
  });
  it("подпись в интерфейсе: направление и подтип", () => {
    const ru = cabinetDict("ru");
    expect(nicheDisplayLabel(ru, "realty", "realtor")).toBe("Недвижимость · Риелтор");
    expect(nicheDisplayLabel(ru, "blog", "Коуч")).toBe("Личный блог / эксперт · Коуч");
    expect(nicheDisplayLabel(ru, "mlm", "")).toBe("МЛМ / сетевой бизнес");
    expect(nicheDisplayLabel(ru, "fitness", null)).toBe("Личный блог / эксперт");
    expect(nicheDisplayLabel(ru, null)).toBeNull();
  });
  it("в подписях нет слова «ниша» и длинного тире", () => {
    const text = JSON.stringify({
      n: cabinetDict("ru").niches,
      s: cabinetDict("ru").nicheSubtypes,
      x: cabinetDict("ru").niche,
    });
    expect(text).not.toMatch(/ниш/i);
    expect(text).not.toContain("—");
  });
});

function Harness({ onChange }: { onChange: (b: Brief) => void }) {
  const [brief, setBrief] = useState<Brief>(EMPTY_BRIEF);
  return (
    <DirectionPicker
      brief={brief}
      onChange={(patch) => {
        const next = { ...brief, ...patch };
        setBrief(next);
        onChange(next);
      }}
    />
  );
}

describe("DirectionPicker", () => {
  it("подтипы появляются после выбора направления, «Другое» открывает поле", () => {
    const onChange = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <Harness onChange={onChange} />
      </LangProvider>,
    );
    expect(screen.getAllByRole("button")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Недвижимость" }));
    expect(screen.getByRole("button", { name: "Риелтор" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Брокер" }));
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ niche: "realty", nicheSubtype: "broker" }),
    );
    expect(screen.queryByRole("button", { name: "Другое" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "МЛМ / сетевой бизнес" }));
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ niche: "mlm", nicheSubtype: "" }),
    );
    expect(screen.queryByRole("button", { name: "Риелтор" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Личный блог / эксперт" }));
    expect(screen.getByRole("button", { name: "Психолог" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Таролог" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Другое" }));
    fireEvent.change(screen.getByPlaceholderText(/коуч/), { target: { value: "Нутрициолог" } });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ niche: "blog", nicheSubtype: "Нутрициолог" }),
    );
  });
});
