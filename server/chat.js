import { buildSystemPrompt } from "./luxePrompt.js";
import { generateReply, LlmError } from "./llm.js";

export const MAX_MESSAGES = 30;
export const MAX_USER_TURNS = 12;
const MAX_USER_TEXT = 500;
const MAX_ASSISTANT_TEXT = 1500;
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

const UNAVAILABLE =
    "Luxe AI is unavailable right now. You can still request an appointment with the booking form on this page.";

// The free AI service may keep what it receives, so contact details never leave our server.
// Emails and phone-like numbers (9 or more digits) become "[removed]". Dates are left alone.
export function redactPersonalDetails(text) {
    const dates = [];
    const masked = text
        .replace(/\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}[/.]\d{1,2}[/.]\d{2,4}\b/g, (m) => {
            dates.push(m);
            return `\u0001${dates.length - 1}\u0002`;
        })
        .replace(/[^\s@<>(),;:]+@[^\s@<>(),;:]+\.[^\s@<>(),;:]+/g, "[removed]")
        .replace(/\(?\+?\d(?:[\s\-().]{0,2}\d){8,}/g, "[removed]");
    return masked.replace(/\u0001(\d+)\u0002/g, (_, i) => dates[Number(i)]);
}

// Messages must alternate user, assistant, user, ... and end with a user message.
export function validateChatInput(body) {
    const invalid = { ok: false, error: "invalid_messages" };
    const list = body && typeof body === "object" && !Array.isArray(body) ? body.messages : null;
    if (!Array.isArray(list) || list.length === 0 || list.length > MAX_MESSAGES) return invalid;

    const messages = [];
    for (let i = 0; i < list.length; i++) {
        const role = i % 2 === 0 ? "user" : "assistant";
        const m = list[i];
        if (!m || typeof m !== "object" || m.role !== role || typeof m.text !== "string") return invalid;
        const text = m.text.replace(CONTROL, "").trim();
        const max = role === "user" ? MAX_USER_TEXT : MAX_ASSISTANT_TEXT;
        if (text.length === 0 || text.length > max) return invalid;
        messages.push({ role, text });
    }
    if (messages.at(-1).role !== "user") return invalid;
    if (messages.filter((m) => m.role === "user").length > MAX_USER_TURNS) {
        return { ok: false, error: "conversation_too_long" };
    }
    return { ok: true, messages };
}

// Returns { status, body, log? }. "log" is a private note for the server log, never for the visitor.
export async function handleChat({ body, llm = generateReply, env = process.env }) {
    const checked = validateChatInput(body);
    if (!checked.ok) return { status: 400, body: { ok: false, error: checked.error } };

    let redacted = false;
    const messages = checked.messages.map((m) => {
        const text = redactPersonalDetails(m.text);
        if (text !== m.text) redacted = true;
        return { ...m, text };
    });

    try {
        const reply = await llm({
            system: buildSystemPrompt(),
            messages,
            apiKey: env.GEMINI_API_KEY,
            model: env.GEMINI_MODEL,
        });
        return { status: 200, body: { ok: true, reply: reply.slice(0, MAX_ASSISTANT_TEXT), redacted } };
    } catch (err) {
        if (!(err instanceof LlmError)) throw err;

        if (err.code === "blocked") {
            return {
                status: 200,
                body: { ok: true, reply: "I'm sorry, I can't help with that. I'm happy to answer questions about our services, prices and opening hours.", redacted },
            };
        }
        const status = err.code === "rate_limited" ? 503 : 502;
        const error = err.code === "rate_limited" ? "busy" : "ai_unavailable";
        return { status, body: { ok: false, error, message: UNAVAILABLE }, log: `${err.code}: ${err.message}` };
    }
}