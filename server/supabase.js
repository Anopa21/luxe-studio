import { createClient } from "@supabase/supabase-js";

let client;

// The secret key gives full access to the database, so this file must only
// ever run on the server. It reads the key from environment variables.
export function getSupabase() {
    if (client) return client;

    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SECRET_KEY;
    if (!url || !key) {
        throw new Error("Missing SUPABASE_URL or SUPABASE_SECRET_KEY");
    }

    client = createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false },
    });
    return client;
}