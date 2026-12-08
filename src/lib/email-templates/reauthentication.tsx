import { Text } from "@react-email/components";
import { BrandEmail, EmailBody, emailColors } from "./brand";

interface ReauthenticationEmailProps {
  token: string;
}

export const ReauthenticationEmail = ({ token }: ReauthenticationEmailProps) => (
  <BrandEmail
    preview="Код подтверждения - xReels"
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
      Чтобы подтвердить, что это ты, введи этот код в xReels. Код скоро перестанет работать.
    </EmailBody>
  </BrandEmail>
);

export default ReauthenticationEmail;
