import {
  DAY_MS,
  DEFAULT_SETTINGS,
  DEFAULT_STATS,
  MIN_MS,
  STORAGE_KEYS,
} from "./constants.js";
import { fallbackName, isTrackUri, parseUriType } from "./uri.js";
import { clampNumber, sanitizeImageUrl } from "./utils.js";

export const store = {
  entries: {},
  settings: { ...DEFAULT_SETTINGS },
  streaks: {},
  stats: { ...DEFAULT_STATS },
};

const changeListeners = new Set();

export function onStateChange(fn) {
  changeListeners.add(fn);
  return () => changeListeners.delete(fn);
}

export function emitChange() {
  for (const fn of changeListeners) {
    fn();
  }
}

export function readStorage(key, fallback) {
  try {
    const raw =
      typeof Spicetify?.LocalStorage?.get === "function"
        ? Spicetify.LocalStorage.get(key)
        : localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : fallback;
  } catch (err) {
    console.error("[Cooldown] Failed to read storage:", err);
    return fallback;
  }
}

export function writeStorage(key, value) {
  try {
    const serialized = JSON.stringify(value);
    if (typeof Spicetify?.LocalStorage?.set === "function") {
      Spicetify.LocalStorage.set(key, serialized);
    } else {
      localStorage.setItem(key, serialized);
    }
    return true;
  } catch (err) {
    console.error("[Cooldown] Failed to write storage:", err);
    return false;
  }
}

export function normalizeSettings(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const rawDuration = Number(src.defaultDurationMs);
  return {
    defaultDurationMs:
      Number.isFinite(rawDuration) && rawDuration >= MIN_MS
        ? Math.min(365 * DAY_MS, Math.round(rawDuration))
        : DEFAULT_SETTINGS.defaultDurationMs,
    skipImmediately:
      typeof src.skipImmediately === "boolean"
        ? src.skipImmediately
        : DEFAULT_SETTINGS.skipImmediately,
    showSkipToast:
      typeof src.showSkipToast === "boolean"
        ? src.showSkipToast
        : DEFAULT_SETTINGS.showSkipToast,
    autoCooldownEnabled:
      typeof src.autoCooldownEnabled === "boolean"
        ? src.autoCooldownEnabled
        : DEFAULT_SETTINGS.autoCooldownEnabled,
    skipThresholdSec: clampNumber(
      src.skipThresholdSec,
      5,
      60,
      DEFAULT_SETTINGS.skipThresholdSec
    ),
    skipLimit: clampNumber(src.skipLimit, 2, 10, DEFAULT_SETTINGS.skipLimit),
    autoCooldownDays: clampNumber(
      src.autoCooldownDays,
      1,
      365,
      DEFAULT_SETTINGS.autoCooldownDays
    ),
    skipWindowHours: clampNumber(
      src.skipWindowHours,
      1,
      720,
      DEFAULT_SETTINGS.skipWindowHours
    ),
    respectArtists:
      typeof src.respectArtists === "boolean"
        ? src.respectArtists
        : DEFAULT_SETTINGS.respectArtists,
    maxConsecutiveSkips: clampNumber(
      src.maxConsecutiveSkips,
      5,
      100,
      DEFAULT_SETTINGS.maxConsecutiveSkips
    ),
    telemetryEnabled:
      typeof src.telemetryEnabled === "boolean"
        ? src.telemetryEnabled
        : DEFAULT_SETTINGS.telemetryEnabled,
  };
}

export function normalizeStats(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  return {
    totalSkipsSaved:
      Number.isFinite(Number(src.totalSkipsSaved)) &&
      Number(src.totalSkipsSaved) >= 0
        ? Math.floor(Number(src.totalSkipsSaved))
        : 0,
    lastAutoUri: typeof src.lastAutoUri === "string" ? src.lastAutoUri : "",
  };
}

export function normalizeEntry(uriKey, raw) {
  if (!raw || typeof raw !== "object") return null;
  const uri = typeof raw.uri === "string" ? raw.uri : uriKey;
  const inferredType = parseUriType(uri);
  const type =
    raw.type === "track" || raw.type === "artist" ? raw.type : inferredType;
  if (!type || !inferredType) return null;

  const until = Number(raw.until);
  if (!Number.isFinite(until) || until <= 0) return null;

  const createdAt = Number(raw.createdAt);
  const safeCreatedAt =
    Number.isFinite(createdAt) && createdAt > 0 ? createdAt : Date.now();
  const durationMs = Number(raw.durationMs);
  const safeDurationMs =
    Number.isFinite(durationMs) && durationMs > 0
      ? durationMs
      : Math.max(MIN_MS, until - safeCreatedAt);

  return {
    uri,
    type,
    name:
      typeof raw.name === "string" && raw.name.trim()
        ? raw.name.trim()
        : fallbackName(uri, type),
    subtitle:
      type === "artist"
        ? ""
        : typeof raw.subtitle === "string"
          ? raw.subtitle.trim()
          : "",
    image: sanitizeImageUrl(raw.image),
    createdAt: safeCreatedAt,
    until,
    durationMs: safeDurationMs,
    reason: raw.reason === "auto" ? "auto" : "manual",
    skipCountAtTrigger:
      Number.isFinite(Number(raw.skipCountAtTrigger)) &&
      Number(raw.skipCountAtTrigger) >= 0
        ? Math.floor(Number(raw.skipCountAtTrigger))
        : 0,
  };
}

