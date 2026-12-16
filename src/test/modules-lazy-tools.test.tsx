import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LangProvider } from "@/lib/i18n";
import { ModulesSection } from "@/components/cabinet/ModulesList";

const imports = vi.hoisted(() => ({ avatar: vi.fn(), voices: vi.fn() }));

vi.mock("@/lib/modules.functions", () => ({
  getModuleKeys: vi.fn(async () => ({
    keys: {
      heygen: { connected: true, mask: "••••fake" },
      elevenlabs: { connected: true, mask: "••••fake" },
    },
    canGenerate: true,
  })),
  saveModuleKeyFn: vi.fn(),
  removeModuleKeyFn: vi.fn(),
}));
vi.mock("@/components/cabinet/modules/AvatarStudio", () => {
  imports.avatar();
  return { AvatarStudio: () => <div data-testid="fixture-avatar-tool" /> };
});
vi.mock("@/components/cabinet/modules/ElevenVoices", () => {
  imports.voices();
  return { ElevenVoices: () => <div data-testid="fixture-voice-tool" /> };
});

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

describe("module list cost", () => {
  it("renders the three cards, then loads only the selected connected work screen", async () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <ModulesSection />
      </LangProvider>,
    );
    expect(screen.getAllByTestId(/^module-card-/)).toHaveLength(3);
    await waitFor(() => expect(screen.getByTestId("module-status-heygen")).toHaveTextContent("Подключено"));
    expect(imports.avatar).not.toHaveBeenCalled();
    expect(imports.voices).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("module-connect-heygen"));
    expect(await screen.findByTestId("fixture-avatar-tool")).toBeInTheDocument();
    expect(imports.avatar).toHaveBeenCalledOnce();
    expect(imports.voices).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("module-back"));
    fireEvent.click(screen.getByTestId("module-connect-elevenlabs"));
    expect(await screen.findByTestId("fixture-voice-tool")).toBeInTheDocument();
    expect(imports.avatar).toHaveBeenCalledOnce();
    expect(imports.voices).toHaveBeenCalledOnce();
  });
});
