/**
 * Обработчик писем авторизации Lovable Cloud.
 * Ключ и адрес отправки берём из окружения, которое подставит Lovable после
 * подключения домена. Секреты в репозиторий не пишем.
 */
import { createAuthEmailHandler } from "@lovable.dev/email-js";
import { ChangeEmailEmail } from "./change-email";
import { ConfirmSignupEmail } from "./confirm-signup";
import { InviteEmail } from "./invite";
import { MagicLinkEmail } from "./magic-link";
import { ReauthenticationEmail } from "./reauthentication";
import { ResetPasswordEmail } from "./reset-password";
import { AUTH_EMAIL_SUBJECTS } from "./subjects";

/** Домен отправителя, подтверждённый в Lovable (NS notify -> ns3/ns4.lovable.cloud). */
export const SENDER_DOMAIN = "notify.xreels.one";
const DEFAULT_FROM = `noreply@${SENDER_DOMAIN}`;

function missingKeyResponse(): Response {
  return new Response(JSON.stringify({ error: "auth emails not configured" }), {
    status: 503,
    headers: { "content-type": "application/json" },
  });
}

/** Собирает обработчик только если в окружении уже есть ключ Lovable. */
export function createConfiguredAuthEmailHandler() {
  const apiKey = process.env["LOVABLE_API_KEY"];
  if (!apiKey) return null;
  const fromAddress = process.env["LOVABLE_EMAIL_FROM"]?.trim() || DEFAULT_FROM;
  return createAuthEmailHandler({
    provider: "lovable_cloud",
    apiKey,
    from: { name: "xReels", address: fromAddress },
    senderDomain: SENDER_DOMAIN,
    sendUrl: process.env["LOVABLE_SEND_URL"],
    emails: {
      signup: {
        subject: AUTH_EMAIL_SUBJECTS.signup,
        render: (data) => <ConfirmSignupEmail confirmationUrl={data.url} />,
      },
      invite: {
        subject: AUTH_EMAIL_SUBJECTS.invite,
        render: (data) => <InviteEmail confirmationUrl={data.url} />,
      },
      magiclink: {
        subject: AUTH_EMAIL_SUBJECTS.magiclink,
        render: (data) => <MagicLinkEmail confirmationUrl={data.url} />,
      },
      recovery: {
        subject: AUTH_EMAIL_SUBJECTS.recovery,
        render: (data) => <ResetPasswordEmail confirmationUrl={data.url} />,
      },
      email_change: {
        subject: AUTH_EMAIL_SUBJECTS.email_change,
        render: (data) => (
          <ChangeEmailEmail confirmationUrl={data.url} newEmail={data.new_email ?? ""} />
        ),
      },
      reauthentication: {
        subject: AUTH_EMAIL_SUBJECTS.reauthentication,
        render: (data) => <ReauthenticationEmail token={data.token ?? ""} />,
      },
    },
  });
}

export async function handleAuthEmail(request: Request): Promise<Response> {
  const handler = createConfiguredAuthEmailHandler();
  if (!handler) return missingKeyResponse();
  return handler(request);
}
