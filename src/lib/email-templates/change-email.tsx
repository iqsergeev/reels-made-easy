import { BrandEmail, EmailBody } from "./brand";

/** Смена почты: newEmail - аналог {{ .NewEmail }}. */
export function ChangeEmailEmail({
  confirmationUrl,
  newEmail,
}: {
  confirmationUrl: string;
  newEmail: string;
}) {
  return (
    <BrandEmail
      preview="Подтверди новую почту - xReels"
      title="Подтверди новую почту"
      buttonLabel="Подтвердить новую почту"
      href={confirmationUrl}
      ignore="Если ты этого не просил, просто пропусти это письмо. Почта останется прежней."
    >
      <EmailBody>
        Мы получили запрос на смену почты в xReels на {newEmail || "новый адрес"}. Нажми кнопку
        ниже, чтобы подтвердить новый адрес. Ссылка одноразовая и скоро перестанет работать.
      </EmailBody>
    </BrandEmail>
  );
}
