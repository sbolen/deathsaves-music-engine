/* Shared helpers for the Pages Functions under /api. */

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...headers,
    },
  });
}

export function failure(error) {
  if (error instanceof HttpError) return json({ error: error.message }, error.status);
  console.error("api error", error);
  return json({ error: "Something went wrong. Try again." }, 500);
}

export async function readJson(request, limit = 200_000) {
  const type = request.headers.get("content-type") || "";
  if (!type.includes("application/json")) throw new HttpError(415, "Send JSON.");
  const text = await request.text();
  if (text.length > limit) throw new HttpError(413, "That is too large to sync.");
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, "That request was not valid JSON.");
  }
}

/* Writes must come from this origin. */
export function requireSameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return;
  let expected;
  try {
    expected = new URL(request.url).origin;
  } catch {
    throw new HttpError(400, "Bad request.");
  }
  if (origin !== expected) throw new HttpError(403, "Cross-origin request refused.");
}
