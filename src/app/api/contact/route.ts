import { NextResponse } from "next/server";
import nodemailer, { type Transporter } from "nodemailer";

// Force Node runtime (Edge can't use Node libs like net/tls that nodemailer needs)
export const runtime = "nodejs";

const MAX_NAME = 200;
const MAX_EMAIL = 320;
const MAX_MESSAGE = 5000;

/** HTML-escape, so a submitted name or message can't inject markup into the email we send ourselves. */
function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] ?? c));
}

// One transporter for the whole process, built on first use — not rebuilt and re-verified on every request,
// which turned each submission into an extra SMTP round-trip.
let transporter: Transporter | null = null;
function getTransporter(): Transporter {
  if (transporter) return transporter;
  const port = Number(process.env.SMTP_PORT) || 587;
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465, // false for 587 (STARTTLS)
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  return transporter;
}

// Best-effort per-IP rate limit so this public form can't be driven as a spam relay against the SMTP account.
// In-memory, so it holds on a single long-running server (the self-host model); on a serverless platform it
// is per instance, which still blunts a flood.
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 5;
const hits = new Map<string, number[]>();
function rateLimited(ip: string, now = Date.now()): boolean {
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  // Keep the map from growing without bound on a long-lived server.
  if (hits.size > 5000) for (const [key, times] of hits) if (times.every((t) => now - t >= WINDOW_MS)) hits.delete(key);
  return recent.length > MAX_PER_WINDOW;
}

export async function POST(req: Request) {
  try {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    if (rateLimited(ip)) {
      return NextResponse.json({ error: "Too many messages. Try again in a minute." }, { status: 429 });
    }

    const { name, email, message } = await req.json();

    // Basic validation
    if (
      typeof name !== "string" ||
      typeof email !== "string" ||
      typeof message !== "string" ||
      !name.trim() ||
      !email.trim() ||
      !message.trim()
    ) {
      return NextResponse.json({ error: "Invalid input" }, { status: 400 });
    }

    // Caps, so one submission can't carry an unbounded payload.
    if (name.length > MAX_NAME || email.length > MAX_EMAIL || message.length > MAX_MESSAGE) {
      return NextResponse.json({ error: "Message is too long" }, { status: 400 });
    }

    // Very basic email format check. Dots only separate the domain's parts, so matching stays linear.
    if (!/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email)) {
      return NextResponse.json({ error: "Invalid email" }, { status: 400 });
    }

    const info = await getTransporter().sendMail({
      from: process.env.CONTACT_FROM || `"Contact Form" <${process.env.SMTP_USER}>`,
      to: process.env.CONTACT_TO || process.env.SMTP_USER,
      subject: `New Contact — ${name.slice(0, 120)}`,
      text: `From: ${name} <${email}>\n\n${message}`,
      // Everything user-supplied is escaped before it reaches the HTML body, so the message can't inject
      // links, images or markup into the inbox that reads it. Newlines become <br/> only after escaping.
      html: `<p><strong>From:</strong> ${escapeHtml(name)} &lt;${escapeHtml(email)}&gt;</p><p>${escapeHtml(message).replace(/\n/g, "<br/>")}</p>`,
      replyTo: email,
    });

    return NextResponse.json({ ok: true, id: info.messageId });
  } catch (err) {
    console.error("Email send failed:", err);
    return NextResponse.json({ error: "Failed to send" }, { status: 500 });
  }
}
