import { BrandEmail, EmailBody } from "./brand";

/** Confirm signup: ссылка в confirmationUrl (у Lovable это data.url). */
export function ConfirmSignupEmail({ confirmationUrl }: { confirmationUrl: string }) {
  return (
    <BrandEmail
      preview="Подтверди почту - Хитрые Reels"
      title="Подтверди почту"
      buttonLabel="Подтвердить почту"
      href={confirmationUrl}
      ignore="Если ты не регистрировался в «Хитрых Reels», просто пропусти это письмо."
    >
      <EmailBody>
        Чтобы закончить регистрацию в «Хитрых Reels», нажми кнопку ниже. Ссылка одноразовая и скоро
        перестанет работать.
      </EmailBody>
    </BrandEmail>
  );
}
