import { getService } from "../src/data/business.js";
import { checkProjectUrl } from "./supabase.js";

// Everything the admin dashboard needs on the server.
// The functions take the database as a parameter ("db") so tests can pass a pretend one.

const SCOPES = ["upcoming", "past", "cancelled"];
const REFERENCE = /^LX-[0-9A-F]{8}$/;

// The list of admin emails lives in an environment variable, never in the code.
// If it is empty, nobody gets in.
export function adminEmails(env = process.env) {
    return (env.ADMIN_EMAILS || "")
        .split(",")
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean);
}

// Checks the "Authorization: Bearer <token>" header with Supabase Auth, then checks
// that the signed-in person is on the admin list. Returns { ok, user } or { ok: false, status, error }.
export async function authenticateAdmin({ request, db, env = process.env }) {
    const allowed = adminEmails(env);
    if (allowed.length === 0) return { ok: false, status: 403, error: "admin_not_configured" };

    const match = (request.headers.get("authorization") || "").match(/^Bearer\s+(\S+)$/i);
    if (!match) return { ok: false, status: 401, error: "not_signed_in" };

    // Asks Supabase Auth to confirm the token is real and not expired.
    const { data, error } = await db.auth.getUser(match[1]);
    if (error || !data?.user) return { ok: false, status: 401, error: "invalid_session" };

    const user = data.user;
    const email = (user.email || "").toLowerCase();
    if (!user.email_confirmed_at || !allowed.includes(email)) {
        return { ok: false, status: 403, error: "not_authorised" };
    }
    return { ok: true, user };
}

// The two values the admin page needs to sign in. Both are safe to show in a browser,
// but ONLY the publishable key: a secret key here would hand over the whole database.
export function publicAdminConfig(env = process.env) {
    const key = env.SUPABASE_PUBLISHABLE_KEY || "";
    if (!env.SUPABASE_URL || !key.startsWith("sb_publishable_")) {
        return { status: 500, body: { ok: false, error: "admin_not_configured" } };
    }
    let url;
    try {
        url = checkProjectUrl(env.SUPABASE_URL);
    } catch {
        return { status: 500, body: { ok: false, error: "admin_not_configured" } };
    }
    return { status: 200, body: { ok: true, url, publishableKey: key } };
}

export async function handleAdminList({ db, query, now = new Date() }) {
    const scope = query.scope || "upcoming";
    if (!SCOPES.includes(scope)) {
        return { status: 400, body: { ok: false, error: "invalid_scope" } };
    }

    let q = db
        .from("appointments")
        .select("reference, service_id, starts_at, ends_at, status, source, price, notes, contact_name, contact_phone, created_at, customers(email)");

    if (scope === "upcoming") {
        q = q.eq("status", "confirmed").gte("starts_at", now.toISOString()).order("starts_at", { ascending: true });
    } else if (scope === "past") {
        q = q.eq("status", "confirmed").lt("starts_at", now.toISOString()).order("starts_at", { ascending: false });
    } else {
        q = q.eq("status", "cancelled").order("starts_at", { ascending: false });
    }

    const { data, error } = await q.limit(200);
    if (error) throw error;

    return {
        status: 200,
        body: {
            ok: true,
            scope,
            bookings: data.map((r) => ({
                reference: r.reference,
                serviceId: r.service_id,
                service: getService(r.service_id)?.name ?? r.service_id,
                start: r.starts_at,
                end: r.ends_at,
                status: r.status,
                source: r.source,
                price: Number(r.price),
                name: r.contact_name,
                phone: r.contact_phone,
                email: r.customers?.email ?? null,
                notes: r.notes,
                createdAt: r.created_at,
            })),
        },
    };
}

export async function handleAdminCancel({ db, body, now = new Date() }) {
    const reference = body && typeof body === "object" && typeof body.reference === "string" ? body.reference.trim().toUpperCase() : "";
    if (!REFERENCE.test(reference)) {
        return { status: 400, body: { ok: false, error: "invalid_reference" } };
    }

    // Only a confirmed appointment can be cancelled. Cancelling frees its time for new bookings.
    const { data, error } = await db
        .from("appointments")
        .update({ status: "cancelled", cancelled_at: now.toISOString() })
        .eq("reference", reference)
        .eq("status", "confirmed")
        .select("reference, status")
        .maybeSingle();
    if (error) throw error;

    if (!data) {
        return { status: 404, body: { ok: false, error: "not_found_or_already_cancelled" } };
    }
    return { status: 200, body: { ok: true, reference: data.reference, status: data.status } };
}