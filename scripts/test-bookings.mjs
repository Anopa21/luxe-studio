import assert from "node:assert/strict";
import { handleAvailability, handleBooking, MAX_UPCOMING_PER_CUSTOMER } from "../server/bookings.js";

// ---- A tiny pretend database. It copies the real rules: unique emails, no overlapping
// ---- confirmed appointments. Nothing here touches Supabase.
function makeFakeDb() {
    const tables = { customers: [], appointments: [] };
    const flags = { forceOverlapError: false };
    let counter = 0;

    class Query {
        constructor(table) { this.table = table; this.filters = []; this.rowToInsert = null; this.options = {}; this.mode = "select"; this.one = null; }
        select(_cols, options = {}) { this.options = options; return this; }
        insert(row) { this.mode = "insert"; this.rowToInsert = row; return this; }
        eq(c, v) { this.filters.push((r) => r[c] === v); return this; }
        lt(c, v) { this.filters.push((r) => new Date(r[c]) < new Date(v)); return this; }
        gt(c, v) { this.filters.push((r) => new Date(r[c]) > new Date(v)); return this; }
        gte(c, v) { this.filters.push((r) => new Date(r[c]) >= new Date(v)); return this; }
        maybeSingle() { this.one = "maybe"; return this; }
        single() { this.one = "single"; return this; }
        then(resolve, reject) { return Promise.resolve(this.run()).then(resolve, reject); }
        run() {
            const rows = tables[this.table];
            if (this.mode === "insert") {
                const row = { ...this.rowToInsert, id: `id-${++counter}` };
                if (this.table === "customers" && rows.some((r) => r.email === row.email)) {
                    return { data: null, error: { code: "23505", message: "duplicate email" } };
                }
                if (this.table === "appointments") {
                    row.status = "confirmed";
                    row.reference = `LX-TEST${String(counter).padStart(4, "0")}`;
                    const overlaps = rows.some((r) => r.status === "confirmed" &&
                        new Date(row.starts_at) < new Date(r.ends_at) && new Date(row.ends_at) > new Date(r.starts_at));
                    if (flags.forceOverlapError || overlaps) {
                        return { data: null, error: { code: "23P01", message: "conflicting key value violates exclusion constraint" } };
                    }
                }
                rows.push(row);
                return { data: this.one ? row : [row], error: null };
            }
            const found = rows.filter((r) => this.filters.every((f) => f(r)));
            if (this.options.head) return { data: null, count: found.length, error: null };
            if (this.one) return { data: found[0] ?? null, error: null };
            return { data: found, error: null };
        }
    }
    return { tables, flags, from: (t) => new Query(t) };
}

const NOW = new Date("2030-01-01T00:00:00+08:00");
const TUE = "2030-01-08";
const at = (date, hhmm) => new Date(`${date}T${hhmm}:00+08:00`).toISOString();
const person = { name: "Test Person", email: "test@example.com", phone: "012-345 6789" };
const request = (over = {}) => ({
    serviceId: "haircut", date: TUE, start: at(TUE, "10:00"), ...person, ...over,
});
const book = (db, over, extra = {}) => handleBooking({ db, body: request(over), now: NOW, ...extra });

