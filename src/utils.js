import { DAY_MS, HOUR_MS, MIN_MS } from "./constants.js";

export function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function notify(message, isError = false) {
  try {
    Spicetify.showNotification(message, Boolean(isError));
  } catch {
    try {
      Spicetify.showNotification(message);
    } catch {}
  }
}

export function sanitizeImageUrl(raw) {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("spotify:image:")) {
    const id = trimmed.slice("spotify:image:".length);
    if (/^[a-zA-Z0-9]+$/.test(id)) {
      return `https://i.scdn.co/image/${id}`;
    }
    return "";
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    return "";
  }
  return "";
}

export function formatRemaining(ms) {
  if (ms < MIN_MS) return "< 1m";
  if (ms < HOUR_MS) {
    return `${Math.floor(ms / MIN_MS)}m`;
  }
  if (ms < DAY_MS) {
    const h = Math.floor(ms / HOUR_MS);
    const m = Math.floor((ms % HOUR_MS) / MIN_MS);
    return m === 0 ? `${h}h` : `${h}h ${m}m`;
  }
  const d = Math.floor(ms / DAY_MS);
  const h = Math.floor((ms % DAY_MS) / HOUR_MS);
  return h === 0 ? `${d}d` : `${d}d ${h}h`;
}

export function formatDurationLabel(ms) {
  if (ms % DAY_MS === 0) {
    const d = ms / DAY_MS;
    return d === 1 ? "1 day" : `${d} days`;
  }
  if (ms % HOUR_MS === 0) {
    const h = ms / HOUR_MS;
    return h === 1 ? "1 hour" : `${h} hours`;
  }
  if (ms >= DAY_MS) {
    const d = Math.floor(ms / DAY_MS);
    const h = Math.round((ms % DAY_MS) / HOUR_MS);
    if (h === 0) return d === 1 ? "1 day" : `${d} days`;
    return `${d}d ${h}h`;
  }
  if (ms >= HOUR_MS) {
    const h = Math.floor(ms / HOUR_MS);
    const m = Math.round((ms % HOUR_MS) / MIN_MS);
    if (m === 0) return h === 1 ? "1 hour" : `${h} hours`;
    return `${h}h ${m}m`;
  }
  const m = Math.max(1, Math.round(ms / MIN_MS));
  return m === 1 ? "1 minute" : `${m} minutes`;
}

export function toLocalDateTimeInputValue(ms) {
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, "0");
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}`
  );
}

export function calcProgressPercent(entry, now) {
  const total = Math.max(1, entry.durationMs || entry.until - entry.createdAt);
  const elapsed = Math.max(0, now - entry.createdAt);
  return Math.min(100, Math.max(0, (elapsed / total) * 100));
}
