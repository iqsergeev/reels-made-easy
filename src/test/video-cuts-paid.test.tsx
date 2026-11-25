import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { VideoCutsStudio } from "@/components/cabinet/VideoCutsStudio";
import { LangProvider } from "@/lib/i18n";
import { canUseVideoCuts } from "@/lib/video-cuts.functions";

afterEach(() => cleanup());

function fakeDb(profile: unknown, admin: boolean | null) {
  const row = (table: string) =>
    table === "profiles" ? profile : admin === null ? null : { is_admin: admin };
  return {
    from: (table: string) => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: row(table), error: null }) }),
      }),
    }),
  } as unknown as SupabaseClient<Database>;
}

const future = new Date(Date.now() + 86_400_000).toISOString();
const past = new Date(Date.now() - 86_400_000).toISOString();

describe("video cuts: paid only", () => {
  it("allows only an active subscription or an admin", async () => {
    expect(
      await canUseVideoCuts(
        fakeDb({ subscription_status: "active", subscription_expires_at: future }, null),
        "u",
      ),
    ).toBe(true);
    expect(
      await canUseVideoCuts(
        fakeDb({ subscription_status: "active", subscription_expires_at: past }, false),
        "u",
      ),
    ).toBe(false);
    expect(
      await canUseVideoCuts(
        fakeDb({ subscription_status: "none", subscription_expires_at: null }, false),
        "u",
      ),
    ).toBe(false);
    expect(await canUseVideoCuts(fakeDb(null, null), "u")).toBe(false);
    expect(await canUseVideoCuts(fakeDb(null, true), "u")).toBe(true);
  });

  it("shows a locked tab with the plan button and a disabled field", () => {
    const onOpenPlan = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <VideoCutsStudio locked onOpenPlan={onOpenPlan} />
      </LangProvider>,
    );
    expect(screen.getByText("Нарезка видео - в подписке")).toBeInTheDocument();
    const input = document.getElementById("video-cut-url-locked") as HTMLInputElement;
    expect(input.closest("fieldset")).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /Оформить подписку/ }));
    expect(onOpenPlan).toHaveBeenCalledOnce();
  });
});