export function normalizeEntriesMap(raw) {
  const out = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [key, value] of Object.entries(raw)) {
    const entry = normalizeEntry(key, value);
    if (entry) out[entry.uri] = entry;
  }
  return out;
}

export function normalizeStreaksMap(raw) {
  const out = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [uri, value] of Object.entries(raw)) {
    if (!isTrackUri(uri) || !value || typeof value !== "object") continue;
    const count = Number(value.count);
    const lastSkipAt = Number(value.lastSkipAt);
    if (
      Number.isFinite(count) &&
      count > 0 &&
      Number.isFinite(lastSkipAt) &&
      lastSkipAt > 0
    ) {
      out[uri] = { count: Math.floor(count), lastSkipAt };
    }
  }
  return out;
}

export function loadState() {
  store.entries = normalizeEntriesMap(readStorage(STORAGE_KEYS.entries, {}));
  store.settings = normalizeSettings(readStorage(STORAGE_KEYS.settings, {}));
  store.streaks = normalizeStreaksMap(readStorage(STORAGE_KEYS.streaks, {}));
  store.stats = normalizeStats(readStorage(STORAGE_KEYS.stats, {}));
}

export function saveEntries() {
  return writeStorage(STORAGE_KEYS.entries, store.entries);
}

export function saveSettings() {
  return writeStorage(STORAGE_KEYS.settings, store.settings);
}

export function saveStreaks() {
  return writeStorage(STORAGE_KEYS.streaks, store.streaks);
}

export function saveStats() {
  return writeStorage(STORAGE_KEYS.stats, store.stats);
}

export function purgeExpired(silent = false) {
  const now = Date.now();
  let purged = 0;
  for (const [uri, entry] of Object.entries(store.entries)) {
    if (now >= entry.until) {
      delete store.entries[uri];
      purged += 1;
    }
  }
  if (purged > 0) {
    if (store.stats.lastAutoUri && !store.entries[store.stats.lastAutoUri]) {
      store.stats.lastAutoUri = "";
      saveStats();
    }
    saveEntries();
    if (!silent) emitChange();
  }
  return purged;
}

export function isActivelySnoozed(uri) {
  const entry = store.entries[uri];
  if (!entry) return false;
  if (Date.now() >= entry.until) {
    delete store.entries[uri];
    saveEntries();
    emitChange();
    return false;
  }
  return true;
}

export function findActiveSnoozeForTrack(track) {
  if (!track) return null;
  const now = Date.now();
  const direct = store.entries[track.uri];
  if (direct && now < direct.until) {
    return { entry: direct, matchedBy: "track" };
  }
  if (store.settings.respectArtists && Array.isArray(track.artistUris)) {
    for (const artistUri of track.artistUris) {
      const artistEntry = store.entries[artistUri];
      if (artistEntry && now < artistEntry.until) {
        return { entry: artistEntry, matchedBy: "artist" };
      }
    }
  }
  return null;
}

export function validateBackupPayload(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { ok: false, error: "Backup file must contain a JSON object." };
  }
  const rawEntries = payload.entries;
  if (!rawEntries || typeof rawEntries !== "object" || Array.isArray(rawEntries)) {
    return {
      ok: false,
      error: 'Missing or invalid "entries" map in backup file.',
    };
  }

  const parsedEntries = {};
  let invalidCount = 0;
  for (const [key, val] of Object.entries(rawEntries)) {
    const normalized = normalizeEntry(key, val);
    if (normalized) {
      parsedEntries[normalized.uri] = normalized;
    } else {
      invalidCount += 1;
    }
  }

  if (
    Object.keys(rawEntries).length > 0 &&
    invalidCount === Object.keys(rawEntries).length
  ) {
    return {
      ok: false,
      error: "No valid snooze entries were found in this backup.",
    };
  }

  return {
    ok: true,
    data: {
      entries: parsedEntries,
      settings:
        payload.settings && typeof payload.settings === "object"
          ? normalizeSettings(payload.settings)
          : null,
      stats:
        payload.stats && typeof payload.stats === "object"
          ? normalizeStats(payload.stats)
          : null,
      streaks:
        payload.streaks && typeof payload.streaks === "object"
          ? normalizeStreaksMap(payload.streaks)
          : null,
      invalidCount,
    },
  };
}

export function downloadBackupFile() {
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    entries: store.entries,
    settings: store.settings,
    stats: store.stats,
    streaks: store.streaks,
  };
  const dateStamp = new Date().toISOString().slice(0, 10);
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `cooldown-backup-${dateStamp}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
