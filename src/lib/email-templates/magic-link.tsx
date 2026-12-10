import { BrandEmail, EmailBody, EmailCode } from "./brand";

interface MagicLinkEmailProps {
  siteName: string;
  confirmationUrl: string;
  /** Код для входа: его вводят на странице входа. Ссылка в письме остаётся. */
  token?: string | null;
}

export const MagicLinkEmail = ({ confirmationUrl, token }: MagicLinkEmailProps) => (
  <BrandEmail
    preview={token ? "Твой код для входа - xReels" : "Твоя ссылка для входа - xReels"}
    title={token ? "Твой код для входа" : "Твоя ссылка для входа"}
    buttonLabel="Войти в кабинет"
    href={confirmationUrl}
    ignore="Если ты этого не просил, просто пропусти это письмо."
  >
    <EmailBody>
      {token
        ? "Введи этот код на странице входа в xReels. Или нажми кнопку ниже - войдёшь без кода. Код и ссылка одноразовые и скоро перестанут работать."
        : "Нажми кнопку ниже, чтобы войти в кабинет xReels. Ссылка одноразовая и скоро перестанет работать."}
    </EmailBody>
    <EmailCode code={token} />
  </BrandEmail>
);

export default MagicLinkEmail;
