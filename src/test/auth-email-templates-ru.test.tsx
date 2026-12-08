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
      await render(<SignupEmail siteName="xReels" siteUrl="https://xreels.one" recipient="a@example.test" confirmationUrl={url} />),
      await render(<RecoveryEmail siteName="xReels" confirmationUrl={url} />),
      await render(<MagicLinkEmail siteName="xReels" confirmationUrl={url} />),
      await render(<InviteEmail siteName="xReels" siteUrl="https://xreels.one" confirmationUrl={url} />),
      await render(<EmailChangeEmail siteName="xReels" oldEmail="a@example.test" email="b@example.test" newEmail="b@example.test" confirmationUrl={url} />),
      await render(<ReauthenticationEmail token="123456" />),
    ];
    for (const html of pages) {
      expect(html).toMatch(cyr);
      expect(html).not.toMatch(/[—–]/);
      expect(html).toContain("xReels");
      expect(html).not.toMatch(/Reels Made Easy/);
      expect(html).not.toMatch(/Click the button|Safely ignore/i);
    }
    expect(pages[1]).toContain("Сбросить пароль");
  });

  it("webhook subjects are Russian and sender name is xReels", () => {
    const src = readFileSync("src/routes/lovable/email/auth/webhook.ts", "utf8");
    expect(src).toContain("'Сброс пароля - xReels'");
    expect(src).not.toMatch(/subject: ['"](Confirm|Reset|Your|You)/);
    expect(src).toContain('SITE_NAME = "xReels"');
  });
});
