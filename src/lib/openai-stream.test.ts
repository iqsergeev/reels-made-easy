import { afterEach, describe, expect, it } from "vitest";
import { __setOpenAiTestDeps, openaiResponsesStream } from "./openai-client.server";
import { collectAiUsage } from "./ai-usage.server";

describe("openaiResponsesStream", () => {
  const prevKey = process.env["OPENAI_API_KEY"];
  afterEach(() => {
    __setOpenAiTestDeps({ transport: null });
    if (prevKey === undefined) delete process.env["OPENAI_API_KEY"];
    else process.env["OPENAI_API_KEY"] = prevKey;
  });

  it("стримит response.output_text.delta и записывает usage в collectAiUsage", async () => {
    process.env["OPENAI_API_KEY"] = "sk-test-123";
    __setOpenAiTestDeps({
      transport: async ({ onSse }) => {
        onSse?.(JSON.stringify({ type: "response.output_text.delta", delta: '{"intent":"help",' }));
        onSse?.(JSON.stringify({ type: "response.output_text.delta", delta: '"answer":"Привет"}' }));
        onSse?.(
          JSON.stringify({
            type: "response.completed",
            response: { usage: { input_tokens: 1200, output_tokens: 45 } },
          }),
        );
        return { status: 200 };
      },
    });
    const deltas: string[] = [];
    const { result, calls } = await collectAiUsage(() =>
      openaiResponsesStream({
        model: "gpt-5.4-mini",
        instructions: "sys",
        input: "hi",
        requirePaid: false,
        onDelta: (d) => {
          deltas.push(d);
        },
      }),
    );
    expect(deltas).toEqual(['{"intent":"help",', '"answer":"Привет"}']);
    expect(result).toBe('{"intent":"help","answer":"Привет"}');
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ promptTokens: 1200, completionTokens: 45, ok: true });
  });

  it("при response.failed бросает ошибку и помечает ok: false", async () => {
    process.env["OPENAI_API_KEY"] = "sk-test-123";
    __setOpenAiTestDeps({
      transport: async ({ onSse }) => {
        onSse?.(JSON.stringify({ type: "response.failed", error: { message: "boom" } }));
        return { status: 200 };
      },
    });
    await expect(
      openaiResponsesStream({
        model: "gpt-5.4-mini",
        instructions: "sys",
        input: "hi",
        requirePaid: false,
        onDelta: () => {},
      }),
    ).rejects.toThrow("boom");
  });
});
