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
      preview="Подтверди новую почту - Хитрые Reels"
      title="Подтверди новую почту"
      buttonLabel="Подтвердить новую почту"
      href={confirmationUrl}
      ignore="Если ты этого не просил, просто пропусти это письмо. Почта останется прежней."
    >
      <EmailBody>
        Ты попросил сменить почту в «Хитрых Reels» на {newEmail || "новый адрес"}. Нажми кнопку
        ниже, чтобы подтвердить новый адрес. Ссылка одноразовая и скоро перестанет работать.
      </EmailBody>
    </BrandEmail>
  );
}
