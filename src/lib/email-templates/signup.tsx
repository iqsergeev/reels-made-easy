import { BrandEmail, EmailBody } from "./brand";

interface SignupEmailProps {
  siteName: string;
  siteUrl: string;
  recipient: string;
  confirmationUrl: string;
}

export const SignupEmail = ({ confirmationUrl }: SignupEmailProps) => (
  <BrandEmail
    preview="Подтверди почту - xReels"
    title="Подтверди почту"
    buttonLabel="Подтвердить почту"
    href={confirmationUrl}
    ignore="Если ты не регистрировался в xReels, просто пропусти это письмо."
  >
    <EmailBody>
      Чтобы закончить регистрацию в xReels, нажми кнопку ниже. Ссылка одноразовая и скоро перестанет
      работать.
    </EmailBody>
  </BrandEmail>
);

export default SignupEmail;
