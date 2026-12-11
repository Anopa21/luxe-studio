import assert from "node:assert/strict";
import { adminEmails, authenticateAdmin, publicAdminConfig, handleAdminList, handleAdminCancel } from "../server/admin.js";
import { handleAvailability } from "../server/bookings.js";

// ---- A tiny pretend database with a pretend login service. Nothing here touches Supabase.
function makeFakeDb() {
    const tables = {
        customers: [{ id: "c1", email: "guest@example.com" }],
        appointments: [],
    };
    const users = {
        "token-admin": { id: "u1", email: "Owner@Example.com", email_confirmed_at: "2030-01-01T00:00:00Z" },
        "token-stranger": { id: "u2", email: "stranger@example.com", email_confirmed_at: "2030-01-01T00:00:00Z" },
        "token-unconfirmed": { id: "u3", email: "owner@example.com", email_confirmed_at: null },
    };

    class Query {
        constructor(table) { this.table = table; this.filters = []; this.sort = null; this.max = null; this.patch = null; this.one = null; }
        select() { return this; }
        update(patch) { this.patch = patch; return this; }
        eq(c, v) { this.filters.push((r) => r[c] === v); return this; }
        lt(c, v) { this.filters.push((r) => new Date(r[c]) < new Date(v)); return this; }
        gt(c, v) { this.filters.push((r) => new Date(r[c]) > new Date(v)); return this; }
        gte(c, v) { this.filters.push((r) => new Date(r[c]) >= new Date(v)); return this; }
        order(c, { ascending }) { this.sort = { c, ascending }; return this; }
        limit(n) { this.max = n; return this; }
        maybeSingle() { this.one = true; return this; }
        then(res, rej) { return Promise.resolve(this.run()).then(res, rej); }
        run() {
            let rows = tables[this.table].filter((r) => this.filters.every((f) => f(r)));
            if (this.patch) {
                rows.forEach((r) => Object.assign(r, this.patch));
            }
            if (this.sort) {
                const { c, ascending } = this.sort;
                rows = [...rows].sort((a, b) => (new Date(a[c]) - new Date(b[c])) * (ascending ? 1 : -1));
            }
            if (this.max != null) rows = rows.slice(0, this.max);
            if (this.table === "appointments") {
                rows = rows.map((r) => ({ ...r, customers: { email: tables.customers.find((c) => c.id === r.customer_id)?.email ?? null } }));
            }
            return { data: this.one ? rows[0] ?? null : rows, error: null };
        }
    }
    return {
        tables,
        from: (t) => new Query(t),
        auth: { getUser: async (token) => (users[token] ? { data: { user: users[token] }, error: null } : { data: { user: null }, error: { message: "bad token" } }) },
    };
}

const NOW = new Date("2030-01-08T09:00:00+08:00");
const at = (date, hhmm) => new Date(`${date}T${hhmm}:00+08:00`).toISOString();
let n = 0;
const appt = (over = {}) => ({
    reference: `LX-${String(++n).padStart(8, "0")}`.replace(/[^0-9A-FLX-]/g, "0"),
    customer_id: "c1", service_id: "haircut", starts_at: at("2030-01-08", "14:00"), ends_at: at("2030-01-08", "15:00"),
    status: "confirmed", source: "web", price: "65.00", notes: null, contact_name: "Guest One", contact_phone: "0123456789",
    created_at: "2030-01-01T00:00:00Z", ...over,
});
const req = (token) => new Request("http://x/api/admin", { headers: token ? { authorization: `Bearer ${token}` } : {} });
const env = { ADMIN_EMAILS: " owner@example.com , second@example.com " };

