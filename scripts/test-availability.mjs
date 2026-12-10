import assert from "node:assert/strict";
import { getAvailableSlots, findSlot, weekdayOf } from "../server/availability.js";

// All tests use a fixed "now" so results never depend on today's date.
const NOW = new Date("2030-01-01T00:00:00+08:00"); // a Tuesday
const TUE = "2030-01-08";
const SAT = "2030-01-12";
const base = { now: NOW };
const at = (date, hhmm) => new Date(`${date}T${hhmm}:00+08:00`).toISOString();
const booking = (date, from, to, status = "confirmed") => ({
    starts_at: at(date, from),
    ends_at: at(date, to),
    status,
});
const labels = (slots) => slots.map((s) => s.label);

const tests = [
    ["weekday names are right", () => {
        assert.equal(weekdayOf(TUE), "tue");
        assert.equal(weekdayOf("2030-01-06"), "sun");
    }],
    ["closed days have no slots (Monday and Sunday)", () => {
        assert.deepEqual(getAvailableSlots({ ...base, serviceId: "haircut", date: "2030-01-07" }), []);
        assert.deepEqual(getAvailableSlots({ ...base, serviceId: "haircut", date: "2030-01-06" }), []);
    }],
    ["a 60-minute haircut on Tuesday runs 10:00 AM to 6:00 PM", () => {
        const l = labels(getAvailableSlots({ ...base, serviceId: "haircut", date: TUE }));
        assert.equal(l.length, 17);
        assert.equal(l[0], "10:00 AM");
        assert.equal(l.at(-1), "6:00 PM");
    }],
    ["a 150-minute colour must finish by closing time (last start 4:30 PM)", () => {
        const l = labels(getAvailableSlots({ ...base, serviceId: "colour", date: TUE }));
        assert.equal(l.length, 14);
        assert.equal(l.at(-1), "4:30 PM");
    }],
    ["Saturday uses Saturday hours (9:00 AM to 4:00 PM for a haircut)", () => {
        const l = labels(getAvailableSlots({ ...base, serviceId: "haircut", date: SAT }));
        assert.equal(l[0], "9:00 AM");
        assert.equal(l.at(-1), "4:00 PM");
        assert.equal(l.length, 15);
    }],
    ["an existing 11:00-12:00 booking blocks overlapping starts only", () => {
        const l = labels(getAvailableSlots({ ...base, serviceId: "haircut", date: TUE, booked: [booking(TUE, "11:00", "12:00")] }));
        assert.ok(l.includes("10:00 AM"), "10:00 ends exactly when the booking starts, so it is allowed");
        assert.ok(!l.includes("10:30 AM"));
        assert.ok(!l.includes("11:00 AM"));
        assert.ok(!l.includes("11:30 AM"));
        assert.ok(l.includes("12:00 PM"), "12:00 starts exactly when the booking ends, so it is allowed");
    }],
    ["a cancelled booking does not block anything", () => {
        const l = labels(getAvailableSlots({ ...base, serviceId: "haircut", date: TUE, booked: [booking(TUE, "11:00", "12:00", "cancelled")] }));
        assert.ok(l.includes("11:00 AM"));
    }],
    ["minimum notice: at 9:00 AM the first slot that day is 11:00 AM", () => {
        const now = new Date(`${TUE}T09:00:00+08:00`);
        const l = labels(getAvailableSlots({ serviceId: "haircut", date: TUE, now }));
        assert.equal(l[0], "11:00 AM");
    }],
    ["past dates have no slots", () => {
        const now = new Date(`${TUE}T09:00:00+08:00`);
        assert.deepEqual(getAvailableSlots({ serviceId: "haircut", date: "2030-01-01", now }), []);
    }],
    ["dates beyond the 60-day limit have no slots", () => {
        assert.deepEqual(getAvailableSlots({ ...base, serviceId: "haircut", date: "2030-04-02" }), []);
    }],
    ["invalid dates and unknown services are rejected", () => {
        assert.throws(() => getAvailableSlots({ ...base, serviceId: "haircut", date: "2030-02-30" }), RangeError);
        assert.throws(() => getAvailableSlots({ ...base, serviceId: "haircut", date: "next tuesday" }), RangeError);
        assert.throws(() => getAvailableSlots({ ...base, serviceId: "massage", date: TUE }), RangeError);
    }],
    ["findSlot accepts a real slot and rejects odd or taken times", () => {
        const args = { ...base, serviceId: "haircut", date: TUE, booked: [booking(TUE, "11:00", "12:00")] };
        assert.ok(findSlot(args, at(TUE, "10:00")));
        assert.equal(findSlot(args, at(TUE, "10:15")), null);
        assert.equal(findSlot(args, at(TUE, "11:00")), null);
        assert.equal(findSlot(args, "not a date"), null);
    }],
    ["slot timestamps are UTC: 10:00 AM in Kuala Lumpur is 02:00 UTC", () => {
        const [first] = getAvailableSlots({ ...base, serviceId: "haircut", date: TUE });
        assert.equal(first.start, "2030-01-08T02:00:00.000Z");
    }],
    ["Kuala Lumpur really is UTC+8 in both winter and summer", () => {
        for (const d of ["2030-01-15T12:00:00Z", "2030-07-15T12:00:00Z"]) {
            const part = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kuala_Lumpur", timeZoneName: "shortOffset" })
                .formatToParts(new Date(d)).find((p) => p.type === "timeZoneName").value;
            assert.equal(part, "GMT+8");
        }
    }],
];

let failed = 0;
for (const [name, fn] of tests) {
    try { fn(); console.log("PASS", name); }
    catch (e) { failed++; console.log("FAIL", name, "-", e.message); }
}
console.log(failed ? `\n${failed} test(s) FAILED` : `\nAll ${tests.length} tests passed`);
process.exit(failed ? 1 : 0);