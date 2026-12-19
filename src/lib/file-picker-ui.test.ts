import { afterEach, describe, expect, it } from "vitest";
import { bindFilePickerCancel, hasOpenUiOverlay, resetFileInput, restoreOrphanUiLocks } from "./file-picker-ui";

afterEach(() => {
  document.body.innerHTML = "";
  document.body.style.pointerEvents = "";
  document.body.style.overflow = "";
  document.body.removeAttribute("data-scroll-locked");
  document.documentElement.style.pointerEvents = "";
  document.documentElement.removeAttribute("data-scroll-locked");
});

describe("file picker UI recovery", () => {
  it("clears leftover pointer-events and scroll locks when no overlay is open", () => {
    document.body.style.pointerEvents = "none";
    document.body.style.overflow = "hidden";
    document.body.setAttribute("data-scroll-locked", "1");
    restoreOrphanUiLocks();
    expect(document.body.style.pointerEvents).toBe("");
    expect(document.body.style.overflow).toBe("");
    expect(document.body.hasAttribute("data-scroll-locked")).toBe(false);
  });

  it("does not strip locks while a dialog is open", () => {
    document.body.innerHTML = '<div role="dialog" data-state="open"></div>';
    document.body.style.pointerEvents = "none";
    expect(hasOpenUiOverlay()).toBe(true);
    restoreOrphanUiLocks();
    expect(document.body.style.pointerEvents).toBe("none");
  });

  it("resets the file input and notifies on cancel", () => {
    const input = document.createElement("input");
    input.type = "file";
    document.body.append(input);
    input.focus();
    let cancelled = 0;
    const unbind = bindFilePickerCancel(input, () => {
      cancelled += 1;
      resetFileInput(input);
    });
    input.dispatchEvent(new Event("cancel"));
    expect(cancelled).toBe(1);
    expect(input.value).toBe("");
    unbind();
  });
});
