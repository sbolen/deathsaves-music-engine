/* The one transactional email the site sends. Keep it plain: a dark card, a
   single button, and the raw link underneath for clients that strip styles. */

export function signInEmail({ link, minutes }) {
  const subject = "Your DeathSaves.rip sign-in link";
  const text = [
    "Sign in to DeathSaves.rip",
    "",
    "Open this link to sign in. It works once and expires in " + minutes + " minutes.",
    "",
    link,
    "",
    "If you did not ask for this, ignore the message. Nothing changes.",
    "",
    "DeathSaves.rip — procedural ambience and a working DM toolkit",
  ].join("\n");

  const html = `<!doctype html>
<html><body style="margin:0;padding:0;background:#f1f3f5;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f3f5;padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#0b0b0e;border-radius:14px;overflow:hidden;">
        <tr><td style="padding:28px 28px 8px;font-family:Georgia,'Times New Roman',serif;font-size:24px;color:#e9ecef;font-weight:bold;">
          DeathSaves<span style="color:#fd7e14;">.rip</span>
        </td></tr>
        <tr><td style="padding:8px 28px 0;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5;color:#adb5bd;">
          Sign in to keep your campaign, scenes, and session notes on every device.
        </td></tr>
        <tr><td style="padding:22px 28px 8px;">
          <a href="${link}" style="display:inline-block;background:#fd7e14;color:#212529;text-decoration:none;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:16px;font-weight:700;padding:12px 20px;border-radius:999px;">
            Sign in to DeathSaves.rip
          </a>
        </td></tr>
        <tr><td style="padding:10px 28px 0;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:13px;line-height:1.5;color:#868e96;">
          The link works once and expires in ${minutes} minutes. If you did not ask for it, ignore this message.
        </td></tr>
        <tr><td style="padding:20px 28px 28px;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:12px;line-height:1.5;color:#495057;word-break:break-all;">
          ${link}
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;

  return { subject, text, html };
}
