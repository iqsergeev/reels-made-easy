import { describe, expect, it, vi } from "vitest";

const { getRequest, waitUntil } = vi.hoisted(() => ({
  getRequest: vi.fn(),
  waitUntil: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({ createServerOnlyFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-start/server", () => ({ getRequest }));

import { keepAlive } from "../lib/keep-alive.server";

describe("keepAlive", () => {
  it("preserves the result while registering background work", async () => {
    getRequest.mockReturnValue({ waitUntil });
    const work = Promise.resolve("saved");
    expect(keepAlive(work)).toBe(work);
    expect(waitUntil).toHaveBeenCalledWith(expect.any(Promise));
    await expect(work).resolves.toBe("saved");
  });

  it("preserves failures without a request context", async () => {
    getRequest.mockImplementation(() => { throw new Error("no request"); });
    const work = Promise.reject(new Error("save failed"));
    await expect(keepAlive(work)).rejects.toThrow("save failed");
  });
});