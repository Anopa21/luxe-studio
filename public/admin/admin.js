// LUXE STUDIO admin dashboard. Plain JavaScript, no libraries.
// Customer names, phone numbers and notes are typed by strangers on the public booking form,
// so everything that comes from the database is shown with textContent and never as HTML.

const SESSION_KEY = "luxe-admin-session";
const CURRENCY = "$"; // keep in sync with src/data/business.js
const SOURCES = { web: "Website", voice: "Voice", phone: "Phone", admin: "Admin" };
const SCOPES = [["upcoming", "Upcoming"], ["past", "Past"], ["cancelled", "Cancelled"]];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^[0-9+\s\-()]+$/;

const $ = (id) => document.getElementById(id);
const dateFormat = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kuala_Lumpur", weekday: "short", day: "numeric", month: "short", year: "numeric" });
const timeFormat = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kuala_Lumpur", hour: "numeric", minute: "2-digit", hour12: true });
const clock = (iso) => timeFormat.format(new Date(iso)).toUpperCase();

let config = null;
let scope = "upcoming";

// Builds an element. Text always goes in as plain text.
function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
        if (key === "text") node.textContent = value;
        else if (key === "class") node.className = value;
        else node.setAttribute(key, value);
    }
    node.append(...children);
    return node;
}

// ---- Session: the sign-in token lives only in this tab (sessionStorage) and is never sent anywhere but our own server.
function getSession() {
    try {
        const s = JSON.parse(sessionStorage.getItem(SESSION_KEY));
        if (s && typeof s.token === "string" && s.expiresAt > Date.now()) return s;
        sessionStorage.removeItem(SESSION_KEY);
    } catch { /* storage unavailable */ }
    return null;
}
const saveSession = (s) => { try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(s)); } catch { /* ignore */ } };
const clearSession = () => { try { sessionStorage.removeItem(SESSION_KEY); } catch { /* ignore */ } };

function show(which) {
    for (const id of ["boot", "signin", "dashboard"]) $(id).hidden = id !== which;
}

function endSession(message) {
    clearSession();
    $("signin-message").textContent = message || "";
    $("password").value = "";
    show("signin");
}

