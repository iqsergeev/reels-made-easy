import { Lead } from "./ChoiceChip";
import { AccountSettings } from "./AccountSettings";

/** «Настройки» — только аккаунт: почта, пароль, документы. Ниша живёт во вкладке «Reels». */
export function CabinetSettings({ passwordReset = false }: { passwordReset?: boolean }) {
  return (
    <>
      <h1 className="text-[32px] leading-tight">Настройки</h1>
      <Lead>Почта для входа, пароль и документы. Нишу можно перенастроить во вкладке «Reels».</Lead>

      <AccountSettings passwordReset={passwordReset} />
    </>
  );
}
