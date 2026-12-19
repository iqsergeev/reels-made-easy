#!/usr/bin/env bash
# Called only by the two pinned GitHub-hosted jobs; never by the VPS.
set -euo pipefail
[[ -n "${GITHUB_SHA:-}" && "$(git rev-parse HEAD)" == "$GITHUB_SHA" ]]
bun install --frozen-lockfile
NODE_OPTIONS=--max-old-space-size=3072 bunx tsc --noEmit
bunx vitest run --maxWorkers=2 \
  src/test/mycontent-production-tab.test.tsx \
  src/test/teleprompter.test.tsx \
  src/test/image-studio.test.tsx \
  src/test/video-studio.test.tsx \
  src/test/carousel-draft-editing.test.tsx \
  src/test/author-context.test.ts
