import { UserRound } from "lucide-react";
import { useLang } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { openAvatarCreation } from "@/lib/avatar-creation-events";

const COPY = {
  ru: {
    cta: "Создать свой аватар",
    lead: "Загрузи свои фото и запиши голос. xReels сделает фото-паспорт и короткое видео с твоим голосом и сохранит их в «Мои аватары».",
  },
  en: {
    cta: "Create your avatar",
    lead: "Upload your photos and record your voice. xReels will make a photo passport and a short video with your voice and save them to My avatars.",
  },
};

export function AvatarCreationButton({
  className,
  onBeforeOpen,
}: {
  className?: string;
  onBeforeOpen?: (() => void) | undefined;
}) {
  const { lang } = useLang();
  const c = COPY[lang === "en" ? "en" : "ru"];
  return (
    <button
      type="button"
      className={cn(
        "inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground px-4 text-[13.5px] font-semibold text-background transition-opacity hover:opacity-90",
        className,
      )}
      data-testid="avatar-create-own"
      onClick={() => {
        onBeforeOpen?.();
        openAvatarCreation();
      }}
    >
      <UserRound className="size-4" aria-hidden="true" />
      {c.cta}
    </button>
  );
}

/** Блок в профиле. */
export function AvatarCreationProfileCard({
  onBeforeOpen,
}: {
  onBeforeOpen?: (() => void) | undefined;
}) {
  const { lang } = useLang();
  const c = COPY[lang === "en" ? "en" : "ru"];
  return (
    <section className="mt-8 max-w-[720px] scroll-mt-4" data-testid="profile-avatar-creation">
      <h2 className="text-[17px]">{c.cta}</h2>
      <div className="mt-4 rounded-2xl border border-border bg-card p-4">
        <p className="text-sm text-muted-foreground">{c.lead}</p>
        <AvatarCreationButton className="mt-3" onBeforeOpen={onBeforeOpen} />
      </div>
    </section>
  );
}
