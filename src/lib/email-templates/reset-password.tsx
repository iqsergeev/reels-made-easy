import { BrandEmail, EmailBody } from "./brand";

/** Reset password / recovery. */
export function ResetPasswordEmail({ confirmationUrl }: { confirmationUrl: string }) {
  return (
    <BrandEmail
      preview="Сброс пароля - Хитрые Reels"
      title="Сброс пароля"
      buttonLabel="Сбросить пароль"
      href={confirmationUrl}
      ignore="Если ты этого не просил, просто пропусти это письмо. Пароль останется прежним."
    >
      <EmailBody>
        Ты попросил сбросить пароль в «Хитрых Reels». Нажми кнопку ниже и придумай новый пароль.
        Ссылка одноразовая и скоро перестанет работать.
      </EmailBody>
    </BrandEmail>
  );
}
