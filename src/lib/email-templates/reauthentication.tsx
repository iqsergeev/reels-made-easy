import { Text } from "@react-email/components";
import { BrandEmail, EmailBody, emailColors } from "./brand";

/** Повторное подтверждение: код (data.token), без кнопки. */
export function ReauthenticationEmail({ token }: { token: string }) {
  return (
    <BrandEmail
      preview="Код подтверждения - Хитрые Reels"
      title="Код подтверждения"
      ignore="Если ты этого не просил, просто пропусти это письмо."
      extra={
        <Text
          style={{
            margin: "0 0 8px",
            fontSize: "32px",
            lineHeight: "1.2",
            letterSpacing: "0.12em",
            fontWeight: "bold",
            color: emailColors.ink,
            textAlign: "center",
          }}
        >
          {token}
        </Text>
      }
    >
      <EmailBody>
        Чтобы подтвердить, что это ты, введи этот код в «Хитрых Reels». Код скоро перестанет
        работать.
      </EmailBody>
    </BrandEmail>
  );
}
