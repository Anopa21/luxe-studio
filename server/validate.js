import { getService } from "../src/data/business.js";
import { weekdayOf } from "./availability.js";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_CHARS = /^[0-9+\s\-()]+$/;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

const text = (v) => (typeof v === "string" ? v.trim() : "");

// Checks the data for a booking request. Never trusts the browser or the AI.
// Returns { ok: true, value } or { ok: false, errors: { field: message } }.
export function validateBookingInput(body) {
    const errors = {};
    const input = body && typeof body === "object" && !Array.isArray(body) ? body : {};

    const serviceId = text(input.serviceId);
    if (!getService(serviceId)) errors.serviceId = "Choose a valid service.";

    const date = text(input.date);
    try {
        weekdayOf(date);
    } catch {
        errors.date = "Date must be a real date like 2030-01-08.";
    }

    const start = text(input.start);
    if (Number.isNaN(new Date(start).getTime())) errors.start = "Choose one of the available start times.";

    const name = text(input.name);
    if (name.length < 2 || name.length > 100 || CONTROL_CHARS.test(name)) {
        errors.name = "Enter your full name (2 to 100 characters).";
    }

    const email = text(input.email).toLowerCase();
    if (!EMAIL.test(email) || email.length > 254) errors.email = "Enter a valid email address.";

    const phone = text(input.phone);
    const digits = phone.replace(/\D/g, "");
    if (!PHONE_CHARS.test(phone) || digits.length < 8 || digits.length > 15 || phone.length > 20) {
        errors.phone = "Enter a valid phone number (8 to 15 digits).";
    }

    const notes = text(input.notes);
    if (notes.length > 500 || CONTROL_CHARS.test(notes.replace(/[\n\r\t]/g, ""))) {
        errors.notes = "Notes can be up to 500 characters.";
    }

    if (Object.keys(errors).length) return { ok: false, errors };
    return { ok: true, value: { serviceId, date, start, name, email, phone, notes: notes || null } };
}