const tests = [
    ["availability lists real slots for a service and date", async () => {
        const db = makeFakeDb();
        const r = await handleAvailability({ db, query: { service: "haircut", date: TUE }, now: NOW });
        assert.equal(r.status, 200);
        assert.equal(r.body.slots.length, 17);
        assert.equal(r.body.service.durationMin, 60);
    }],
    ["availability rejects a bad service or date", async () => {
        const db = makeFakeDb();
        assert.equal((await handleAvailability({ db, query: { service: "massage", date: TUE }, now: NOW })).status, 400);
        assert.equal((await handleAvailability({ db, query: { service: "haircut", date: "2030-02-30" }, now: NOW })).status, 400);
        assert.equal((await handleAvailability({ db, query: {}, now: NOW })).status, 400);
    }],
    ["a valid booking is saved and returns a reference", async () => {
        const db = makeFakeDb();
        const r = await book(db);
        assert.equal(r.status, 201);
        assert.match(r.body.reference, /^LX-/);
        assert.equal(r.body.price, 65);
        assert.equal(db.tables.appointments.length, 1);
        const saved = db.tables.appointments[0];
        assert.equal(saved.starts_at, "2030-01-08T02:00:00.000Z");
        assert.equal(saved.ends_at, "2030-01-08T03:00:00.000Z");
        assert.equal(saved.source, "web");
        assert.equal(db.tables.customers.length, 1);
    }],
    ["a booked time disappears from availability", async () => {
        const db = makeFakeDb();
        await book(db);
        const r = await handleAvailability({ db, query: { service: "haircut", date: TUE }, now: NOW });
        const labels = r.body.slots.map((s) => s.label);
        assert.ok(!labels.includes("10:00 AM") && !labels.includes("10:30 AM"));
        assert.ok(labels.includes("11:00 AM"));
    }],
    ["booking the same time twice is refused", async () => {
        const db = makeFakeDb();
        await book(db);
        const r = await book(db, { email: "other@example.com" });
        assert.equal(r.status, 409);
        assert.equal(db.tables.appointments.length, 1);
    }],
    ["an overlapping booking for a different service is refused", async () => {
        const db = makeFakeDb();
        await book(db);
        const r = await book(db, { serviceId: "colour", start: at(TUE, "10:30"), email: "other@example.com" });
        assert.equal(r.status, 409);
    }],
    ["a start time that is not on the grid is refused", async () => {
        const r = await book(makeFakeDb(), { start: at(TUE, "10:15") });
        assert.equal(r.status, 409);
    }],
    ["a closed day is refused", async () => {
        const r = await book(makeFakeDb(), { date: "2030-01-07", start: at("2030-01-07", "10:00") });
        assert.equal(r.status, 409);
    }],
    ["if two people race, the database's own rule still prevents a double booking", async () => {
        const db = makeFakeDb();
        db.flags.forceOverlapError = true; // pretend someone else got in between our check and our save
        const r = await book(db);
        assert.equal(r.status, 409);
        assert.equal(db.tables.appointments.length, 0);
    }],
    ["bad input returns 400 with a message per field", async () => {
        const r = await book(makeFakeDb(), { name: "A", email: "nope", phone: "12", serviceId: "x", date: "soon", start: "later" });
        assert.equal(r.status, 400);
        for (const f of ["name", "email", "phone", "serviceId", "date", "start"]) assert.ok(r.body.errors[f], f);
    }],
    ["a body that is not an object is refused", async () => {
        for (const body of [null, "hello", [], 42]) {
            assert.equal((await handleBooking({ db: makeFakeDb(), body, now: NOW })).status, 400);
        }
    }],
    ["an existing customer is not overwritten by a later booking", async () => {
        const db = makeFakeDb();
        await book(db);
        await book(db, { name: "Someone Else", phone: "0999999999", start: at(TUE, "12:00") });
        assert.equal(db.tables.customers.length, 1);
        assert.equal(db.tables.customers[0].name, "Test Person");
        assert.equal(db.tables.appointments[1].contact_name, "Someone Else", "each booking keeps its own contact details");
    }],
    ["email is stored in lower case", async () => {
        const db = makeFakeDb();
        await book(db, { email: "  Test@Example.COM " });
        assert.equal(db.tables.customers[0].email, "test@example.com");
    }],
    [`one email can hold at most ${MAX_UPCOMING_PER_CUSTOMER} upcoming bookings`, async () => {
        const db = makeFakeDb();
        for (const t of ["10:00", "12:00", "14:00"]) assert.equal((await book(db, { start: at(TUE, t) })).status, 201);
        const r = await book(db, { start: at(TUE, "16:00") });
        assert.equal(r.status, 429);
        assert.equal(db.tables.appointments.length, 3);
    }],
    ["a cancelled appointment frees its time", async () => {
        const db = makeFakeDb();
        await book(db);
        db.tables.appointments[0].status = "cancelled";
        const r = await book(db, { email: "other@example.com" });
        assert.equal(r.status, 201);
    }],
    ["the booking source is chosen by the server, not the caller", async () => {
        const db = makeFakeDb();
        await handleBooking({ db, body: request({ source: "admin" }), now: NOW });
        assert.equal(db.tables.appointments[0].source, "web");
    }],
    ["a database failure is thrown, not hidden", async () => {
        const db = makeFakeDb();
        db.from = () => { throw new Error("database down"); };
        await assert.rejects(() => book(db), /database down/);
    }],
];

let failed = 0;
for (const [name, fn] of tests) {
    try { await fn(); console.log("PASS", name); }
    catch (e) { failed++; console.log("FAIL", name, "-", e.message); }
}
console.log(failed ? `\n${failed} test(s) FAILED` : `\nAll ${tests.length} tests passed`);
process.exit(failed ? 1 : 0);