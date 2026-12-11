import { getSupabase } from "../server/supabase.js";
import { handleAvailability } from "../server/bookings.js";
import { json } from "../server/http.js";

export default {
    async fetch(request) {
        if (request.method !== "GET") {
            return json({ ok: false, error: "method_not_allowed" }, 405, { Allow: "GET" });
        }

        const params = new URL(request.url).searchParams;
        try {
            const result = await handleAvailability({
                db: getSupabase(),
                query: { service: params.get("service") ?? "", date: params.get("date") ?? "" },
            });
            return json(result.body, result.status);
        } catch (err) {
            // Details go to the server log only, never to the visitor.
            console.error("availability failed:", err.message);
            return json({ ok: false, error: "server_error" }, 500);
        }
    },
};