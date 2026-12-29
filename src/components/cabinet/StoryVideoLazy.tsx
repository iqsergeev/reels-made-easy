import { lazy, Suspense } from "react";

const Flow = lazy(() => import("./StoryVideoFlow"));

export type StoryChatState = {
  kind: "story";
  request: string;
  projectId?: string;
  media?: { chatPath: string; name: string }[];
  ownIds?: string[];
};

export function StoryVideoLazy(props: {
  request: string;
  projectId?: string | undefined;
  media?: StoryChatState["media"];
  ownIds?: string[] | undefined;
  onOwn?: ((ids: string[]) => void) | undefined;
  onProject?: ((id: string) => void) | undefined;
  onMissing?: ((m: boolean) => void) | undefined;
  plain?: boolean;
}) {
  const { plain, ...rest } = props;
  return (
    <div className={plain ? "min-w-0" : "min-w-0 pl-10"}>
      <Suspense
        fallback={<p className="text-xs text-muted-foreground">Открываю сюжетный ролик...</p>}
      >
        <Flow {...rest} />
      </Suspense>
    </div>
  );
}
