import { HttpError, failure, json, requireUser } from "../_lib/auth.js";

export async function onRequestGet(context) {
  try {
    const user = await requireUser(context);
    const rows = await context.env.DB.prepare(
      "SELECT id, name, updated_at AS updatedAt, created_at AS createdAt FROM campaigns WHERE user_id = ? ORDER BY updated_at DESC"
    )
      .bind(user.id)
      .all();
    return json({ user: { email: user.email }, campaigns: rows.results || [] });
  } catch (error) {
    if (error instanceof HttpError && error.status === 401) {
      // Signed out is a normal state, not an error: the page asks once.
      return json({ user: null, campaigns: [] });
    }
    return failure(error);
  }
}
