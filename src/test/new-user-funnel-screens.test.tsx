import { afterEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/instagram.functions", () => ({
  startInstagramConnect: vi.fn(),
  finishInstagramConnect: vi.fn(),
}));
vi.mock("@/components/cabinet/ProfileScanCard", async () => {
  const React = await import("react");
  return { ProfileScanCard: React.forwardRef(() => null) };
});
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

import { NewUserFunnel } from "@/components/cabinet/NewUserFunnel";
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
    markUsed: vi.fn(),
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
        igReturn={null}
        onIgReturnHandled={() => undefined}
        instagramName={null}
        onInstagram={() => undefined}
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
  it("step 1 shows only «Загрузить видео» and examples, «Дальше» after one upload", () => {
    const empty = render(
      <Harness
        initial={FUNNEL_START}
        ext={{}}
        lib={store([])}
        onFinish={vi.fn()}
        onQueued={vi.fn()}
      />,
    );
    expect(screen.getByText("Шаг 1 из 7")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Загрузи подложки");
    expect(screen.getByRole("button", { name: /Загрузить видео/ })).toBeInTheDocument();
    expect(screen.getByText("Примеры подложек")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Дальше/ })).toBeNull();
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

  it("walks all seven steps in order", () => {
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

    expect(screen.getByText("Шаг 2 из 7")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Выбери свою нишу");
    const next = screen.getByRole("button", { name: /Дальше/ });
    expect(next).toBeDisabled();
    fireEvent.click(screen.getAllByRole("button", { pressed: false })[0]!);
    fireEvent.click(screen.getByRole("button", { name: /Дальше/ }));

    expect(screen.getByText("Шаг 3 из 7")).toBeInTheDocument();
    expect(screen.getByText(/скриншот своего профиля/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Подключить Instagram/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Загрузить скриншот/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Позже/ }));

    expect(screen.getByText("Шаг 4 из 7")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Сгенерируем хуки-заголовки",
    );
    fireEvent.click(screen.getByRole("button", { name: /Сгенерировать хуки/ }));

    expect(screen.getByText("Шаг 5 из 7")).toBeInTheDocument();
    expect(screen.getByText("clips:2")).toBeInTheDocument();
    // В воронке кодовых слов нет.
    expect(document.querySelector("[data-code-words]")).toHaveAttribute("data-code-words", "false");
    fireEvent.click(screen.getByRole("button", { name: "Собрать видео" }));
    expect(onQueued).toHaveBeenCalled();

    expect(screen.getByText("Шаг 6 из 7")).toBeInTheDocument();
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
    expect(screen.getByText("Шаг 7 из 7")).toBeInTheDocument();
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
            igReturn={null}
            onIgReturnHandled={() => undefined}
            instagramName={null}
            onInstagram={() => undefined}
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
    expect(screen.getByText("Шаг 1 из 7")).toBeInTheDocument();
  });
});
