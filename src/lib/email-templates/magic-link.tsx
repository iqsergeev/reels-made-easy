import { BrandEmail, EmailBody } from "./brand";

/**
 * Magic Link: в этом проекте уходит, когда человек в «Аккаунте» нажимает «Подтвердить»
 * (сервер шлёт письмо через signInWithOtp). Текст про подтверждение почты, не про вход.
 */
export function MagicLinkEmail({ confirmationUrl }: { confirmationUrl: string }) {
  return (
    <BrandEmail
      preview="Подтверди почту - Хитрые Reels"
      title="Подтверди почту"
      buttonLabel="Подтвердить почту"
      href={confirmationUrl}
      ignore="Если ты этого не просил, просто пропусти это письмо."
    >
      <EmailBody>
        Ты попросил подтвердить почту в «Хитрых Reels». Нажми кнопку ниже: откроется кабинет, и
        адрес будет подтверждён. Ссылка одноразовая и скоро перестанет работать.
      </EmailBody>
    </BrandEmail>
  );
}
