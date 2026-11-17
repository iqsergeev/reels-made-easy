import { useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { Button, cabinetCtaClass } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useT } from "@/lib/cabinet-i18n";
import {
  PUBLISH_NETWORKS,
  defaultPublishTargets,
  type ConnectedNetworks,
  type PublishNetwork,
} from "@/lib/publish-targets";

const networkTitle = (t: ReturnType<typeof useT>, network: PublishNetwork) =>
  network === "instagram" ? t.calendar.networkInstagram : t.calendar.networkTiktok;

/**
 * Выбор сетей для публикации: подключённые отмечены, остальные нельзя выбрать
 * и ведут в «Профиль».
 */
export function PublishTargetsDialog({
  open,
  onOpenChange,
  connected,
  mode,
  busy = false,
  error = null,
  onConfirm,
  onOpenProfile,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  connected: ConnectedNetworks;
  mode: "now" | "schedule";
  busy?: boolean;
  error?: string | null;
  onConfirm: (platforms: PublishNetwork[]) => void;
  onOpenProfile?: () => void;
}) {
  const t = useT();
  const [selected, setSelected] = useState<PublishNetwork[]>(() => defaultPublishTargets(connected));

  useEffect(() => {
    if (open) setSelected(defaultPublishTargets(connected));
  }, [open, connected]);

  const toggle = (network: PublishNetwork, on: boolean) => {
    if (!connected[network]) return;
    setSelected((cur) => (on ? [...new Set([...cur, network])] : cur.filter((item) => item !== network)));
  };

  const canSubmit = selected.length > 0 && !busy;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[min(92vw,420px)] max-w-none gap-4 p-5" aria-describedby={undefined}>
        <DialogTitle className="text-[17px] font-semibold leading-tight">{t.calendar.publishWhere}</DialogTitle>
        <div className="flex flex-col gap-3">
          {PUBLISH_NETWORKS.map((network) => {
            const account = connected[network];
            const enabled = Boolean(account);
            const checked = enabled && selected.includes(network);
            const id = `publish-${network}`;
            return (
              <label
                key={network}
                htmlFor={id}
                className="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-card p-3 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-70"
              >
                <Checkbox
                  id={id}
                  checked={checked}
                  disabled={!enabled || busy}
                  onCheckedChange={(value) => toggle(network, value === true)}
                  className="mt-0.5"
                />
                <span className="min-w-0 flex-1 text-sm">
                  <span className="block text-[15px] font-semibold">{networkTitle(t, network)}</span>
                  {enabled ? (
                    <span className="mt-0.5 block break-all text-muted-foreground">@{account!.username}</span>
                  ) : (
                    <span className="mt-0.5 block text-muted-foreground">{t.calendar.publishNeedNetwork}</span>
                  )}
                </span>
              </label>
            );
          })}
        </div>
        {!connected.instagram && !connected.tiktok && onOpenProfile && (
          <Button type="button" variant="outline" className="w-full" onClick={onOpenProfile}>
            {t.profile.toInstagram}
          </Button>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <Button
          type="button"
          variant="hero"
          size="lg"
          className={`w-full ${cabinetCtaClass}`}
          disabled={!canSubmit}
          onClick={() => onConfirm(selected)}
        >
          {busy && <LoaderCircle className="animate-spin" aria-hidden="true" />}
          {mode === "schedule" ? t.calendar.publishScheduled : t.calendar.publishNow}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
