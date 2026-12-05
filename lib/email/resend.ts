import "server-only";

import { features, serverEnv } from "@/lib/env.server";

/**
 * Transactional email through Resend's HTTP API (no SDK needed). Returns
 * false when email isn't configured or sending fails; callers treat email
 * as best-effort and never fail the visitor's request because of it.
 */
export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
}

export async function sendEmail(message: EmailMessage): Promise<boolean> {
  if (!features.email) return false;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${serverEnv.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: serverEnv.RESEND_FROM_EMAIL,
        to: [message.to],
        subject: message.subject.slice(0, 200),
        text: message.text,
        ...(message.replyTo ? { reply_to: message.replyTo } : {}),
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      console.error(`resend: HTTP ${res.status}`);
      return false;
    }
    return true;
  } catch (error) {
    console.error("resend: send failed", error);
    return false;
  }
}

/** Notify the site team (ADMIN_NOTIFY_EMAIL), if configured. */
export async function notifyAdmin(subject: string, text: string, replyTo?: string): Promise<boolean> {
  if (!serverEnv.ADMIN_NOTIFY_EMAIL) return false;
  return sendEmail({ to: serverEnv.ADMIN_NOTIFY_EMAIL, subject, text, replyTo });
}
