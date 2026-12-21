import { useCallback, useRef, useState } from "react";

// Keep in step with MAX_USER_TURNS in server/chat.js
export const MAX_USER_TURNS = 12;
const TIMEOUT_MS = 25000;

const BUSY = "Luxe AI is busy right now. Please try again in a minute, or use the booking form on this page.";
const UNAVAILABLE = "Luxe AI is unavailable right now. You can still request an appointment with the booking form on this page.";
const OFFLINE = "I couldn't reach Luxe AI. Please check your connection and try again.";
const LIMIT = "We've reached the limit for one chat. Please start a new chat, or use the booking form on this page.";

let nextId = 1;
const message = (role, text, kind = "normal") => ({ id: nextId++, role, text, kind });

export function useChat() {
    const [messages, setMessages] = useState([]);
    const [sending, setSending] = useState(false);
    const [turnCount, setTurnCount] = useState(0);
    const turns = useRef([]); // what the server sees: user, assistant, user, ... (successful turns only)
    const busy = useRef(false);

    // Resolves with the AI's reply text, or null if nothing was answered.
    const send = useCallback(async (raw) => {
        const text = raw.trim();
        if (!text || busy.current) return null;

        if (turns.current.length / 2 >= MAX_USER_TURNS) {
            setMessages((m) => [...m, message("assistant", LIMIT, "notice")]);
            return null;
        }

        busy.current = true;
        setSending(true);
        setMessages((m) => [...m, message("user", text)]);
        const history = [...turns.current, { role: "user", text }];

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
        try {
            const res = await fetch("/api/chat", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ messages: history }),
                signal: controller.signal,
            });
            let data = null;
            try { data = await res.json(); } catch { /* not JSON */ }

            if (res.ok && data?.ok && typeof data.reply === "string") {
                turns.current = [...history, { role: "assistant", text: data.reply }];
                setTurnCount(turns.current.length / 2);
                setMessages((m) => [
                    ...m,
                    ...(data.redacted ? [message("assistant", "I removed contact details for your privacy. Booking details go in the booking form.", "notice")] : []),
                    message("assistant", data.reply),
                ]);
                return data.reply;
            }

            const text2 = res.status === 503 ? BUSY : data?.error === "conversation_too_long" ? LIMIT : UNAVAILABLE;
            setMessages((m) => [...m, message("assistant", text2, "error")]);
            return null;
        } catch {
            setMessages((m) => [...m, message("assistant", OFFLINE, "error")]);
            return null;
        } finally {
            clearTimeout(timer);
            busy.current = false;
            setSending(false);
        }
    }, []);

    const reset = useCallback(() => {
        turns.current = [];
        setTurnCount(0);
        setMessages([]);
    }, []);

    return { messages, sending, send, reset, limitReached: turnCount >= MAX_USER_TURNS };
}