import { getSupabase } from "../server/supabase.js";

const json = (body, status = 200) =>
    Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export default {
    async fetch(request) {
        if (request.method !== "GET") {
            return json({ ok: false, error: "Method not allowed" }, 405);
        }

        try {
            // A cheap read that proves the database is reachable and the key works.
            const { error } = await getSupabase()
                .from("appointments")
                .select("id", { count: "exact", head: true });
            if (error) throw error;

            return json({
                ok: true,
                database: "connected",
                checkedAt: new Date().toISOString(),
            });
        } catch (err) {
            // Details go to the server log only, never to the visitor.
            console.error("health check failed:", err.message);
            return json({ ok: false, database: "unavailable" }, 500);
        }
    },
};