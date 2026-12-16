import type { PermissionMandate } from "./types";
import { verifyPermissionMandate } from "./security-cost-guard";

export interface GmailDraftRequest {
  accessToken: string;
  to: string;
  subject: string;
  bodyText: string;
  mandate?: PermissionMandate;
}

export interface CalendarEventRequest {
  accessToken: string;
  summary: string;
  description?: string;
  startIso: string;
  endIso?: string;
  location?: string;
  mandate?: PermissionMandate;
}

function toBase64Url(input: string): string {
  return Buffer.from(input, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function sanitizeHeaderValue(val: string): string {
  return val.replace(/[\r\n]+/g, " ").trim();
}

/**
 * Creates a real draft in the authenticated user's Gmail account using Google Workspace OAuth Bearer token.
 * Safe by design: saves as a draft for human review rather than firing unsolicited emails.
 */
export async function createGmailDraftReal(req: GmailDraftRequest): Promise<{
  ok: boolean;
  draftId?: string;
  messageId?: string;
  error?: string;
}> {
  if (req.mandate) {
    const check = verifyPermissionMandate(req.mandate, "send_external_email");
    if (!check.allowed) {
      return { ok: false, error: check.reason };
    }
  }

  const token = req.accessToken.replace(/^Bearer\s+/i, "").trim();
  if (!token) {
    return { ok: false, error: "Lipsește tokenul OAuth Google Workspace." };
  }

  const to = sanitizeHeaderValue(req.to);
  const subject = sanitizeHeaderValue(req.subject);
  if (!to || !subject || !req.bodyText.trim()) {
    return { ok: false, error: "Destinatarul (to), subiectul și corpul mesajului sunt obligatorii." };
  }

  const encodedSubject = `=?UTF-8?B?${Buffer.from(subject, "utf8").toString("base64")}?=`;
  const mime = [
    `To: ${to}`,
    `Subject: ${encodedSubject}`,
    "Content-Type: text/plain; charset=UTF-8",
    "MIME-Version: 1.0",
    "",
    req.bodyText.trim(),
  ].join("\r\n");

  const resp = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/drafts", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      message: {
        raw: toBase64Url(mime),
      },
    }),
    signal: AbortSignal.timeout(10_000),
  });

  const data = (await resp.json().catch(() => ({}))) as any;
  if (!resp.ok) {
    return {
      ok: false,
      error: data?.error?.message || `Gmail API HTTP ${resp.status}`,
    };
  }

  return {
    ok: true,
    draftId: String(data?.id || ""),
    messageId: data?.message?.id ? String(data.message.id) : undefined,
  };
}

/**
 * Creates a real event in the user's primary Google Calendar using OAuth Bearer token.
 */
export async function createCalendarEventReal(req: CalendarEventRequest): Promise<{
  ok: boolean;
  eventId?: string;
  htmlLink?: string;
  error?: string;
}> {
  if (req.mandate) {
    const check = verifyPermissionMandate(req.mandate, "create_calendar_event");
    if (!check.allowed) {
      return { ok: false, error: check.reason };
    }
  }

  const token = req.accessToken.replace(/^Bearer\s+/i, "").trim();
  if (!token) {
    return { ok: false, error: "Lipsește tokenul OAuth Google Workspace." };
  }

  const startDate = new Date(req.startIso);
  if (Number.isNaN(startDate.getTime()) || !req.summary.trim()) {
    return { ok: false, error: "Titlul evenimentului și data de început (ISO valid) sunt obligatorii." };
  }

  const endDate =
    req.endIso && !Number.isNaN(new Date(req.endIso).getTime())
      ? new Date(req.endIso)
      : new Date(startDate.getTime() + 45 * 60_000);

  const resp = await fetch(
    "https://www.googleapis.com/calendar/v3/calendars/primary/events",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        summary: req.summary.trim(),
        description: req.description?.trim() || undefined,
        location: req.location?.trim() || undefined,
        start: { dateTime: startDate.toISOString() },
        end: { dateTime: endDate.toISOString() },
      }),
      signal: AbortSignal.timeout(10_000),
    }
  );

  const data = (await resp.json().catch(() => ({}))) as any;
  if (!resp.ok) {
    return {
      ok: false,
      error: data?.error?.message || `Google Calendar API HTTP ${resp.status}`,
    };
  }

  return {
    ok: true,
    eventId: String(data?.id || ""),
    htmlLink: data?.htmlLink ? String(data.htmlLink) : undefined,
  };
}
