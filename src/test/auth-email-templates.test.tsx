import { render } from "@react-email/render";
import { describe, expect, it } from "vitest";
import { ChangeEmailEmail } from "@/lib/email-templates/change-email";
import { ConfirmSignupEmail } from "@/lib/email-templates/confirm-signup";
import { InviteEmail } from "@/lib/email-templates/invite";
import { MagicLinkEmail } from "@/lib/email-templates/magic-link";
import { ReauthenticationEmail } from "@/lib/email-templates/reauthentication";
import { ResetPasswordEmail } from "@/lib/email-templates/reset-password";
import { AUTH_EMAIL_SUBJECTS } from "@/lib/email-templates/subjects";
import { emailColors } from "@/lib/email-templates/brand";

const sampleUrl = "https://example.test/auth-callback";

describe("auth email templates", () => {
  it("uses Russian subjects with a short dash", () => {
    expect(AUTH_EMAIL_SUBJECTS.signup).toBe("Подтверди почту - xReels");
    expect(AUTH_EMAIL_SUBJECTS.magiclink).toBe("Подтверди почту - xReels");
    expect(AUTH_EMAIL_SUBJECTS.recovery).toBe("Сброс пароля - xReels");
    expect(AUTH_EMAIL_SUBJECTS.email_change).toBe("Подтверди новую почту - xReels");
    expect(AUTH_EMAIL_SUBJECTS.invite).toBe("Приглашение в кабинет - xReels");
    expect(AUTH_EMAIL_SUBJECTS.reauthentication).toBe("Код подтверждения - xReels");
    for (const subject of Object.values(AUTH_EMAIL_SUBJECTS)) {
      expect(subject).not.toMatch(/[—–]/);
    }
  });

  it("renders signup, magic link, recovery and invite with the brand button and sample link", async () => {
    const pages = [
      [
        "signup",
        await render(<ConfirmSignupEmail confirmationUrl={sampleUrl} />),
        "Подтвердить почту",
        "закончить регистрацию",
      ],
      [
        "magic",
        await render(<MagicLinkEmail confirmationUrl={sampleUrl} />),
        "Подтвердить почту",
        "подтверждение почты",
      ],
      [
        "recovery",
        await render(<ResetPasswordEmail confirmationUrl={sampleUrl} />),
        "Сбросить пароль",
        "сброс пароля",
      ],
      [
        "invite",
        await render(<InviteEmail confirmationUrl={sampleUrl} />),
        "Принять приглашение",
        "пригласили",
      ],
    ] as const;
    for (const [, html, button, snippet] of pages) {
      expect(html).toContain(button);
      expect(html.toLowerCase()).toContain(snippet.toLowerCase());
      expect(html).toContain(sampleUrl);
      expect(html).toContain(emailColors.button);
      expect(html).toContain("background-color:#ffffff");
      expect(html).toContain("xReels");
      expect(html).toContain("https://xreels.one");
      expect(html).not.toMatch(/Хитр|trygrowig|Lovable|Supabase/i);
      expect(html).toContain("@trygrowing_support");
      expect(html).not.toMatch(/[—–]/);
    }
  });

  it("shows the new address on email change", async () => {
    const html = await render(
      <ChangeEmailEmail confirmationUrl={sampleUrl} newEmail="new.user@example.test" />,
    );
    expect(html).toContain("new.user@example.test");
    expect(html).toContain("Подтвердить новую почту");
    expect(html).toContain(sampleUrl);
  });

  it("shows the reauthentication code without a button", async () => {
    const html = await render(<ReauthenticationEmail token="123456" />);
    expect(html).toContain("123456");
    expect(html).toContain("Код подтверждения");
    expect(html).not.toContain("Подтвердить почту");
    expect(html).not.toContain("Сбросить пароль");
  });
});
