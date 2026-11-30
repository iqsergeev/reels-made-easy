import { afterEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/components/cabinet/OnboardingChat", () => ({
  OnboardingChat: (p: { eyebrow?: string; onDone: (b: Record<string, unknown>) => void }) => (
    <section data-testid="onboarding-chat">
      <div>{p.eyebrow}</div>
      <button
        type="button"
        onClick={() =>
          p.onDone({ niche: "realty", nicheSubtype: "realtor", about: "", product: "", audience: "", tone: "ty", notes: [] })
        }
      >
        Дальше
      </button>
    </section>
  ),
}));
vi.mock("@/components/cabinet/HookPreview", () => ({
  HookPreview: (p: {
    eyebrow?: string;
    title?: string;
    confirmLabel?: string;
    clips: unknown[];
    onQueued: () => void;
    codeWords?: boolean;
  }) => (
    <section data-code-words={String(p.codeWords)}>
      <p>{p.eyebrow}</p>
      <h1>{p.title}</h1>
      <p>clips:{p.clips.length}</p>
      <button type="button" onClick={p.onQueued}>
        {p.confirmLabel}
      </button>
    </section>
  ),
}));

vi.mock("@/lib/upload-queue", async (orig) => ({
  ...(await orig<typeof import("@/lib/upload-queue")>()),
  isReadableVideo: async () => true,
}));

import { BuildBenefits, NewUserFunnel } from "@/components/cabinet/NewUserFunnel";
import { ru as ruDict } from "@/lib/cabinet-i18n/ru";
import { en as enDict } from "@/lib/cabinet-i18n/en";
import type { BackingLibrary } from "@/components/cabinet/SharedBackings";
import { EMPTY_BRIEF, type Brief } from "@/lib/cabinet-content";
import type { CabinetBatch, CabinetOutput } from "@/lib/cabinet.functions";
import { FUNNEL_START, type FunnelState } from "@/lib/new-user-funnel";
import { LangProvider } from "@/lib/i18n";

const backing = (path: string) => ({
  path,
  name: `${path}.mp4`,
  size: 2048,
  contentType: "video/mp4",
  url: `https://example.test/${path}.mp4`,
  lastUsedAt: null,
});

function store(paths: string[]): BackingLibrary {
  const backings = paths.map(backing);
  return {
    loaded: true,
    failed: false,
    library: true,
    backings,
    selectedPaths: [],
    selected: [],
    primary: null,
    toggle: vi.fn(),
    reload: vi.fn(async () => undefined),
    upload: vi.fn(),
    remove: vi.fn(),
    lastAutopilot: null,
    markUsed: vi.fn(),
    interrupted: [],
    dismissInterrupted: vi.fn(),
  };
}

type Ext = {
  activeBatches?: CabinetBatch[];
  readyBatch?: CabinetBatch | null;
  outputs?: CabinetOutput[];
};

function Harness({
  initial,
  ext,
  lib,
  onFinish,
  onQueued,
}: {
  initial: FunnelState;
  ext: Ext;
  lib: BackingLibrary;
  onFinish: () => void;
  onQueued: () => void;
}) {
  const [state, setState] = useState(initial);
  const [brief, setBrief] = useState<Brief>(EMPTY_BRIEF);
  return (
    <LangProvider initialLang="ru" initialSource="saved">
      <NewUserFunnel
        state={state}
        onState={setState}
        store={lib}
        brief={brief}
        onBriefChange={(p) => setBrief((b) => ({ ...b, ...p }))}
        onBriefSave={() => undefined}
        activeBatches={ext.activeBatches ?? []}
        readyBatch={ext.readyBatch ?? null}
        latest={ext.readyBatch ?? ext.activeBatches?.[0] ?? null}
        outputs={ext.outputs ?? []}
        onQueued={onQueued}
        onFinish={onFinish}
      />
    </LangProvider>
  );
}

