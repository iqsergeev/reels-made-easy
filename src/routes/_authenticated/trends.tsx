import { createFileRoute, redirect } from "@tanstack/react-router";

/** Прямой путь /trends ведёт в раздел «В тренде» внутри кабинета. */
export const Route = createFileRoute("/_authenticated/trends")({
  beforeLoad: () => {
    throw redirect({ href: "/cabinet?section=trends" });
  },
  component: () => null,
});
