import { getSupabase } from "../server/supabase.js";
import { handleBooking } from "../server/bookings.js";
import { json, readJsonBody } from "../server/http.js";

export default {
    async fetch(request) {
        if (request.method !== "POST") {
            return json({ ok: false, error: "method_not_allowed" }, 405, { Allow: "POST" });
        }

        const body = await readJsonBody(request);
        if (!body.ok) return json({ ok: false, error: body.error }, body.status);

        try {
            // The booking source is fixed here. Callers cannot choose it.
            const result = await handleBooking({ db: getSupabase(), body: body.value, source: "web" });
            return json(result.body, result.status);
        } catch (err) {
            console.error("booking failed:", err.message);
            return json(
                { ok: false, error: "server_error", message: "Something went wrong. Please try again." },
                500
            );
        }
    },
};