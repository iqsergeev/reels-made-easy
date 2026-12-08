import { BrandEmail, EmailBody } from "./brand";

interface EmailChangeEmailProps {
  siteName: string;
  oldEmail: string;
  email: string;
  newEmail: string;
  confirmationUrl: string;
}

export const EmailChangeEmail = ({ newEmail, confirmationUrl }: EmailChangeEmailProps) => (
  <BrandEmail
    preview="Подтверди новую почту - xReels"
    title="Подтверди новую почту"
    buttonLabel="Подтвердить новую почту"
    href={confirmationUrl}
    ignore="Если ты этого не просил, просто пропусти это письмо. Почта останется прежней."
  >
    <EmailBody>
      Мы получили запрос на смену почты в xReels на {newEmail || "новый адрес"}. Нажми кнопку ниже,
      чтобы подтвердить новый адрес. Ссылка одноразовая и скоро перестанет работать.
    </EmailBody>
  </BrandEmail>
);

export default EmailChangeEmail;
