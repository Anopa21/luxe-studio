// Small helpers shared by the API functions.

export const json = (body, status = 200, extraHeaders = {}) =>
    Response.json(body, {
        status,
        headers: { "Cache-Control": "no-store", ...extraHeaders },
    });

// Reads a JSON request body, refusing anything that is not JSON or is too large.
// Returns { ok: true, value } or { ok: false, status, error }.
export async function readJsonBody(request, maxBytes = 5000) {
    const type = request.headers.get("content-type") || "";
    if (!type.toLowerCase().includes("application/json")) {
        return { ok: false, status: 415, error: "unsupported_media_type" };
    }
    const text = await request.text();
    if (text.length > maxBytes) {
        return { ok: false, status: 413, error: "payload_too_large" };
    }
    try {
        return { ok: true, value: JSON.parse(text) };
    } catch {
        return { ok: false, status: 400, error: "invalid_json" };
    }
}