const tests = [
    ["admin emails are trimmed and lower-cased; empty means nobody", () => {
        assert.deepEqual(adminEmails(env), ["owner@example.com", "second@example.com"]);
        assert.deepEqual(adminEmails({}), []);
    }],
    ["no sign-in header is refused (401)", async () => {
        const r = await authenticateAdmin({ request: req(), db: makeFakeDb(), env });
        assert.equal(r.status, 401);
    }],
    ["a malformed header is refused (401)", async () => {
        const r = await authenticateAdmin({ request: new Request("http://x", { headers: { authorization: "Basic abc" } }), db: makeFakeDb(), env });
        assert.equal(r.status, 401);
    }],
    ["a token Supabase does not recognise is refused (401)", async () => {
        const r = await authenticateAdmin({ request: req("nonsense"), db: makeFakeDb(), env });
        assert.equal(r.status, 401);
    }],
    ["a real user who is not on the admin list is refused (403)", async () => {
        const r = await authenticateAdmin({ request: req("token-stranger"), db: makeFakeDb(), env });
        assert.equal(r.status, 403);
    }],
    ["an admin email that is not confirmed is refused (403)", async () => {
        const r = await authenticateAdmin({ request: req("token-unconfirmed"), db: makeFakeDb(), env });
        assert.equal(r.status, 403);
    }],
    ["an admin on the list gets in, whatever the capital letters", async () => {
        const r = await authenticateAdmin({ request: req("token-admin"), db: makeFakeDb(), env });
        assert.equal(r.ok, true);
    }],
    ["if ADMIN_EMAILS is not set, even a valid user is refused", async () => {
        const r = await authenticateAdmin({ request: req("token-admin"), db: makeFakeDb(), env: {} });
        assert.equal(r.status, 403);
        assert.equal(r.error, "admin_not_configured");
    }],
    ["the public config returns only the URL and the publishable key", () => {
        const r = publicAdminConfig({ SUPABASE_URL: "https://abc.supabase.co", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_abc", SUPABASE_SECRET_KEY: "sb_secret_xyz" });
        assert.equal(r.status, 200);
        assert.deepEqual(Object.keys(r.body).sort(), ["ok", "publishableKey", "url"]);
        assert.ok(!JSON.stringify(r.body).includes("sb_secret_"));
    }],
    ["the public config refuses a secret key in the publishable slot", () => {
        assert.equal(publicAdminConfig({ SUPABASE_URL: "https://abc.supabase.co", SUPABASE_PUBLISHABLE_KEY: "sb_secret_xyz" }).status, 500);
        assert.equal(publicAdminConfig({ SUPABASE_URL: "https://abc.supabase.co", SUPABASE_PUBLISHABLE_KEY: "eyJhbGciOi..." }).status, 500);
        assert.equal(publicAdminConfig({ SUPABASE_URL: "https://abc.supabase.co" }).status, 500);
    }],
    ["the public config refuses a dashboard link", () => {
        assert.equal(publicAdminConfig({ SUPABASE_URL: "https://supabase.com/dashboard/project/abc", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_abc" }).status, 500);
    }],
    ["upcoming lists confirmed future bookings, soonest first, with names mapped", async () => {
        const db = makeFakeDb();
        db.tables.appointments.push(
            appt({ reference: "LX-00000002", starts_at: at("2030-01-10", "10:00"), ends_at: at("2030-01-10", "11:00"), service_id: "colour" }),
            appt({ reference: "LX-00000001", starts_at: at("2030-01-09", "10:00"), ends_at: at("2030-01-09", "11:00") }),
            appt({ reference: "LX-00000003", starts_at: at("2030-01-07", "10:00"), ends_at: at("2030-01-07", "11:00") }),
            appt({ reference: "LX-00000004", status: "cancelled" }),
        );
        const r = await handleAdminList({ db, query: { scope: "upcoming" }, now: NOW });
        assert.equal(r.status, 200);
        assert.deepEqual(r.body.bookings.map((b) => b.reference), ["LX-00000001", "LX-00000002"]);
        assert.equal(r.body.bookings[1].service, "Hair Colouring");
        assert.equal(r.body.bookings[0].email, "guest@example.com");
        assert.equal(r.body.bookings[0].price, 65);
    }],
    ["past and cancelled scopes show the right bookings", async () => {
        const db = makeFakeDb();
        db.tables.appointments.push(
            appt({ reference: "LX-0000000A", starts_at: at("2030-01-07", "10:00"), ends_at: at("2030-01-07", "11:00") }),
            appt({ reference: "LX-0000000B", status: "cancelled" }),
            appt({ reference: "LX-0000000C" }),
        );
        const past = await handleAdminList({ db, query: { scope: "past" }, now: NOW });
        assert.deepEqual(past.body.bookings.map((b) => b.reference), ["LX-0000000A"]);
        const gone = await handleAdminList({ db, query: { scope: "cancelled" }, now: NOW });
        assert.deepEqual(gone.body.bookings.map((b) => b.reference), ["LX-0000000B"]);
    }],
    ["an unknown scope is refused", async () => {
        assert.equal((await handleAdminList({ db: makeFakeDb(), query: { scope: "everything" }, now: NOW })).status, 400);
    }],
    ["cancelling a booking works and frees its time", async () => {
        const db = makeFakeDb();
        db.tables.appointments.push(appt({ reference: "LX-0000000D", starts_at: at("2030-01-08", "14:00"), ends_at: at("2030-01-08", "15:00") }));
        const before = await handleAvailability({ db, query: { service: "haircut", date: "2030-01-08" }, now: NOW });
        assert.ok(!before.body.slots.some((s) => s.label === "2:00 PM"));
        const r = await handleAdminCancel({ db, body: { reference: "lx-0000000d" }, now: NOW });
        assert.equal(r.status, 200);
        assert.equal(db.tables.appointments[0].status, "cancelled");
        assert.ok(db.tables.appointments[0].cancelled_at);
        const after = await handleAvailability({ db, query: { service: "haircut", date: "2030-01-08" }, now: NOW });
        assert.ok(after.body.slots.some((s) => s.label === "2:00 PM"));
    }],
    ["cancelling an unknown or already-cancelled booking returns 404", async () => {
        const db = makeFakeDb();
        db.tables.appointments.push(appt({ reference: "LX-0000000E", status: "cancelled" }));
        assert.equal((await handleAdminCancel({ db, body: { reference: "LX-0000000E" }, now: NOW })).status, 404);
        assert.equal((await handleAdminCancel({ db, body: { reference: "LX-FFFFFFFF" }, now: NOW })).status, 404);
    }],
    ["a malformed reference or body is refused before touching the database", async () => {
        const db = makeFakeDb();
        db.from = () => { throw new Error("database should not be called"); };
        for (const body of [null, "x", {}, { reference: "" }, { reference: "LX-1" }, { reference: "'; drop table appointments;--" }, { reference: 5 }]) {
            assert.equal((await handleAdminCancel({ db, body, now: NOW })).status, 400);
        }
    }],
];

let failed = 0;
for (const [name, fn] of tests) {
    try { await fn(); console.log("PASS", name); }
    catch (e) { failed++; console.log("FAIL", name, "-", e.message); }
}
console.log(failed ? `\n${failed} test(s) FAILED` : `\nAll ${tests.length} tests passed`);
process.exit(failed ? 1 : 0);