const batch = (id: string, status: string): CabinetBatch => ({
  id,
  status,
  createdAt: "2026-11-17T03:00:00Z",
  sourceCount: 1,
  kind: "regular",
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("NewUserFunnel", () => {
  it("step 1 shows «Загрузить видео», examples and a sticky «Дальше» enabled after one upload", () => {
    const empty = render(
      <Harness
        initial={FUNNEL_START}
        ext={{}}
        lib={store([])}
        onFinish={vi.fn()}
        onQueued={vi.fn()}
      />,
    );
    expect(screen.getByText("Шаг 1 из 6")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Загрузи подложки");
    expect(screen.getByRole("button", { name: /Загрузить видео/ })).toBeInTheDocument();
    expect(screen.getByText("Примеры подложек")).toBeInTheDocument();
    const nextEmpty = screen.getByRole("button", { name: /Дальше/ });
    expect(nextEmpty).toBeDisabled();
    expect(nextEmpty.closest("[data-sticky-cta]")).not.toBeNull();
    expect(screen.getByText(/6-10 секунд, ты в кадре/)).toBeInTheDocument();
    expect(screen.queryByText(/нишу/i)).toBeNull();
    expect(screen.queryByText(/Instagram/)).toBeNull();
    empty.unmount();

    render(
      <Harness
        initial={{ step: "backings", paths: ["a"] }}
        ext={{}}
        lib={store(["a"])}
        onFinish={vi.fn()}
        onQueued={vi.fn()}
      />,
    );
    expect(screen.getByText("Загружено 1 из 3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Дальше/ })).toBeEnabled();
  });

  it("shows per-file progress and keeps «Дальше» disabled while uploading", async () => {
    const lib = store(["a"]);
    let report: (p: number) => void = () => undefined;
    let finish: (v: unknown) => void = () => undefined;
    lib.upload = vi.fn((_file: File, onProgress: (p: number) => void) => {
      report = onProgress;
      return new Promise((res) => {
        finish = res;
      });
    }) as unknown as BackingLibrary["upload"];
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    const { container } = render(
      <Harness
        initial={FUNNEL_START}
        ext={{}}
        lib={lib}
        onFinish={vi.fn()}
        onQueued={vi.fn()}
      />,
    );
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    const file = new File([new Uint8Array(4096)], "clip.mp4", { type: "video/mp4" });
    await act(async () => {
      fireEvent.change(input, { target: { files: [file] } });
    });
    await act(async () => report(40));
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "40");
    expect(screen.getByRole("button", { name: /Дальше/ })).toBeDisabled();
    await act(async () => finish({ ...backing("a"), durationSec: 4 }));
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.getByRole("button", { name: /Дальше/ })).toBeEnabled();
    expect(screen.getByRole("status")).toHaveTextContent("короче 6 секунд");
  });

  it("blocks more uploads at three base videos", () => {
    render(
      <Harness
        initial={{ step: "backings", paths: ["a", "b", "c"] }}
        ext={{}}
        lib={store(["a", "b", "c"])}
        onFinish={vi.fn()}
        onQueued={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: /Загрузить видео/ })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("walks all six steps in order, without an Instagram step", () => {
    const onQueued = vi.fn();
    const onFinish = vi.fn();
    const lib = store(["a", "b"]);
    const { rerender } = render(
      <Harness
        initial={{ step: "backings", paths: ["a", "b"] }}
        ext={{}}
        lib={lib}
        onFinish={onFinish}
        onQueued={onQueued}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Дальше/ }));

    expect(screen.getByText("Шаг 2 из 6")).toBeInTheDocument();
    // Шаг 2 - онбординг-чат: направление он определяет сам и отдаёт бриф воронке.
    expect(screen.getByTestId("onboarding-chat")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Дальше/ }));

    expect(screen.queryByText(/Instagram/)).toBeNull();
    expect(screen.getByText("Шаг 3 из 6")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Сгенерируем хуки-заголовки",
    );
    fireEvent.click(screen.getByRole("button", { name: /Сгенерировать хуки/ }));

    expect(screen.getByText("Шаг 4 из 6")).toBeInTheDocument();
    expect(screen.getByText("clips:2")).toBeInTheDocument();
    // В воронке кодовых слов нет.
    expect(document.querySelector("[data-code-words]")).toHaveAttribute("data-code-words", "false");
    fireEvent.click(screen.getByRole("button", { name: "Собрать видео" }));
    expect(onQueued).toHaveBeenCalled();

    expect(screen.getByText("Шаг 5 из 6")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Собираем ролики");

    rerender(
      <Harness
        initial={{ step: "backings", paths: [] }}
        ext={{ activeBatches: [batch("b1", "processing")] }}
        lib={lib}
        onFinish={onFinish}
        onQueued={onQueued}
      />,
    );
    expect(screen.getByText("Монтаж")).toBeInTheDocument();

    rerender(
      <Harness
        initial={{ step: "backings", paths: [] }}
        ext={{
          readyBatch: batch("b1", "ready"),
          outputs: [
            {
              id: "o1",
              sequence: 1,
              hook: "h",
              caption: "",
              url: "https://example.test/o1.mp4",
              downloadUrl: "",
              publishStatus: "draft",
              scheduledFor: null,
              kind: "regular",
            },
            {
              id: "o2",
              sequence: 2,
              hook: "h",
              caption: "",
              url: "https://example.test/o2.mp4",
              downloadUrl: "",
              publishStatus: "draft",
              scheduledFor: null,
              kind: "regular",
            },
          ],
        }}
        lib={lib}
        onFinish={onFinish}
        onQueued={onQueued}
      />,
    );
    expect(screen.getByText("Шаг 6 из 6")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Твои ролики готовы");
    expect(document.querySelectorAll("video")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: /Перейти в кабинет/ }));
    expect(onFinish).toHaveBeenCalled();
  });

  it("offers a retry when the build fails", () => {
    render(
      <Harness
        initial={{ step: "build", paths: ["a"], readyBefore: null, latestBefore: null }}
        ext={{ activeBatches: [] }}
        lib={store(["a"])}
        onFinish={vi.fn()}
        onQueued={vi.fn()}
      />,
    );
    expect(screen.getByText(/Собираем ролики/)).toBeInTheDocument();
    cleanup();
    function Failed() {
      const [state, setState] = useState<FunnelState>({
        step: "build",
        paths: ["a"],
        readyBefore: null,
        latestBefore: null,
      });
      return (
        <LangProvider initialLang="ru" initialSource="saved">
          <NewUserFunnel
            state={state}
            onState={setState}
            store={store(["a"])}
            brief={EMPTY_BRIEF}
            onBriefChange={() => undefined}
            onBriefSave={() => undefined}
            activeBatches={[]}
            readyBatch={null}
            latest={batch("b9", "failed")}
            outputs={[]}
            onQueued={() => undefined}
            onFinish={() => undefined}
          />
        </LangProvider>
      );
    }
    render(<Failed />);
    expect(screen.getByRole("alert")).toHaveTextContent("Не получилось собрать ролики");
    fireEvent.click(screen.getByRole("button", { name: /Попробовать ещё раз/ }));
    expect(screen.getByText("Шаг 1 из 6")).toBeInTheDocument();
  });
});

describe("BuildBenefits", () => {
  const items = ["Первый тезис.", "Второй тезис.", "Третий тезис."];

  it("shows one thesis at a time and rotates them in a loop", () => {
    vi.useFakeTimers();
    try {
      render(
        <LangProvider initialLang="ru" initialSource="saved">
          <BuildBenefits items={items} />
        </LangProvider>,
      );
      const shown = () => document.querySelector("[data-benefit]")!;
      expect(shown()).toHaveTextContent("Первый тезис.");
      act(() => vi.advanceTimersByTime(4300));
      expect(shown()).toHaveTextContent("Второй тезис.");
      act(() => vi.advanceTimersByTime(8600));
      expect(shown()).toHaveTextContent("Первый тезис.");
      // Скринридеру - весь список сразу.
      expect(screen.getAllByRole("listitem")).toHaveLength(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("is a plain list with prefers-reduced-motion", () => {
    const orig = window.matchMedia;
    window.matchMedia = ((q: string) => ({
      matches: q.includes("reduce"),
      media: q,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
    try {
      render(
        <LangProvider initialLang="ru" initialSource="saved">
          <BuildBenefits items={items} />
        </LangProvider>,
      );
      expect(document.querySelector("[data-benefit]")).toBeNull();
      expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(items);
    } finally {
      window.matchMedia = orig;
    }
  });

  it("has six theses in ru and en, with «ты» and no long dash", () => {
    expect(ruDict.funnel.benefits).toHaveLength(6);
    expect(enDict.funnel.benefits).toHaveLength(6);
    for (const s of ruDict.funnel.benefits) expect(s).not.toContain("—");
    expect(ruDict.funnel.benefits.join(" ")).not.toMatch(/\b(вы|ваш)/i);
  });
});
