import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { useT } from "@/lib/cabinet-i18n";
import { deleteOkiMemoryFact, getOkiMemory } from "@/lib/oki-memory.functions";
import { OKI_MEMORY_KIND_LABEL_RU, type OkiMemoryFact } from "@/lib/oki-memory";

/** «Что OKI помнит обо мне» в «Мой аккаунт»: факты из переписки с удалением и то, что OKI видит в профиле. */
export function OkiMemoryBlock() {
  const t = useT();
  const [facts, setFacts] = useState<OkiMemoryFact[] | null>(null);
  const [derived, setDerived] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void getOkiMemory()
      .then((res) => {
        if (!alive) return;
        setFacts(res.facts);
        setDerived(res.derived);
      })
      .catch(() => {
        if (alive) setFacts([]);
      });
    return () => {
      alive = false;
    };
  }, []);

  async function onDelete(id: string) {
    setBusy(id);
    setError(null);
    const res = await deleteOkiMemoryFact({ data: { id } }).catch(() => ({ ok: false as const, error: "" }));
    setBusy(null);
    if (res.ok) setFacts((prev) => (prev ?? []).filter((f) => f.id !== id));
    else setError(t.settings.okiMemoryDeleteError);
  }

  return (
    <div className="mt-4 max-w-[720px] min-w-0 rounded-lg border border-border bg-card p-4 sm:p-5" data-testid="oki-memory">
      <h3 className="text-[15px] font-semibold">{t.settings.okiMemoryTitle}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{t.settings.okiMemoryNote}</p>
      {facts === null ? (
        <p className="mt-3 text-sm text-muted-foreground">{t.settings.okiMemoryLoading}</p>
      ) : facts.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground" data-testid="oki-memory-empty">
          {t.settings.okiMemoryEmpty}
        </p>
      ) : (
        <ul className="mt-3 space-y-2" data-testid="oki-memory-facts">
          {facts.map((f) => (
            <li key={f.id} className="flex min-w-0 items-start gap-2 rounded-lg bg-muted/60 px-3 py-2 text-[14px]" data-testid="oki-memory-fact">
              <span className="min-w-0 flex-1 break-words leading-snug">
                <span className="text-muted-foreground">{OKI_MEMORY_KIND_LABEL_RU[f.kind]}: </span>
                {f.text}
              </span>
              <button
                type="button"
                aria-label={t.settings.okiMemoryDelete}
                title={t.settings.okiMemoryDelete}
                disabled={busy === f.id}
                onClick={() => void onDelete(f.id)}
                data-testid="oki-memory-delete"
                className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-background hover:text-foreground disabled:opacity-50"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {derived.length > 0 && (
        <div className="mt-4" data-testid="oki-memory-derived">
          <p className="text-sm text-muted-foreground">{t.settings.okiMemoryDerived}</p>
          <ul className="mt-2 list-none space-y-1 text-[13px] text-muted-foreground">
            {derived.slice(0, 12).map((d, i) => (
              <li key={i} className="break-words">
                - {d}
              </li>
            ))}
          </ul>
        </div>
      )}
      {error && <p className="mt-2 text-sm text-foreground">{error}</p>}
    </div>
  );
}
