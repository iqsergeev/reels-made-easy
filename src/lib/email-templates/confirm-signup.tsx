import { BrandEmail, EmailBody } from "./brand";

/** Confirm signup: ссылка в confirmationUrl (у Lovable это data.url). */
export function ConfirmSignupEmail({ confirmationUrl }: { confirmationUrl: string }) {
  return (
    <BrandEmail
      preview="Подтверди почту - xReels"
      title="Подтверди почту"
      buttonLabel="Подтвердить почту"
      href={confirmationUrl}
      ignore="Если ты не регистрировался в xReels, просто пропусти это письмо."
    >
      <EmailBody>
        Чтобы закончить регистрацию в xReels, нажми кнопку ниже. Ссылка одноразовая и скоро
        перестанет работать.
      </EmailBody>
    </BrandEmail>
  );
}
