import { BrandEmail, EmailBody, EmailCode } from "./brand";

interface SignupEmailProps {
  siteName: string;
  siteUrl: string;
  recipient: string;
  confirmationUrl: string;
  /** Код для входа: его вводят на странице входа. Ссылка в письме остаётся. */
  token?: string | null;
}

export const SignupEmail = ({ confirmationUrl, token }: SignupEmailProps) => (
  <BrandEmail
    preview={token ? "Твой код для входа - xReels" : "Подтверди почту - xReels"}
    title={token ? "Твой код для входа" : "Подтверди почту"}
    buttonLabel={token ? "Войти в кабинет" : "Подтвердить почту"}
    href={confirmationUrl}
    ignore="Если ты не регистрировался в xReels, просто пропусти это письмо."
  >
    <EmailBody>
      {token
        ? "Чтобы закончить регистрацию в xReels, введи этот код на странице входа. Или нажми кнопку ниже - войдёшь без кода. Код и ссылка одноразовые и скоро перестанут работать."
        : "Чтобы закончить регистрацию в xReels, нажми кнопку ниже. Ссылка одноразовая и скоро перестанет работать."}
    </EmailBody>
    <EmailCode code={token} />
  </BrandEmail>
);

export default SignupEmail;
