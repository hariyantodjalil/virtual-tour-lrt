import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renoOllamaModelChain } from "./reno-chat-model";

describe("renoOllamaModelChain", () => {
  it("default MiMo lalu Gemma tanpa duplikat", () => {
    const prevChat = process.env.OLLAMA_CHAT_MODEL;
    const prevFallback = process.env.OLLAMA_FALLBACK_MODEL;
    const prevModel = process.env.OLLAMA_MODEL;
    delete process.env.OLLAMA_CHAT_MODEL;
    delete process.env.OLLAMA_FALLBACK_MODEL;
    delete process.env.OLLAMA_MODEL;
    try {
      assert.deepEqual(renoOllamaModelChain(), ["mimo-v2.6-flash", "gemma4:31b"]);
    } finally {
      if (prevChat === undefined) delete process.env.OLLAMA_CHAT_MODEL;
      else process.env.OLLAMA_CHAT_MODEL = prevChat;
      if (prevFallback === undefined) delete process.env.OLLAMA_FALLBACK_MODEL;
      else process.env.OLLAMA_FALLBACK_MODEL = prevFallback;
      if (prevModel === undefined) delete process.env.OLLAMA_MODEL;
      else process.env.OLLAMA_MODEL = prevModel;
    }
  });
});
