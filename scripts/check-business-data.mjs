import {
    business,
    bookingRules,
    services,
    weeklyHours,
    describeHours,
} from "../src/data/business.js";

const problems = [];

const ids = new Set();
for (const s of services) {
    if (ids.has(s.id)) problems.push(`Duplicate service id: ${s.id}`);
    ids.add(s.id);
    if (!(s.price > 0)) problems.push(`${s.id}: price must be above 0`);
    if (!(s.durationMin > 0)) problems.push(`${s.id}: durationMin must be above 0`);
    if (s.durationMin % bookingRules.slotIntervalMin !== 0) {
        problems.push(`${s.id}: durationMin should be a multiple of ${bookingRules.slotIntervalMin}`);
    }
}

const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;
for (const [day, h] of Object.entries(weeklyHours)) {
    if (h === null) continue;
    if (!hhmm.test(h.open) || !hhmm.test(h.close)) problems.push(`${day}: times must look like "09:30"`);
    else if (h.open >= h.close) problems.push(`${day}: closing time must be after opening time`);
}

if (problems.length) {
    console.log("Business data check FAILED:");
    problems.forEach((p) => console.log(" - " + p));
    process.exit(1);
}

console.log("Business data check passed.");
console.log(`Business: ${business.name} (${business.timeZone})`);
console.log(`Services: ${services.length}`);
console.log("Hours:");
describeHours().forEach((row) => console.log(`  ${row.day}: ${row.time}`));