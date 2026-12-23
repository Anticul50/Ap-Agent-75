/**
 * PILLAR 3: Open Standards Calendar & Contacts (iCalendar RFC 5545 .ics, vCard .vcf, CalDAV, SMTP/IMAP)
 *
 * Works immediately with 0 keys for local .ics / .vcf creation, parsing & export,
 * plus optional server-side CalDAV / SMTP-IMAP connectivity via AP Connector Universal.
 */

import {
  apConnectorUniversal,
  assertSafeServerConfiguredUrl,
  safeConnectorFetch,
} from "../../server/ap-connector-universal";
import type { OpenCalendarEvent, OpenContactCard } from "./contracts";

function escapeIcsText(val: string): string {
  return String(val || "")
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

function unescapeIcsText(val: string): string {
  return String(val || "")
    .replace(/\\n/gi, "\n")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\");
}

function toIcsUtcStamp(isoOrDate: string): string {
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) {
    const now = new Date();
    return now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  }
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function parseIcsDate(raw: string): string {
  const clean = raw.trim();
  const basic = clean.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/);
  if (!basic) return clean;
  const [, y, mo, d, h, mi, s, z] = basic;
  if (!h) return `${y}-${mo}-${d}`;
  return `${y}-${mo}-${d}T${h}:${mi}:${s}${z || ""}`;
}

