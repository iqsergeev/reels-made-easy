import { BrandEmail, EmailBody } from "./brand";

interface RecoveryEmailProps {
  siteName: string;
  confirmationUrl: string;
}

export const RecoveryEmail = ({ confirmationUrl }: RecoveryEmailProps) => (
  <BrandEmail
    preview="Сброс пароля - xReels"
    title="Сброс пароля"
    buttonLabel="Сбросить пароль"
    href={confirmationUrl}
    ignore="Если ты этого не просил, просто пропусти это письмо. Пароль останется прежним."
  >
    <EmailBody>
      Мы получили запрос на сброс пароля в xReels. Нажми кнопку ниже и придумай новый пароль. Ссылка
      одноразовая и скоро перестанет работать.
    </EmailBody>
  </BrandEmail>
);

export default RecoveryEmail;
