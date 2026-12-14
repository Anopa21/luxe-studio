import { handleChat } from "../server/chat.js";
import { json, readJsonBody } from "../server/http.js";

// POST { "messages": [ { "role": "user", "text": "..." }, ... ] }
export default {
    async fetch(request) {
        if (request.method !== "POST") {
            return json({ ok: false, error: "method_not_allowed" }, 405, { Allow: "POST" });
        }

        const body = await readJsonBody(request, 30000);
        if (!body.ok) return json({ ok: false, error: body.error }, body.status);

        try {
            const result = await handleChat({ body: body.value });
            if (result.log) console.error("chat:", String(result.log).slice(0, 300));
            return json(result.body, result.status);
        } catch (err) {
            console.error("chat failed:", String(err.message).slice(0, 300));
            return json({ ok: false, error: "server_error" }, 500);
        }
    },
};