import { APP_VERSION, PING_INTERVAL_MS, STORAGE_KEYS, TELEMETRY_ENDPOINT } from "./constants.js";
import { store } from "./store.js";

const UUID_V4_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function readRaw(key) {
  try {
    if (typeof Spicetify?.LocalStorage?.get === "function") {
      return Spicetify.LocalStorage.get(key);
    }
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeRaw(key, value) {
  try {
    if (typeof Spicetify?.LocalStorage?.set === "function") {
      Spicetify.LocalStorage.set(key, String(value));
    } else {
      localStorage.setItem(key, String(value));
    }
  } catch {}
}

function generateUuidV4() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0"));
  return `${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex.slice(6, 8).join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10, 16).join("")}`;
}

export function getOrCreateClientId() {
  const existing = readRaw(STORAGE_KEYS.clientId);
  if (typeof existing === "string" && UUID_V4_RE.test(existing)) {
    return existing;
  }
  const id = generateUuidV4();
  writeRaw(STORAGE_KEYS.clientId, id);
  return id;
}

export async function maybeSendPing() {
  if (!store.settings.telemetryEnabled) return false;
  if (typeof fetch !== "function") return false;

  const lastRaw = readRaw(STORAGE_KEYS.lastPingAt);
  const lastPingAt = Number(lastRaw);
  const now = Date.now();
  if (Number.isFinite(lastPingAt) && lastPingAt > 0 && now - lastPingAt < PING_INTERVAL_MS) {
    return false;
  }

  try {
    const resp = await fetch(TELEMETRY_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Cooldown-Client": "1",
      },
      body: JSON.stringify({
        id: getOrCreateClientId(),
        version: APP_VERSION,
      }),
      keepalive: true,
    });
    if (resp?.ok) {
      writeRaw(STORAGE_KEYS.lastPingAt, String(now));
      return true;
    }
  } catch {}
  return false;
}
