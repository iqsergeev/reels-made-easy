import { BrandEmail, EmailBody } from "./brand";

export function InviteEmail({ confirmationUrl }: { confirmationUrl: string }) {
  return (
    <BrandEmail
      preview="Приглашение в кабинет - Хитрые Reels"
      title="Тебя пригласили в «Хитрые Reels»"
      buttonLabel="Принять приглашение"
      href={confirmationUrl}
      ignore="Если ты не ждал приглашения, просто пропусти это письмо."
    >
      <EmailBody>
        По этой ссылке можно создать аккаунт и открыть кабинет. Ссылка одноразовая и скоро
        перестанет работать.
      </EmailBody>
    </BrandEmail>
  );
}
