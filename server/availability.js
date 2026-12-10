import { business, bookingRules, weeklyHours, getService, to12h } from "../src/data/business.js";

// Malaysia has no daylight saving, so Asia/Kuala_Lumpur is always UTC+08:00.
// If the time zone in business.js ever changes, this file must be revisited.
const OFFSET = "+08:00";
const DAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const DAY_MS = 24 * 60 * 60 * 1000;

function assertSupportedTimeZone(timeZone) {
    if (timeZone !== "Asia/Kuala_Lumpur") {
        throw new Error(`Unsupported time zone: ${timeZone}`);
    }
}

const toMinutes = (hhmm) => {
    const [h, m] = hhmm.split(":").map(Number);
    return h * 60 + m;
};

const toHhmm = (minutes) =>
    `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

// "2030-01-08" + "10:30" becomes the exact moment in time (a Date), in Kuala Lumpur.
export const toInstant = (date, hhmm) => new Date(`${date}T${hhmm}:00${OFFSET}`);

// Returns the weekday key ("mon", "tue", ...) for a calendar date, or throws if it is not a real date.
export function weekdayOf(date) {
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        throw new RangeError("Date must look like 2030-01-08");
    }
    const [y, m, d] = date.split("-").map(Number);
    const utc = new Date(Date.UTC(y, m - 1, d));
    if (utc.getUTCFullYear() !== y || utc.getUTCMonth() !== m - 1 || utc.getUTCDate() !== d) {
        throw new RangeError("That is not a real calendar date");
    }
    return DAY_KEYS[utc.getUTCDay()];
}

/**
 * Lists the free start times for one service on one day.
 * Everything comes from the shared business data plus the appointments passed in,
 * so nothing here is made up.
 *
 * serviceId : "haircut", "colour", ...
 * date      : "YYYY-MM-DD" (a calendar date in Kuala Lumpur)
 * booked    : appointments that already exist: [{ starts_at, ends_at, status }]
 * now       : the current moment (injectable so tests are predictable)
 */
export function getAvailableSlots({
    serviceId,
    date,
    booked = [],
    now = new Date(),
    rules = bookingRules,
    hours = weeklyHours,
    timeZone = business.timeZone,
}) {
    assertSupportedTimeZone(timeZone);

    const service = getService(serviceId);
    if (!service) throw new RangeError(`Unknown service: ${serviceId}`);

    const dayHours = hours[weekdayOf(date)];
    if (!dayHours) return [];

    const earliest = now.getTime() + rules.minNoticeHours * 60 * 60 * 1000;
    const latest = now.getTime() + rules.maxAdvanceDays * DAY_MS;

    const blocking = booked
        .filter((b) => b.status !== "cancelled")
        .map((b) => ({ start: new Date(b.starts_at).getTime(), end: new Date(b.ends_at).getTime() }));

    const openMin = toMinutes(dayHours.open);
    const closeMin = toMinutes(dayHours.close);
    const slots = [];

    for (let min = openMin; min + service.durationMin <= closeMin; min += rules.slotIntervalMin) {
        const start = toInstant(date, toHhmm(min));
        const end = new Date(start.getTime() + service.durationMin * 60 * 1000);

        if (start.getTime() < earliest || start.getTime() > latest) continue;
        if (blocking.some((b) => start.getTime() < b.end && end.getTime() > b.start)) continue;

        slots.push({
            start: start.toISOString(),
            end: end.toISOString(),
            label: to12h(toHhmm(min)),
        });
    }
    return slots;
}

// Used when booking: returns the matching slot, or null if that start time is not available.
export function findSlot(args, startIso) {
    const wanted = new Date(startIso);
    if (Number.isNaN(wanted.getTime())) return null;
    return getAvailableSlots(args).find((s) => s.start === wanted.toISOString()) ?? null;
}