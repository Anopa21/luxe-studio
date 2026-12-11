import { createClient } from "@supabase/supabase-js";

let client;

// Catches the most common setup mistake before any request is sent:
// pasting a dashboard link (supabase.com/dashboard/...) instead of the project address.
export function checkProjectUrl(raw) {
    let url;
    try {
        url = new URL(raw);
    } catch {
        throw new Error("SUPABASE_URL is not a valid web address. Use https://YOUR-PROJECT-ID.supabase.co");
    }
    const isDashboard = url.hostname === "supabase.com" || url.hostname.endsWith(".supabase.com");
    if (url.protocol !== "https:" || isDashboard || url.pathname !== "/") {
        throw new Error(
            "SUPABASE_URL must be the project address only, like https://YOUR-PROJECT-ID.supabase.co (not a dashboard link, and nothing after the address)"
        );
    }
    return url.origin;
}

// The secret key gives full access to the database, so this file must only
// ever run on the server. It reads the key from environment variables.
export function getSupabase() {
    if (client) return client;

    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SECRET_KEY;
    if (!url || !key) {
        throw new Error("Missing SUPABASE_URL or SUPABASE_SECRET_KEY");
    }

    client = createClient(checkProjectUrl(url), key, {
        auth: { persistSession: false, autoRefreshToken: false },
    });
    return client;
}