export function generateIcsCalendar(events: OpenCalendarEvent[], calName = "AURA Open Calendar"): string {
  const nowStamp = toIcsUtcStamp(new Date().toISOString());
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//AURA AP Agent//Open Calendar RFC5545//RO",
    "CALSCALE:GREGORIAN",
    `X-WR-CALNAME:${escapeIcsText(calName)}`,
  ];

  for (const ev of events) {
    const uid = ev.uid || `aura-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}@aura.local`;
    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${escapeIcsText(uid)}`);
    lines.push(`DTSTAMP:${nowStamp}`);
    if (ev.allDay && /^\d{4}-\d{2}-\d{2}/.test(ev.dtStart)) {
      lines.push(`DTSTART;VALUE=DATE:${ev.dtStart.slice(0, 10).replace(/-/g, "")}`);
      const endDate = ev.dtEnd && /^\d{4}-\d{2}-\d{2}/.test(ev.dtEnd) ? ev.dtEnd : ev.dtStart;
      lines.push(`DTEND;VALUE=DATE:${endDate.slice(0, 10).replace(/-/g, "")}`);
    } else {
      lines.push(`DTSTART:${toIcsUtcStamp(ev.dtStart)}`);
      lines.push(`DTEND:${toIcsUtcStamp(ev.dtEnd || ev.dtStart)}`);
    }
    lines.push(`SUMMARY:${escapeIcsText(ev.summary || "Eveniment AURA")}`);
    if (ev.description) lines.push(`DESCRIPTION:${escapeIcsText(ev.description)}`);
    if (ev.location) lines.push(`LOCATION:${escapeIcsText(ev.location)}`);
    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");
  return `${lines.join("\r\n")}\r\n`;
}

export function parseIcsCalendar(rawIcs: string): OpenCalendarEvent[] {
  // Unfold RFC 5545 continuation lines
  const unfolded = String(rawIcs || "").replace(/\r?\n[ \t]/g, "");
  const lines = unfolded.split(/\r?\n/);
  const events: OpenCalendarEvent[] = [];
  let current: OpenCalendarEvent | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed === "BEGIN:VEVENT") {
      current = { uid: "", summary: "", description: "", location: "", dtStart: "", dtEnd: "" };
      continue;
    }
    if (trimmed === "END:VEVENT" && current) {
      if (!current.uid) {
        current.uid = `parsed-${events.length + 1}`;
      }
      events.push(current);
      current = null;
      continue;
    }
    if (!current) continue;
    const colonIdx = trimmed.indexOf(":");
    if (colonIdx <= 0) continue;
    const keyPart = trimmed.slice(0, colonIdx).toUpperCase();
    const valPart = trimmed.slice(colonIdx + 1);
    const key = keyPart.split(";")[0];

    switch (key) {
      case "UID":
        current.uid = unescapeIcsText(valPart);
        break;
      case "SUMMARY":
        current.summary = unescapeIcsText(valPart);
        break;
      case "DESCRIPTION":
        current.description = unescapeIcsText(valPart);
        break;
      case "LOCATION":
        current.location = unescapeIcsText(valPart);
        break;
      case "DTSTART":
        current.dtStart = parseIcsDate(valPart);
        if (keyPart.includes("VALUE=DATE")) current.allDay = true;
        break;
      case "DTEND":
        current.dtEnd = parseIcsDate(valPart);
        break;
    }
  }

  return events.slice(0, 100);
}

export function generateVcard(contacts: OpenContactCard[]): string {
  const blocks: string[] = [];
  for (const c of contacts) {
    const lines = [
      "BEGIN:VCARD",
      "VERSION:3.0",
      `FN:${escapeIcsText(c.fullName || "Contact")}`,
      `N:${escapeIcsText(c.fullName || "Contact")};;;;`,
    ];
    if (c.organization) lines.push(`ORG:${escapeIcsText(c.organization)}`);
    if (c.title) lines.push(`TITLE:${escapeIcsText(c.title)}`);
    if (c.email) lines.push(`EMAIL;TYPE=INTERNET:${c.email.trim()}`);
    if (c.phone) lines.push(`TEL;TYPE=CELL:${c.phone.trim()}`);
    if (c.note) lines.push(`NOTE:${escapeIcsText(c.note)}`);
    lines.push("END:VCARD");
    blocks.push(lines.join("\r\n"));
  }
  return `${blocks.join("\r\n")}\r\n`;
}

export function parseVcard(rawVcf: string): OpenContactCard[] {
  const unfolded = String(rawVcf || "").replace(/\r?\n[ \t]/g, "");
  const lines = unfolded.split(/\r?\n/);
  const contacts: OpenContactCard[] = [];
  let current: OpenContactCard | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.toUpperCase() === "BEGIN:VCARD") {
      current = { fullName: "", organization: "", email: "", phone: "", title: "", note: "" };
      continue;
    }
    if (trimmed.toUpperCase() === "END:VCARD" && current) {
      if (current.fullName || current.email || current.phone) {
        contacts.push(current);
      }
      current = null;
      continue;
    }
    if (!current) continue;
    const colonIdx = trimmed.indexOf(":");
    if (colonIdx <= 0) continue;
    const key = trimmed.slice(0, colonIdx).split(";")[0]!.toUpperCase();
    const val = unescapeIcsText(trimmed.slice(colonIdx + 1));

    switch (key) {
      case "FN":
        current.fullName = val;
        break;
      case "ORG":
        current.organization = val;
        break;
      case "EMAIL":
        if (!current.email) current.email = val;
        break;
      case "TEL":
        if (!current.phone) current.phone = val;
        break;
      case "TITLE":
        current.title = val;
        break;
      case "NOTE":
        current.note = val;
        break;
    }
  }
  return contacts.slice(0, 100);
}

/**
 * Fetches live CalDAV calendar summary using RFC 4791 PROPFIND when optional server env is configured.
 */
export async function fetchCalDavLiveInfo(): Promise<{
  host: string;
  davCapabilities: string;
  itemsDetected: number;
  previewTitles: string[];
}> {
  const gate = apConnectorUniversal.assertCallable("caldav");
  if (!gate.ok) {
    throw new Error(gate.error);
  }

  const parsed = assertSafeServerConfiguredUrl(process.env.CALDAV_URL!.trim(), false);
  const auth = Buffer.from(
    `${process.env.CALDAV_USERNAME!.trim()}:${process.env.CALDAV_PASSWORD!.trim()}`
  ).toString("base64");

  const resp = await safeConnectorFetch(parsed.toString(), {
    method: "PROPFIND",
    headers: {
      Authorization: `Basic ${auth}`,
      Depth: "1",
      "Content-Type": "application/xml; charset=utf-8",
    },
    body: `<?xml version="1.0" encoding="utf-8" ?>
<d:propfind xmlns:d="DAV:">
  <d:prop>
    <d:displayname />
    <d:resourcetype />
  </d:prop>
</d:propfind>`,
  });

  if (!resp.ok && resp.status !== 207) {
    throw new Error(`CalDAV PROPFIND a răspuns cu HTTP ${resp.status}.`);
  }

  const xml = await resp.text();
  const names = Array.from(xml.matchAll(/<(?:[a-z0-9_-]+:)?displayname[^>]*>([^<]+)<\/(?:[a-z0-9_-]+:)?displayname>/gi))
    .map((m) => m[1]!.trim())
    .filter(Boolean)
    .slice(0, 12);

  return {
    host: parsed.hostname,
    davCapabilities: resp.headers.get("dav") || "CalDAV RFC 4791",
    itemsDetected: names.length,
    previewTitles: names,
  };
}

export function getOpenStandardsStatus() {
  return {
    offlineIcsVcfReady: true,
    caldav: apConnectorUniversal.getConnectorView("caldav"),
    smtpImap: apConnectorUniversal.getConnectorView("smtp_imap"),
  };
}
