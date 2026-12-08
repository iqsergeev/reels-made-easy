import { BrandEmail, EmailBody } from "./brand";

interface InviteEmailProps {
  siteName: string;
  siteUrl: string;
  confirmationUrl: string;
}

export const InviteEmail = ({ confirmationUrl }: InviteEmailProps) => (
  <BrandEmail
    preview="Приглашение в кабинет - xReels"
    title="Тебя пригласили в xReels"
    buttonLabel="Принять приглашение"
    href={confirmationUrl}
    ignore="Если ты не ждал приглашения, просто пропусти это письмо."
  >
    <EmailBody>
      По этой ссылке можно создать аккаунт и открыть кабинет. Ссылка одноразовая и скоро перестанет
      работать.
    </EmailBody>
  </BrandEmail>
);

export default InviteEmail;
