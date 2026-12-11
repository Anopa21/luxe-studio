import { getSupabase } from "../server/supabase.js";

const json = (body, status = 200) =>
    Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export default {
    async fetch(request) {
        if (request.method !== "GET") {
            return json({ ok: false, error: "Method not allowed" }, 405);
        }

        try {
            // A real read of one row (not a header-only request), so a wrong address cannot pass by accident.
            const { error } = await getSupabase().from("appointments").select("id").limit(1);
            if (error) throw error;

            return json({
                ok: true,
                database: "connected",
                checkedAt: new Date().toISOString(),
            });
        } catch (err) {
            // Details go to the server log only, never to the visitor.
            console.error("health check failed:", String(err.message).slice(0, 300));
            return json({ ok: false, database: "unavailable" }, 500);
        }
    },
};