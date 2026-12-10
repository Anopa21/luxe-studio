// Shared business data for LUXE STUDIO.
// Plain JavaScript on purpose: no React, no browser APIs, no environment variables,
// so both the website and the future server functions can import this file.
// ALL VALUES ARE SAMPLE CONTENT for a portfolio demo.

export const business = {
    name: "LUXE STUDIO",
    timeZone: "Asia/Kuala_Lumpur",
    // Kept as "$" for now so the site looks unchanged. Change both lines to
    // { symbol: "RM", code: "MYR" } if you decide to switch to Malaysian ringgit.
    currency: { symbol: "$", code: "USD" },
};

// Appointment rules used later by the availability engine.
export const bookingRules = {
    capacity: 1, // one appointment at a time across the whole salon
    slotIntervalMin: 30, // appointments can start every 30 minutes
    minNoticeHours: 2, // no bookings closer than 2 hours from now
    maxAdvanceDays: 60, // no bookings more than 60 days ahead
};

// "id" never changes (the AI and the database use it).
// "name" is the menu title. "bookingLabel" is the text in the booking form's dropdown.
// "durationMin" is how long the appointment blocks the salon.
// "goodFor" gives the AI hints for recommending a service.
export const services = [
    {
        id: "haircut",
        name: "Haircuts",
        bookingLabel: "Haircut",
        description:
            "A consultation, precision cut and blow-dry, shaped around your face, texture and the way you live.",
        price: 65,
        durationMin: 60,
        goodFor: ["trim", "new style", "layers", "fringe", "split ends", "fresh look"],
    },
    {
        id: "colour",
        name: "Hair Colouring",
        bookingLabel: "Hair Colouring",
        description:
            "Balayage, glossing, root work and full colour, mixed by hand for depth that grows out gracefully.",
        price: 140,
        durationMin: 150,
        goodFor: ["grey coverage", "highlights", "balayage", "change colour", "roots"],
    },
    {
        id: "treatment",
        name: "Hair Treatments",
        bookingLabel: "Hair Treatment",
        description:
            "Deep-repair and scalp rituals that restore shine and strength, tailored to your hair's condition.",
        price: 85,
        durationMin: 90,
        goodFor: ["dry hair", "damaged hair", "frizz", "scalp", "breakage", "shine"],
    },
    {
        id: "styling",
        name: "Hair Styling",
        bookingLabel: "Hair Styling",
        description:
            "Polished blow-outs, soft waves and evening styles for the moments that matter.",
        price: 55,
        durationMin: 60,
        goodFor: ["event", "party", "dinner", "blow-dry", "curls", "waves"],
    },
    {
        id: "bridal",
        name: "Bridal Hairstyles",
        bookingLabel: "Bridal Hairstyle",
        description:
            "A private trial and a styled finish on the day, designed to last from the first photo to the last dance.",
        price: 220,
        durationMin: 180,
        goodFor: ["wedding", "bride", "bridesmaid", "engagement", "trial"],
    },
];

// Opening hours in 24-hour "HH:MM" format. null means closed.
export const weeklyHours = {
    mon: null,
    tue: { open: "10:00", close: "19:00" },
    wed: { open: "10:00", close: "19:00" },
    thu: { open: "10:00", close: "19:00" },
    fri: { open: "10:00", close: "19:00" },
    sat: { open: "09:00", close: "17:00" },
    sun: null,
};

// Sample policies the AI can quote. Replace with your own wording.
export const policies = [
    {
        id: "cancellation",
        title: "Cancellations",
        text: "Please give at least 24 hours' notice to cancel or reschedule. Late cancellations may be charged a fee.",
    },
    {
        id: "lateness",
        title: "Late arrivals",
        text: "If you arrive more than 15 minutes late, we may need to shorten or reschedule your service.",
    },
    {
        id: "payment",
        title: "Payment",
        text: "Payment is taken in the salon after your service. We accept cards and cash.",
    },
    {
        id: "bridal-deposit",
        title: "Bridal deposit",
        text: "Bridal bookings need a deposit to secure the date.",
    },
];

// ---------- Helpers (pure functions) ----------

export const getService = (id) => services.find((s) => s.id === id);

const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const DAY_NAMES = {
    mon: "Monday",
    tue: "Tuesday",
    wed: "Wednesday",
    thu: "Thursday",
    fri: "Friday",
    sat: "Saturday",
    sun: "Sunday",
};

// "19:00" becomes "7:00 PM"
export function to12h(time) {
    const [h, m] = time.split(":").map(Number);
    const suffix = h >= 12 ? "PM" : "AM";
    return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${suffix}`;
}

// Turns the structured hours into the lines shown on the Contact section,
// merging neighbouring days that share the same hours.
export function describeHours(hours = weeklyHours) {
    const groups = [];
    for (const day of DAYS) {
        const h = hours[day];
        const time = h ? `${to12h(h.open)} to ${to12h(h.close)}` : "Closed";
        const last = groups[groups.length - 1];
        if (last && last.time === time) last.days.push(day);
        else groups.push({ days: [day], time });
    }
    return groups.map((g) => ({
        day:
            g.days.length === 1
                ? DAY_NAMES[g.days[0]]
                : `${DAY_NAMES[g.days[0]]} to ${DAY_NAMES[g.days[g.days.length - 1]]}`,
        time: g.time,
    }));
}