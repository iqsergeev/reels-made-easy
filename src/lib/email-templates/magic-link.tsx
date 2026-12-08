import { BrandEmail, EmailBody } from "./brand";

interface MagicLinkEmailProps {
  siteName: string;
  confirmationUrl: string;
}

export const MagicLinkEmail = ({ confirmationUrl }: MagicLinkEmailProps) => (
  <BrandEmail
    preview="Твоя ссылка для входа - xReels"
    title="Твоя ссылка для входа"
    buttonLabel="Войти в кабинет"
    href={confirmationUrl}
    ignore="Если ты этого не просил, просто пропусти это письмо."
  >
    <EmailBody>
      Нажми кнопку ниже, чтобы войти в кабинет xReels. Ссылка одноразовая и скоро перестанет
      работать.
    </EmailBody>
  </BrandEmail>
);

export default MagicLinkEmail;
