import { render } from "@react-email/render";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { SignupEmail } from "@/lib/email-templates/signup";
import { RecoveryEmail } from "@/lib/email-templates/recovery";
import { MagicLinkEmail } from "@/lib/email-templates/magic-link";
import { InviteEmail } from "@/lib/email-templates/invite";
import { EmailChangeEmail } from "@/lib/email-templates/email-change";
import { ReauthenticationEmail } from "@/lib/email-templates/reauthentication";

const url = "https://example.test/auth-callback";
const cyr = /[А-Яа-яЁё]/;

describe("auth emails are Russian xReels", () => {
  it("renders all six templates in Russian, short dash only", async () => {
    const pages = [
      await render(<SignupEmail siteName="xReels" siteUrl="https://xreels.fun" recipient="a@example.test" confirmationUrl={url} />),
      await render(<RecoveryEmail siteName="xReels" confirmationUrl={url} />),
      await render(<MagicLinkEmail siteName="xReels" confirmationUrl={url} />),
      await render(<InviteEmail siteName="xReels" siteUrl="https://xreels.fun" confirmationUrl={url} />),
      await render(<EmailChangeEmail siteName="xReels" oldEmail="a@example.test" email="b@example.test" newEmail="b@example.test" confirmationUrl={url} />),
      await render(<ReauthenticationEmail token="123456" />),
    ];
    for (const html of pages) {
      expect(html).toMatch(cyr);
      expect(html).toContain('href="https://t.me/xreels_one_support"');
      expect(html).toContain("@xreels_one_support");
      expect(html).not.toContain("@trygrowing_support");
      expect(html).not.toMatch(/[—–]/);
      expect(html).toContain("xReels");
      expect(html).not.toMatch(/Reels Made Easy/);
      expect(html).not.toMatch(/Click the button|Safely ignore/i);
    }
    expect(pages[1]).toContain("Сбросить пароль");
  });

  it("sign-in emails show the big code and keep the link", async () => {
    const magic = await render(<MagicLinkEmail siteName="xReels" confirmationUrl={url} token="482916" />);
    const signup = await render(
      <SignupEmail siteName="xReels" siteUrl="https://xreels.fun" recipient="a@example.test" confirmationUrl={url} token="482916" />,
    );
    for (const html of [magic, signup]) {
      expect(html).toContain("482916");
      expect(html).toContain(url);
      expect(html).toContain("Войти в кабинет");
      expect(html).not.toMatch(/[—–]/);
    }
    expect(magic).toContain("Твой код для входа");
  });

  it("shows the new public footer without rewriting a previously issued auth callback", async () => {
    for (const host of ["xreels.fun", "app.trygrowig.com", "xreels.one"]) {
      const callback = `https://${host}/auth/verify?token=synthetic`;
      const html = await render(<MagicLinkEmail siteName="xReels" confirmationUrl={callback} token="482916" />);
      expect(html).toContain(`href="${callback}"`);
      expect(html).toContain('href="https://xreels.one"');
    }
  });

  it("without a code the emails fall back to the link only", async () => {
    const magic = await render(<MagicLinkEmail siteName="xReels" confirmationUrl={url} />);
    expect(magic).toContain("Твоя ссылка для входа");
    expect(magic).toContain(url);
  });

  it("webhook passes the code to the sign-in emails", () => {
    const src = readFileSync("src/routes/lovable/email/auth/webhook.ts", "utf8");
    expect(src.match(/token: data\.token/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it("webhook subjects are Russian and sender name is xReels", () => {
    const src = readFileSync("src/routes/lovable/email/auth/webhook.ts", "utf8");
    expect(src).toContain("'Сброс пароля - xReels'");
    expect(src).not.toMatch(/subject: ['"](Confirm|Reset|Your|You)/);
    expect(src).toContain('SITE_NAME = "xReels"');
  });
});