async function signIn(email, password) {
    const res = await fetch(`${config.url}/auth/v1/token?grant_type=password`, {
        method: "POST",
        headers: { apikey: config.publishableKey, "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
    });
    if (res.status === 429) throw new Error("Too many attempts. Please wait a minute and try again.");
    if (!res.ok) throw new Error("That email or password is not correct.");
    const data = await res.json();
    if (typeof data.access_token !== "string") throw new Error("Sign-in failed. Please try again.");
    const seconds = Number(data.expires_in) || 3600;
    saveSession({ token: data.access_token, expiresAt: Date.now() + (seconds - 30) * 1000 });
}

// Calls our own server with the sign-in token. Returns null if the person has to sign in again.
async function api(path, init = {}) {
    const session = getSession();
    if (!session) { endSession("Your session ended. Please sign in again."); return null; }
    const res = await fetch(path, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${session.token}` } });
    if (res.status === 401) { endSession("Your session ended. Please sign in again."); return null; }
    if (res.status === 403) { endSession("This account is not allowed to use the admin area."); return null; }
    return res;
}

// ---- Bookings list
function renderTabs() {
    $("tabs").replaceChildren(...SCOPES.map(([key, label]) => {
        const b = el("button", { type: "button", text: label, "aria-pressed": String(key === scope) });
        b.addEventListener("click", () => { scope = key; renderTabs(); loadBookings(); });
        return b;
    }));
}

function cancelControls(booking) {
    const box = el("div", { class: "actions" });
    const ask = el("button", { type: "button", class: "btn danger", text: "Cancel booking" });
    ask.addEventListener("click", () => {
        const yes = el("button", { type: "button", class: "btn danger", text: "Yes, cancel" });
        const keep = el("button", { type: "button", class: "btn ghost", text: "Keep it" });
        keep.addEventListener("click", () => box.replaceChildren(ask));
        yes.addEventListener("click", async () => {
            yes.disabled = true;
            await cancelBooking(booking.reference);
        });
        box.replaceChildren(el("span", { class: "sure", text: "Cancel this booking?" }), yes, keep);
    });
    box.append(ask);
    return box;
}

function bookingCard(b) {
    const start = new Date(b.start);
    const who = el("div", { class: "who" }, el("div", {}, el("strong", { text: b.name || "No name" })));
    if (b.phone) {
        const phone = el("div", {});
        if (PHONE.test(b.phone)) phone.append(el("a", { href: `tel:${b.phone.replace(/[^0-9+]/g, "")}`, text: b.phone }));
        else phone.append(b.phone);
        who.append(phone);
    }
    if (b.email) {
        const mail = el("div", {});
        if (EMAIL.test(b.email)) mail.append(el("a", { href: `mailto:${b.email}`, text: b.email }));
        else mail.append(b.email);
        who.append(mail);
    }
    if (b.notes) who.append(el("div", { class: "notes", text: b.notes }));
    who.append(el("div", { class: "meta" },
        el("span", { class: b.status === "cancelled" ? "badge cancelled" : "badge", text: b.status === "cancelled" ? "Cancelled" : (SOURCES[b.source] || b.source) }),
        `${b.reference}`));

    const when = el("div", { class: "when" }, dateFormat.format(start),
        el("small", { text: `${clock(b.start)} to ${clock(b.end)}` }),
        el("small", { text: `${b.service}, ${CURRENCY}${b.price.toFixed(2)}` }));

    const card = el("article", { class: "card" }, when, who);
    card.append(b.status === "confirmed" ? cancelControls(b) : el("div", {}));
    return card;
}

function renderBookings(bookings) {
    const label = SCOPES.find(([key]) => key === scope)[1].toLowerCase();
    $("summary").textContent = bookings.length === 0 ? `No ${label} bookings.` : `${bookings.length} ${label} booking${bookings.length === 1 ? "" : "s"}. Times are in Kuala Lumpur time.`;
    $("list").replaceChildren(...bookings.map(bookingCard));
}

async function loadBookings() {
    $("banner").textContent = "";
    $("summary").textContent = "Loading…";
    try {
        const res = await api(`/api/admin?view=bookings&scope=${encodeURIComponent(scope)}`);
        if (!res) return;
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error();
        renderBookings(data.bookings);
    } catch {
        $("summary").textContent = "";
        $("list").replaceChildren();
        $("banner").textContent = "Could not load bookings. Please try again.";
    }
}

async function cancelBooking(reference) {
    try {
        const res = await api("/api/admin?view=cancel", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reference }) });
        if (!res) return;
        if (!res.ok && res.status !== 404) throw new Error();
    } catch {
        $("banner").textContent = "Could not cancel that booking. Please try again.";
        return;
    }
    await loadBookings();
}

// ---- Wiring
$("signin-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = $("email").value.trim();
    const password = $("password").value;
    const message = $("signin-message");
    if (!email || !password) { message.textContent = "Enter your email and password."; return; }
    const button = $("signin-button");
    button.disabled = true;
    message.textContent = "";
    try {
        await signIn(email, password);
        $("password").value = "";
        show("dashboard");
        renderTabs();
        await loadBookings();
    } catch (err) {
        message.textContent = err instanceof TypeError ? "Could not reach the server. Check your connection." : err.message;
    } finally {
        button.disabled = false;
    }
});

$("refresh").addEventListener("click", loadBookings);

$("signout").addEventListener("click", async () => {
    const session = getSession();
    if (session && config) {
        // Ends this sign-in on Supabase too. If it fails, the token still expires by itself.
        fetch(`${config.url}/auth/v1/logout?scope=local`, { method: "POST", headers: { apikey: config.publishableKey, Authorization: `Bearer ${session.token}` } }).catch(() => { });
    }
    endSession("You have been signed out.");
});

async function init() {
    try {
        const res = await fetch("/api/admin?view=config");
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error();
        config = data;
    } catch {
        $("boot").textContent = "The admin area is not set up yet.";
        return;
    }
    if (getSession()) { show("dashboard"); renderTabs(); loadBookings(); } else show("signin");
}
init();