import { getSupabase } from "../server/supabase.js";
import { authenticateAdmin, handleAdminList, handleAdminCancel, publicAdminConfig } from "../server/admin.js";
import { json, readJsonBody } from "../server/http.js";

// One function for the whole admin dashboard, chosen by ?view=...
//   GET  ?view=config                  public: the two values the sign-in form needs
//   GET  ?view=bookings&scope=upcoming admin only
//   POST ?view=cancel                  admin only, body { "reference": "LX-..." }
export default {
    async fetch(request) {
        const params = new URL(request.url).searchParams;
        const view = params.get("view") ?? "";

        try {
            if (view === "config") {
                if (request.method !== "GET") return json({ ok: false, error: "method_not_allowed" }, 405, { Allow: "GET" });
                const result = publicAdminConfig();
                return json(result.body, result.status);
            }

            if (view !== "bookings" && view !== "cancel") {
                return json({ ok: false, error: "unknown_view" }, 404);
            }

            // Everything below needs a signed-in admin.
            const db = getSupabase();
            const auth = await authenticateAdmin({ request, db });
            if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);

            if (view === "bookings") {
                if (request.method !== "GET") return json({ ok: false, error: "method_not_allowed" }, 405, { Allow: "GET" });
                const result = await handleAdminList({ db, query: { scope: params.get("scope") ?? "upcoming" } });
                return json(result.body, result.status);
            }

            if (request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405, { Allow: "POST" });
            const body = await readJsonBody(request, 1000);
            if (!body.ok) return json({ ok: false, error: body.error }, body.status);

            const result = await handleAdminCancel({ db, body: body.value });
            if (result.status === 200) console.info("admin cancelled booking", result.body.reference, "by", auth.user.id);
            return json(result.body, result.status);
        } catch (err) {
            console.error("admin failed:", String(err.message).slice(0, 300));
            return json({ ok: false, error: "server_error" }, 500);
        }
    },
};