// The only file that knows which AI provider is used. Everything else just calls generateReply().
// To switch provider later, only this file changes.

export class LlmError extends Error {
    constructor(code, message) {
        super(message);
        this.code = code; // not_configured | rate_limited | rejected | unavailable | blocked | empty
    }
}

const BASE = "https://generativelanguage.googleapis.com/v1beta";

export async function generateReply({ system, messages, apiKey, model, fetchImpl = fetch, timeoutMs = 20000 }) {
    if (!apiKey || !model) throw new LlmError("not_configured", "Missing GEMINI_API_KEY or GEMINI_MODEL");
    if (!/^[a-z0-9.\-]+$/i.test(model)) throw new LlmError("not_configured", "GEMINI_MODEL has invalid characters");

    const body = {
        systemInstruction: { parts: [{ text: system }] },
        contents: messages.map((m) => ({
            role: m.role === "assistant" ? "model" : "user",
            parts: [{ text: m.text }],
        })),
        generationConfig: { temperature: 0.3, maxOutputTokens: 1024 },
    };

    let res;
    try {
        res = await fetchImpl(`${BASE}/models/${model}:generateContent`, {
            method: "POST",
            headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(timeoutMs),
        });
    } catch {
        throw new LlmError("unavailable", "Network error or timeout");
    }

    if (res.status === 429) throw new LlmError("rate_limited", "Quota or rate limit reached");
    if ([400, 401, 403, 404].includes(res.status)) {
        let detail = "";
        try { detail = (await res.json())?.error?.message ?? ""; } catch { /* ignore */ }
        // Never let the key reach a log, even if the provider's message happens to echo it.
        detail = String(detail).split(apiKey).join("[key]");
        throw new LlmError("rejected", `Provider rejected the request (${res.status}) ${detail}`.slice(0, 300));
    }
    if (!res.ok) throw new LlmError("unavailable", `Provider error ${res.status}`);

    let data;
    try { data = await res.json(); } catch { throw new LlmError("unavailable", "Unreadable reply"); }

    if (data?.promptFeedback?.blockReason) throw new LlmError("blocked", "Blocked by the provider's safety filters");

    const candidate = data?.candidates?.[0];
    const text = (candidate?.content?.parts ?? [])
        .filter((p) => !p.thought)
        .map((p) => p.text ?? "")
        .join("")
        .trim();

    if (!text) {
        if (["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST"].includes(candidate?.finishReason)) {
            throw new LlmError("blocked", "Blocked by the provider's safety filters");
        }
        throw new LlmError("empty", `Empty reply (${candidate?.finishReason ?? "no candidate"})`);
    }
    return text;
}