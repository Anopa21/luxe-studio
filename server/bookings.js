import { getService } from "../src/data/business.js";
import { getAvailableSlots, findSlot, toInstant, weekdayOf } from "./availability.js";
import { validateBookingInput } from "./validate.js";

const DAY_MS = 24 * 60 * 60 * 1000;
export const MAX_UPCOMING_PER_CUSTOMER = 3;

// These functions take the database as a parameter ("db"), so tests can pass a pretend one.
// They return { status, body } and never touch the web request themselves.

// Confirmed appointments that touch the given calendar day.
async function loadBooked(db, date) {
    const from = toInstant(date, "00:00");
    const to = new Date(from.getTime() + DAY_MS);
    const { data, error } = await db
        .from("appointments")
        .select("starts_at, ends_at, status")
        .eq("status", "confirmed")
        .lt("starts_at", to.toISOString())
        .gt("ends_at", from.toISOString());
    if (error) throw error;
    return data ?? [];
}

export async function handleAvailability({ db, query, now = new Date() }) {
    const service = getService(query.service);
    if (!service) {
        return { status: 400, body: { ok: false, error: "unknown_service", message: "Choose a valid service." } };
    }
    try {
        weekdayOf(query.date);
    } catch (err) {
        return { status: 400, body: { ok: false, error: "invalid_date", message: err.message } };
    }

    const booked = await loadBooked(db, query.date);
    const slots = getAvailableSlots({ serviceId: service.id, date: query.date, booked, now });
    return {
        status: 200,
        body: {
            ok: true,
            date: query.date,
            timeZone: "Asia/Kuala_Lumpur",
            service: { id: service.id, name: service.name, durationMin: service.durationMin, price: service.price },
            slots,
        },
    };
}

// Finds a customer by email, or creates one. An existing customer is never overwritten,
// because anyone could type someone else's email into a form.
async function getOrCreateCustomerId(db, { name, email, phone }) {
    const find = () => db.from("customers").select("id").eq("email", email).maybeSingle();

    const found = await find();
    if (found.error) throw found.error;
    if (found.data) return found.data.id;

    const created = await db.from("customers").insert({ name, email, phone }).select("id").single();
    if (!created.error) return created.data.id;

    if (created.error.code === "23505") {
        // Someone created the same customer a moment ago. Use that one.
        const again = await find();
        if (again.error) throw again.error;
        if (again.data) return again.data.id;
    }
    throw created.error;
}

export async function handleBooking({ db, body, source = "web", now = new Date() }) {
    const checked = validateBookingInput(body);
    if (!checked.ok) {
        return { status: 400, body: { ok: false, error: "invalid_input", errors: checked.errors } };
    }
    const v = checked.value;
    const service = getService(v.serviceId);

    const taken = {
        status: 409,
        body: { ok: false, error: "slot_unavailable", message: "That time is no longer available. Please choose another." },
    };

    // 1. The server decides whether the time is really free. It never trusts the browser.
    const booked = await loadBooked(db, v.date);
    const slot = findSlot({ serviceId: v.serviceId, date: v.date, booked, now }, v.start);
    if (!slot) return taken;

    // 2. Find or create the customer, then cap how many upcoming bookings one email can hold.
    const customerId = await getOrCreateCustomerId(db, v);
    const upcoming = await db
        .from("appointments")
        .select("id", { count: "exact", head: true })
        .eq("customer_id", customerId)
        .eq("status", "confirmed")
        .gte("starts_at", now.toISOString());
    if (upcoming.error) throw upcoming.error;
    if ((upcoming.count ?? 0) >= MAX_UPCOMING_PER_CUSTOMER) {
        return {
            status: 429,
            body: { ok: false, error: "too_many_bookings", message: "This email already has the maximum number of upcoming appointments." },
        };
    }

    // 3. Save it. The database refuses overlaps, which settles any race between two people.
    const saved = await db
        .from("appointments")
        .insert({
            customer_id: customerId,
            service_id: service.id,
            starts_at: slot.start,
            ends_at: slot.end,
            duration_min: service.durationMin,
            price: service.price,
            source,
            notes: v.notes,
            contact_name: v.name,
            contact_phone: v.phone,
        })
        .select("reference, starts_at, ends_at, status")
        .single();

    if (saved.error) {
        if (saved.error.code === "23P01") return taken;
        throw saved.error;
    }

    return {
        status: 201,
        body: {
            ok: true,
            reference: saved.data.reference,
            status: saved.data.status,
            service: { id: service.id, name: service.name },
            start: saved.data.starts_at,
            end: saved.data.ends_at,
            label: slot.label,
            price: service.price,
        },
    };
}