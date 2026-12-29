(() => {
  // src/constants.js
  var APP_VERSION = "1.1.0";
  var TELEMETRY_ENDPOINT = "https://cooldown.bedinski.com/api/ping";
  var STORAGE_KEYS = {
    entries: "cooldown:v1:entries",
    settings: "cooldown:v1:settings",
    streaks: "cooldown:v1:streaks",
    stats: "cooldown:v1:stats",
    clientId: "cooldown:v1:clientId",
    lastPingAt: "cooldown:v1:lastPingAt"
  };
  var DAY_MS = 864e5;
  var HOUR_MS = 36e5;
  var MIN_MS = 6e4;
  var PING_INTERVAL_MS = DAY_MS;
  var PRESETS = [
    { label: "1 hour", ms: HOUR_MS },
    { label: "24 hours", ms: DAY_MS },
    { label: "3 days", ms: 3 * DAY_MS },
    { label: "7 days", ms: 7 * DAY_MS },
    { label: "14 days", ms: 14 * DAY_MS },
    { label: "30 days", ms: 30 * DAY_MS }
  ];
  var DEFAULT_SETTINGS = {
    defaultDurationMs: 7 * DAY_MS,
    skipImmediately: true,
    showSkipToast: true,
    autoCooldownEnabled: true,
    skipThresholdSec: 15,
    skipLimit: 3,
    autoCooldownDays: 7,
    skipWindowHours: 48,
    respectArtists: true,
    maxConsecutiveSkips: 25,
    telemetryEnabled: true
  };
  var DEFAULT_STATS = {
    totalSkipsSaved: 0,
    lastAutoUri: ""
  };
  var MOON_ICON = '<svg role="img" viewBox="0 0 16 16" width="16" height="16" fill="none" style="fill:none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" shape-rendering="geometricPrecision" aria-hidden="true"><path stroke-width="1.5" d="M7.5 2.75a5.75 5.75 0 1 0 5.65 6.9 4.55 4.55 0 0 1-5.65-6.9Z"/><path stroke-width="1.35" d="M10.25 2h4.25l-4.25 4.25h4.25"/></svg>';
  var FALLBACK_TRACK_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/></svg>';
  var FALLBACK_ARTIST_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8.5" r="3.5"/><path d="M5 19.5c1.5-3.4 4.1-5 7-5s5.5 1.6 7 5"/></svg>';
  var SEARCH_SVG = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5 14 14"/></svg>';

  // src/uri.js
  function parseUriType(uri) {
    if (typeof uri !== "string" || !uri) return null;
    if (uri.startsWith("spotify:ad:") || uri.startsWith("spotify:episode:")) {
      return null;
    }
    if (Spicetify?.URI?.fromString && Spicetify?.URI?.Type) {
      try {
        const parsed = Spicetify.URI.fromString(uri);
        if (parsed) {
          if (parsed.type === Spicetify.URI.Type.TRACK || Spicetify.URI.Type.LOCAL_TRACK && parsed.type === Spicetify.URI.Type.LOCAL_TRACK || parsed.type === "local") {
            return "track";
          }
          if (parsed.type === Spicetify.URI.Type.ARTIST) {
            return "artist";
          }
          return null;
        }
      } catch {
      }
    }
    if (uri.startsWith("spotify:track:") || uri.startsWith("spotify:local:")) {
      return "track";
    }
    if (uri.startsWith("spotify:artist:")) {
      return "artist";
    }
    return null;
  }
  function isTrackUri(uri) {
    return parseUriType(uri) === "track";
  }
  function isArtistUri(uri) {
    return parseUriType(uri) === "artist";
  }
  function shortId(uri) {
    const parts = String(uri || "").split(":");
    const id = parts[parts.length - 1] || "";
    return id.length > 8 ? id.slice(0, 8) : id || "unknown";
  }
  function decodeLocalPart(part) {
    try {
      return decodeURIComponent(String(part || "").replace(/\+/g, " "));
    } catch {
      return String(part || "");
    }
  }
  function parseLocalTrackUri(uri) {
    const parts = String(uri || "").split(":");
    if (parts.length < 5) return { name: "", subtitle: "", durationMs: 0 };
    const artist = decodeLocalPart(parts[2]);
    const track = decodeLocalPart(parts[4]);
    const durationSec = Number(parts[5]);
    return {
      name: track || "",
      subtitle: artist || "",
      durationMs: Number.isFinite(durationSec) && durationSec > 0 ? Math.round(durationSec * 1e3) : 0
    };
  }
  function fallbackName(uri, type) {
    if (typeof uri === "string" && uri.startsWith("spotify:local:")) {
      const local = parseLocalTrackUri(uri);
      if (local.name) return local.name;
    }
    return type === "artist" ? `Artist ${shortId(uri)}` : `Track ${shortId(uri)}`;
  }
  function isPlaceholderName(name, uri) {
    if (!name) return true;
    const id = shortId(uri);
    return name === `Track ${id}` || name === `Artist ${id}`;
  }
  function areSnoozableUris(uris) {
    return Array.isArray(uris) && uris.length > 0 && uris.every((uri) => parseUriType(uri) !== null);
  }

  // src/utils.js
  function clampNumber(value, min, max, fallback) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.round(n)));
  }
  function escapeHtml(str) {
    return String(str ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function notify(message, isError = false) {
    try {
      Spicetify.showNotification(message, Boolean(isError));
    } catch {
      try {
        Spicetify.showNotification(message);
      } catch {
      }
    }
  }
  function sanitizeImageUrl(raw) {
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
  function formatRemaining(ms) {
    if (ms < MIN_MS) return "< 1m";
    if (ms < HOUR_MS) {
      return `${Math.floor(ms / MIN_MS)}m`;
    }
    if (ms < DAY_MS) {
      const h2 = Math.floor(ms / HOUR_MS);
      const m = Math.floor(ms % HOUR_MS / MIN_MS);
      return m === 0 ? `${h2}h` : `${h2}h ${m}m`;
    }
    const d = Math.floor(ms / DAY_MS);
    const h = Math.floor(ms % DAY_MS / HOUR_MS);
    return h === 0 ? `${d}d` : `${d}d ${h}h`;
  }
  function formatDurationLabel(ms) {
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
      const h = Math.round(ms % DAY_MS / HOUR_MS);
      if (h === 0) return d === 1 ? "1 day" : `${d} days`;
      return `${d}d ${h}h`;
    }
    if (ms >= HOUR_MS) {
      const h = Math.floor(ms / HOUR_MS);
      const m2 = Math.round(ms % HOUR_MS / MIN_MS);
      if (m2 === 0) return h === 1 ? "1 hour" : `${h} hours`;
      return `${h}h ${m2}m`;
    }
    const m = Math.max(1, Math.round(ms / MIN_MS));
    return m === 1 ? "1 minute" : `${m} minutes`;
  }
  function toLocalDateTimeInputValue(ms) {
    const d = new Date(ms);
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  function calcProgressPercent(entry, now) {
    const total = Math.max(1, entry.durationMs || entry.until - entry.createdAt);
    const elapsed = Math.max(0, now - entry.createdAt);
    return Math.min(100, Math.max(0, elapsed / total * 100));
  }

  // src/store.js
  var store = {
    entries: {},
    settings: { ...DEFAULT_SETTINGS },
    streaks: {},
    stats: { ...DEFAULT_STATS }
  };
  var changeListeners = /* @__PURE__ */ new Set();
  function onStateChange(fn) {
    changeListeners.add(fn);
    return () => changeListeners.delete(fn);
  }
  function emitChange() {
    for (const fn of changeListeners) {
      fn();
    }
  }
  function readStorage(key, fallback) {
    try {
      const raw = typeof Spicetify?.LocalStorage?.get === "function" ? Spicetify.LocalStorage.get(key) : localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : fallback;
    } catch (err) {
      console.error("[Cooldown] Failed to read storage:", err);
      return fallback;
    }
  }
  function writeStorage(key, value) {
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
  function normalizeSettings(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    const rawDuration = Number(src.defaultDurationMs);
    return {
      defaultDurationMs: Number.isFinite(rawDuration) && rawDuration >= MIN_MS ? Math.min(365 * DAY_MS, Math.round(rawDuration)) : DEFAULT_SETTINGS.defaultDurationMs,
      skipImmediately: typeof src.skipImmediately === "boolean" ? src.skipImmediately : DEFAULT_SETTINGS.skipImmediately,
      showSkipToast: typeof src.showSkipToast === "boolean" ? src.showSkipToast : DEFAULT_SETTINGS.showSkipToast,
      autoCooldownEnabled: typeof src.autoCooldownEnabled === "boolean" ? src.autoCooldownEnabled : DEFAULT_SETTINGS.autoCooldownEnabled,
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
      respectArtists: typeof src.respectArtists === "boolean" ? src.respectArtists : DEFAULT_SETTINGS.respectArtists,
      maxConsecutiveSkips: clampNumber(
        src.maxConsecutiveSkips,
        5,
        100,
        DEFAULT_SETTINGS.maxConsecutiveSkips
      ),
      telemetryEnabled: typeof src.telemetryEnabled === "boolean" ? src.telemetryEnabled : DEFAULT_SETTINGS.telemetryEnabled
    };
  }
  function normalizeStats(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    return {
      totalSkipsSaved: Number.isFinite(Number(src.totalSkipsSaved)) && Number(src.totalSkipsSaved) >= 0 ? Math.floor(Number(src.totalSkipsSaved)) : 0,
      lastAutoUri: typeof src.lastAutoUri === "string" ? src.lastAutoUri : ""
    };
  }
  function normalizeEntry(uriKey, raw) {
    if (!raw || typeof raw !== "object") return null;
    const uri = typeof raw.uri === "string" ? raw.uri : uriKey;
    const inferredType = parseUriType(uri);
    const type = raw.type === "track" || raw.type === "artist" ? raw.type : inferredType;
    if (!type || !inferredType) return null;
    const until = Number(raw.until);
    if (!Number.isFinite(until) || until <= 0) return null;
    const createdAt = Number(raw.createdAt);
    const safeCreatedAt = Number.isFinite(createdAt) && createdAt > 0 ? createdAt : Date.now();
    const durationMs = Number(raw.durationMs);
    const safeDurationMs = Number.isFinite(durationMs) && durationMs > 0 ? durationMs : Math.max(MIN_MS, until - safeCreatedAt);
    return {
      uri,
      type,
      name: typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : fallbackName(uri, type),
      subtitle: type === "artist" ? "" : typeof raw.subtitle === "string" ? raw.subtitle.trim() : "",
      image: sanitizeImageUrl(raw.image),
      createdAt: safeCreatedAt,
      until,
      durationMs: safeDurationMs,
      reason: raw.reason === "auto" ? "auto" : "manual",
      skipCountAtTrigger: Number.isFinite(Number(raw.skipCountAtTrigger)) && Number(raw.skipCountAtTrigger) >= 0 ? Math.floor(Number(raw.skipCountAtTrigger)) : 0
    };
  }
  function normalizeEntriesMap(raw) {
    const out = {};
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
    for (const [key, value] of Object.entries(raw)) {
      const entry = normalizeEntry(key, value);
      if (entry) out[entry.uri] = entry;
    }
    return out;
  }
  function normalizeStreaksMap(raw) {
    const out = {};
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
    for (const [uri, value] of Object.entries(raw)) {
      if (!isTrackUri(uri) || !value || typeof value !== "object") continue;
      const count = Number(value.count);
      const lastSkipAt = Number(value.lastSkipAt);
      if (Number.isFinite(count) && count > 0 && Number.isFinite(lastSkipAt) && lastSkipAt > 0) {
        out[uri] = { count: Math.floor(count), lastSkipAt };
      }
    }
    return out;
  }
  function loadState() {
    store.entries = normalizeEntriesMap(readStorage(STORAGE_KEYS.entries, {}));
    store.settings = normalizeSettings(readStorage(STORAGE_KEYS.settings, {}));
    store.streaks = normalizeStreaksMap(readStorage(STORAGE_KEYS.streaks, {}));
    store.stats = normalizeStats(readStorage(STORAGE_KEYS.stats, {}));
  }
  function saveEntries() {
    return writeStorage(STORAGE_KEYS.entries, store.entries);
  }
  function saveSettings() {
    return writeStorage(STORAGE_KEYS.settings, store.settings);
  }
  function saveStreaks() {
    return writeStorage(STORAGE_KEYS.streaks, store.streaks);
  }
  function saveStats() {
    return writeStorage(STORAGE_KEYS.stats, store.stats);
  }
  function purgeExpired(silent = false) {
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
  function isActivelySnoozed(uri) {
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
  function findActiveSnoozeForTrack(track) {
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
  function validateBackupPayload(payload) {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return { ok: false, error: "Backup file must contain a JSON object." };
    }
    const rawEntries = payload.entries;
    if (!rawEntries || typeof rawEntries !== "object" || Array.isArray(rawEntries)) {
      return {
        ok: false,
        error: 'Missing or invalid "entries" map in backup file.'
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
    if (Object.keys(rawEntries).length > 0 && invalidCount === Object.keys(rawEntries).length) {
      return {
        ok: false,
        error: "No valid snooze entries were found in this backup."
      };
    }
    return {
      ok: true,
      data: {
        entries: parsedEntries,
        settings: payload.settings && typeof payload.settings === "object" ? normalizeSettings(payload.settings) : null,
        stats: payload.stats && typeof payload.stats === "object" ? normalizeStats(payload.stats) : null,
        streaks: payload.streaks && typeof payload.streaks === "object" ? normalizeStreaksMap(payload.streaks) : null,
        invalidCount
      }
    };
  }
  function downloadBackupFile() {
    const payload = {
      version: 1,
      exportedAt: (/* @__PURE__ */ new Date()).toISOString(),
      entries: store.entries,
      settings: store.settings,
      stats: store.stats,
      streaks: store.streaks
    };
    const dateStamp = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json"
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `cooldown-backup-${dateStamp}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1e3);
  }

  // src/metadata.js
  var backfillInFlight = false;
  function pickImage(item) {
    if (!item || typeof item !== "object") return "";
    const candidates = [];
    if (Array.isArray(item.album?.images)) {
      for (const img of item.album.images) candidates.push(img?.url);
    }
    if (Array.isArray(item.images)) {
      for (const img of item.images) candidates.push(img?.url);
    }
    const meta = item.metadata || {};
    candidates.push(
      meta.image_large_url,
      meta.image_url,
      meta.image_small_url,
      meta.image_xlarge_url
    );
    for (const c of candidates) {
      const clean = sanitizeImageUrl(c);
      if (clean) return clean;
    }
    return "";
  }
  function extractArtistUris(item) {
    const set = /* @__PURE__ */ new Set();
    if (!item || typeof item !== "object") return [];
    if (Array.isArray(item.artists)) {
      for (const artist of item.artists) {
        if (artist?.uri && isArtistUri(artist.uri)) {
          set.add(artist.uri);
        }
      }
    }
    const meta = item.metadata;
    if (meta && typeof meta === "object") {
      if (typeof meta.artist_uri === "string" && isArtistUri(meta.artist_uri)) {
        set.add(meta.artist_uri);
      }
      for (const [key, value] of Object.entries(meta)) {
        if (/^artist_uri(?:_\d+|:\d+)?$/.test(key) && typeof value === "string" && isArtistUri(value)) {
          set.add(value);
        }
      }
    }
    return Array.from(set);
  }
  function extractArtistNames(item) {
    if (!item || typeof item !== "object") return "";
    if (Array.isArray(item.artists) && item.artists.length > 0) {
      const names = item.artists.map((a) => typeof a?.name === "string" ? a.name.trim() : "").filter(Boolean);
      if (names.length > 0) return names.join(", ");
    }
    const meta = item.metadata || {};
    if (typeof meta.artist_name === "string" && meta.artist_name.trim()) {
      const names = [meta.artist_name.trim()];
      for (const [key, value] of Object.entries(meta)) {
        if (/^artist_name(?:_\d+|:\d+)?$/.test(key) && typeof value === "string" && value.trim() && !names.includes(value.trim())) {
          names.push(value.trim());
        }
      }
      return names.join(", ");
    }
    return "";
  }
  function extractTrackInfo(playerData) {
    const item = playerData?.item;
    if (!item || typeof item.uri !== "string") return null;
    if (item.type === "ad" || item.metadata?.is_advertisement === "true" || item.uri.startsWith("spotify:ad:")) {
      return null;
    }
    if (!isTrackUri(item.uri)) return null;
    const artistUris = extractArtistUris(item);
    const localInfo = item.uri.startsWith("spotify:local:") ? parseLocalTrackUri(item.uri) : null;
    const rawDuration = item.duration?.milliseconds ?? item.metadata?.duration ?? (typeof Spicetify?.Player?.getDuration === "function" ? Spicetify.Player.getDuration() : 0);
    const durationNum = Number(rawDuration);
    const durationMs = Number.isFinite(durationNum) && durationNum > 0 ? Math.round(durationNum) : localInfo?.durationMs || 0;
    const name = typeof item.name === "string" && item.name.trim() || typeof item.metadata?.title === "string" && item.metadata.title.trim() || localInfo?.name || fallbackName(item.uri, "track");
    const subtitle = extractArtistNames(item) || localInfo?.subtitle || "";
    const image = pickImage(item);
    const artistMap = {};
    if (Array.isArray(item.artists)) {
      for (const a of item.artists) {
        if (a?.uri && typeof a?.name === "string" && a.name.trim()) {
          artistMap[a.uri] = a.name.trim();
        }
      }
    }
    return {
      uri: item.uri,
      uid: typeof item.uid === "string" ? item.uid : "",
      name,
      subtitle,
      artistUris,
      artistMap,
      image,
      durationMs
    };
  }
  function hydrateEntryFromTrack(track) {
    if (!track) return;
    let changed = false;
    const trackEntry = store.entries[track.uri];
    if (trackEntry) {
      if (isPlaceholderName(trackEntry.name, track.uri) && track.name) {
        trackEntry.name = track.name;
        changed = true;
      }
      if (!trackEntry.subtitle && track.subtitle) {
        trackEntry.subtitle = track.subtitle;
        changed = true;
      }
      if (!trackEntry.image && track.image) {
        trackEntry.image = track.image;
        changed = true;
      }
    }
    for (const artistUri of track.artistUris) {
      const artistEntry = store.entries[artistUri];
      if (!artistEntry) continue;
      const artistName = track.artistMap[artistUri];
      if (isPlaceholderName(artistEntry.name, artistUri) && artistName) {
        artistEntry.name = artistName;
        changed = true;
      }
    }
    if (changed) {
      saveEntries();
      emitChange();
    }
  }
  function collectQueueMetadata() {
    const map = {};
    const queue = Spicetify?.Queue;
    if (!queue) return map;
    const buckets = [];
    if (queue.track) buckets.push(queue.track);
    if (Array.isArray(queue.nextTracks)) buckets.push(...queue.nextTracks);
    if (Array.isArray(queue.prevTracks)) buckets.push(...queue.prevTracks);
    for (const entry of buckets) {
      const item = entry?.contextTrack || entry;
      const uri = item?.uri;
      if (typeof uri !== "string" || !uri) continue;
      if (isTrackUri(uri) && !map[uri]) {
        const name = typeof item.metadata?.title === "string" && item.metadata.title.trim() || typeof item.name === "string" && item.name.trim() || "";
        if (name && !isPlaceholderName(name, uri)) {
          map[uri] = {
            uri,
            type: "track",
            name,
            subtitle: extractArtistNames(item),
            image: pickImage(item)
          };
        }
      }
      if (Array.isArray(item.artists)) {
        for (const a of item.artists) {
          if (a?.uri && isArtistUri(a.uri) && a.name?.trim() && !map[a.uri]) {
            map[a.uri] = {
              uri: a.uri,
              type: "artist",
              name: a.name.trim(),
              subtitle: "",
              image: ""
            };
          }
        }
      }
      const meta = item.metadata;
      if (meta && typeof meta === "object") {
        if (meta.artist_uri && isArtistUri(meta.artist_uri) && meta.artist_name?.trim() && !map[meta.artist_uri]) {
          map[meta.artist_uri] = {
            uri: meta.artist_uri,
            type: "artist",
            name: meta.artist_name.trim(),
            subtitle: "",
            image: ""
          };
        }
        for (const [key, value] of Object.entries(meta)) {
          const m = key.match(/^artist_uri(_\d+|:\d+)$/);
          if (!m || typeof value !== "string" || !isArtistUri(value) || map[value]) continue;
          const nameKey = `artist_name${m[1]}`;
          const artistName = typeof meta[nameKey] === "string" ? meta[nameKey].trim() : "";
          if (artistName) {
            map[value] = {
              uri: value,
              type: "artist",
              name: artistName,
              subtitle: "",
              image: ""
            };
          }
        }
      }
    }
    return map;
  }
  function parseGraphQLTrack(res, uri) {
    const union = res?.data?.trackUnion;
    if (!union || !union.name) return null;
    const artistNames = [];
    const pushItems = (items) => {
      if (!Array.isArray(items)) return;
      for (const a of items) {
        const name = (a?.profile?.name || a?.name || "").trim();
        if (name && !artistNames.includes(name)) artistNames.push(name);
      }
    };
    pushItems(union.firstArtist?.items);
    pushItems(union.otherArtists?.items);
    pushItems(union.artists?.items);
    const image = sanitizeImageUrl(
      union.albumOfTrack?.coverArt?.sources?.[0]?.url || union.album?.coverArt?.sources?.[0]?.url || ""
    );
    return {
      uri,
      type: "track",
      name: String(union.name).trim(),
      subtitle: artistNames.join(", "),
      image
    };
  }
  function parseGraphQLArtist(res, uri) {
    const union = res?.data?.artistUnion;
    const name = (union?.profile?.name || union?.name || "").trim();
    if (!name) return null;
    const image = sanitizeImageUrl(
      union.visuals?.avatarImage?.sources?.[0]?.url || ""
    );
    return {
      uri,
      type: "artist",
      name,
      subtitle: "",
      image
    };
  }
  async function resolveViaGraphQL(target) {
    const gqlRequest = Spicetify?.GraphQL?.Request;
    const defs = Spicetify?.GraphQL?.Definitions;
    if (typeof gqlRequest !== "function" || !defs) return null;
    try {
      if (target.type === "track" && defs.getTrack) {
        const res = await gqlRequest.call(Spicetify.GraphQL, defs.getTrack, {
          uri: target.uri
        });
        return parseGraphQLTrack(res, target.uri);
      }
      if (target.type === "artist") {
        const def = defs.queryArtistOverview || defs.queryArtistMinimal;
        if (!def) return null;
        const res = await gqlRequest.call(Spicetify.GraphQL, def, {
          uri: target.uri,
          locale: ""
        });
        return parseGraphQLArtist(res, target.uri);
      }
    } catch (error) {
      console.error("[Cooldown] GraphQL metadata request failed:", error);
    }
    return null;
  }
  async function resolveViaCosmos(target) {
    const cosmosGet = Spicetify?.CosmosAsync?.get;
    if (typeof cosmosGet !== "function") return null;
    if (target.type === "track") {
      try {
        const item = await cosmosGet.call(
          Spicetify.CosmosAsync,
          `https://api.spotify.com/v1/tracks/${target.id}`
        );
        if (item?.name) {
          return {
            uri: target.uri,
            type: "track",
            name: item.name,
            subtitle: Array.isArray(item.artists) ? item.artists.map((a) => a.name).filter(Boolean).join(", ") : "",
            image: pickImage(item)
          };
        }
      } catch (error) {
        console.error("[Cooldown] Metadata request failed:", error);
      }
      return null;
    }
    try {
      const item = await cosmosGet.call(
        Spicetify.CosmosAsync,
        `https://api.spotify.com/v1/artists/${target.id}`
      );
      if (item?.name) {
        return {
          uri: target.uri,
          type: "artist",
          name: item.name,
          subtitle: "",
          image: pickImage(item)
        };
      }
    } catch (error) {
      console.error("[Cooldown] Metadata request failed:", error);
    }
    try {
      const desktop = await cosmosGet.call(
        Spicetify.CosmosAsync,
        `hm://artist/v1/${target.id}/desktop?format=json`
      );
      const info = desktop?.info;
      if (info?.name) {
        return {
          uri: target.uri,
          type: "artist",
          name: info.name,
          subtitle: "",
          image: sanitizeImageUrl(
            info.portraits?.[0]?.uri || info.portraits?.[0]?.url || ""
          )
        };
      }
    } catch (error) {
      console.error("[Cooldown] Metadata request failed:", error);
    }
    return null;
  }
  async function resolveViaOEmbed(target) {
    if (typeof fetch !== "function") return null;
    const spotifyUrl = `https://open.spotify.com/${target.type}/${target.id}`;
    const endpoint = `https://open.spotify.com/oembed?url=${encodeURIComponent(spotifyUrl)}`;
    try {
      const resp = await fetch(endpoint);
      if (!resp.ok) return null;
      const data = await resp.json();
      const title = typeof data?.title === "string" ? data.title.trim() : "";
      if (!title) return null;
      return {
        uri: target.uri,
        type: target.type,
        name: title,
        subtitle: "",
        image: sanitizeImageUrl(data?.thumbnail_url || "")
      };
    } catch (error) {
      console.error("[Cooldown] oEmbed metadata request failed:", error);
      return null;
    }
  }
  async function resolveMetadataBatch(uris) {
    const result = {};
    const current = extractTrackInfo(Spicetify.Player?.data);
    const queueMap = collectQueueMetadata();
    const unresolved = [];
    for (const uri of uris) {
      const type = parseUriType(uri);
      if (!type) continue;
      if (current && current.uri === uri) {
        result[uri] = {
          uri,
          type: "track",
          name: current.name,
          subtitle: current.subtitle,
          image: current.image
        };
        continue;
      }
      if (current && type === "artist" && current.artistMap[uri]) {
        result[uri] = {
          uri,
          type: "artist",
          name: current.artistMap[uri],
          subtitle: "",
          image: ""
        };
        continue;
      }
      if (queueMap[uri]) {
        result[uri] = { ...queueMap[uri] };
        continue;
      }
      const existing = store.entries[uri];
      if (existing && !isPlaceholderName(existing.name, uri)) {
        result[uri] = {
          uri,
          type: existing.type,
          name: existing.name,
          subtitle: existing.subtitle,
          image: existing.image
        };
        continue;
      }
      if (uri.startsWith("spotify:local:")) {
        const local = parseLocalTrackUri(uri);
        result[uri] = {
          uri,
          type: "track",
          name: local.name || fallbackName(uri, "track"),
          subtitle: local.subtitle,
          image: ""
        };
        continue;
      }
      result[uri] = {
        uri,
        type,
        name: fallbackName(uri, type),
        subtitle: "",
        image: ""
      };
      const id = uri.split(":")[2];
      if (id) {
        unresolved.push({ uri, type, id });
      }
    }
    for (const target of unresolved) {
      let resolved = await resolveViaGraphQL(target);
      if (!resolved) {
        resolved = await resolveViaCosmos(target);
      }
      if (!resolved) {
        resolved = await resolveViaOEmbed(target);
      }
      if (resolved) {
        result[target.uri] = {
          uri: target.uri,
          type: target.type,
          name: resolved.name || result[target.uri].name,
          subtitle: target.type === "artist" ? "" : resolved.subtitle || "",
          image: resolved.image || ""
        };
      }
    }
    return result;
  }
  async function backfillPlaceholderEntries() {
    if (backfillInFlight) return 0;
    const now = Date.now();
    const candidates = Object.values(store.entries).filter((entry) => now < entry.until && isPlaceholderName(entry.name, entry.uri)).map((entry) => entry.uri);
    if (candidates.length === 0) return 0;
    backfillInFlight = true;
    let updated = 0;
    try {
      const resolved = await resolveMetadataBatch(candidates);
      for (const uri of candidates) {
        const entry = store.entries[uri];
        const meta = resolved[uri];
        if (!entry || !meta) continue;
        let changed = false;
        if (meta.name && !isPlaceholderName(meta.name, uri) && entry.name !== meta.name) {
          entry.name = meta.name;
          changed = true;
        }
        if (entry.type !== "artist" && !entry.subtitle && meta.subtitle) {
          entry.subtitle = meta.subtitle;
          changed = true;
        }
        if (!entry.image && meta.image) {
          entry.image = meta.image;
          changed = true;
        }
        if (changed) updated += 1;
      }
      if (updated > 0) {
        saveEntries();
        emitChange();
      }
    } finally {
      backfillInFlight = false;
    }
    return updated;
  }

  // src/player.js
  var lastTrack = null;
  var trackInstanceSeq = 0;
  var consecutiveAutoSkips = 0;
  var consecutiveResetTimer = null;
  var lastSongChangeKey = "";
  var lastSongChangeAt = 0;
  function clearConsecutiveResetTimer() {
    if (consecutiveResetTimer !== null) {
      clearTimeout(consecutiveResetTimer);
      consecutiveResetTimer = null;
    }
  }
  function markCurrentAutoSkipped(uri) {
    if (lastTrack && lastTrack.uri === uri) {
      lastTrack.wasAutoSkipped = true;
    }
  }
  function evaluatePreviousTrack(prev) {
    if (!prev || prev.evaluated) return;
    prev.evaluated = true;
    if (!store.settings.autoCooldownEnabled || prev.wasAutoSkipped) return;
    if (!isTrackUri(prev.uri) || isActivelySnoozed(prev.uri)) return;
    const playedMs = Math.max(prev.progressMs || 0, prev.maxProgressMs || 0);
    const thresholdMs = store.settings.skipThresholdSec * 1e3;
    if (prev.durationMs > 0 && prev.durationMs < thresholdMs + 5e3) {
      return;
    }
    if (prev.durationMs > 0 && playedMs >= prev.durationMs * 0.5) {
      if (store.streaks[prev.uri]) {
        delete store.streaks[prev.uri];
        saveStreaks();
      }
      return;
    }
    if (playedMs <= 0 || playedMs > thresholdMs) {
      return;
    }
    const now = Date.now();
    const windowMs = store.settings.skipWindowHours * HOUR_MS;
    const existing = store.streaks[prev.uri];
    const baseCount = existing && now - existing.lastSkipAt <= windowMs ? existing.count : 0;
    const nextCount = baseCount + 1;
    if (nextCount >= store.settings.skipLimit) {
      delete store.streaks[prev.uri];
      saveStreaks();
      const durationMs = store.settings.autoCooldownDays * DAY_MS;
      store.entries[prev.uri] = {
        uri: prev.uri,
        type: "track",
        name: prev.name || fallbackName(prev.uri, "track"),
        subtitle: prev.subtitle || "",
        image: sanitizeImageUrl(prev.image),
        createdAt: now,
        until: now + durationMs,
        durationMs,
        reason: "auto",
        skipCountAtTrigger: nextCount
      };
      store.stats.lastAutoUri = prev.uri;
      saveEntries();
      saveStats();
      emitChange();
      notify(
        `Auto-snoozed "${prev.name}" for ${formatDurationLabel(durationMs)} (${nextCount} early skips)`
      );
      return;
    }
    store.streaks[prev.uri] = { count: nextCount, lastSkipAt: now };
    saveStreaks();
  }
  function handleProgress() {
    if (!lastTrack) return;
    const currentUri = Spicetify.Player?.data?.item?.uri;
    if (!currentUri || currentUri !== lastTrack.uri) return;
    const pos = Number(Spicetify.Player.getProgress?.());
    if (!Number.isFinite(pos) || pos < 0) return;
    lastTrack.progressMs = pos;
    if (pos > lastTrack.maxProgressMs) {
      lastTrack.maxProgressMs = pos;
    }
    if (lastTrack.durationMs <= 0) {
      const dur = Number(Spicetify.Player.getDuration?.());
      if (Number.isFinite(dur) && dur > 0) {
        lastTrack.durationMs = Math.round(dur);
      }
    }
    if (!lastTrack.wasAutoSkipped && pos > 3e3) {
      consecutiveAutoSkips = 0;
      clearConsecutiveResetTimer();
    }
  }
  function handlePlayPause() {
    if (typeof Spicetify.Player?.isPlaying === "function" && !Spicetify.Player.isPlaying()) {
      consecutiveAutoSkips = 0;
      clearConsecutiveResetTimer();
    }
  }
  function handleSongChange() {
    const current = extractTrackInfo(Spicetify.Player?.data);
    const now = Date.now();
    const key = current ? `${current.uri}|${current.uid}` : "";
    if (key && key === lastSongChangeKey && now - lastSongChangeAt < 500) {
      return;
    }
    lastSongChangeKey = key;
    lastSongChangeAt = now;
    clearConsecutiveResetTimer();
    const prev = lastTrack;
    evaluatePreviousTrack(prev);
    purgeExpired();
    if (!current) {
      lastTrack = null;
      return;
    }
    hydrateEntryFromTrack(current);
    trackInstanceSeq += 1;
    lastTrack = {
      instanceId: trackInstanceSeq,
      uri: current.uri,
      name: current.name,
      subtitle: current.subtitle,
      artistUris: current.artistUris,
      image: current.image,
      durationMs: current.durationMs,
      progressMs: 0,
      maxProgressMs: 0,
      startedAt: now,
      wasAutoSkipped: false,
      evaluated: false
    };
    const match = findActiveSnoozeForTrack(current);
    if (!match) {
      consecutiveResetTimer = setTimeout(() => {
        consecutiveAutoSkips = 0;
        consecutiveResetTimer = null;
      }, 3e3);
      return;
    }
    lastTrack.wasAutoSkipped = true;
    consecutiveAutoSkips += 1;
    if (consecutiveAutoSkips >= store.settings.maxConsecutiveSkips) {
      consecutiveAutoSkips = 0;
      if (typeof Spicetify.Player?.pause === "function") {
        Spicetify.Player.pause();
      }
      notify(
        "Cooldown paused playback: too many consecutive snoozed tracks.",
        true
      );
      return;
    }
    store.stats.totalSkipsSaved += 1;
    saveStats();
    emitChange();
    if (store.settings.showSkipToast) {
      const left = formatRemaining(Math.max(0, match.entry.until - now));
      const detail = match.matchedBy === "artist" ? `artist "${match.entry.name}" snoozed` : "snoozed";
      notify(`Skipped "${current.name}" \u2014 ${detail} (${left} left)`);
    }
    if (typeof Spicetify.Player?.next === "function") {
      Spicetify.Player.next();
    }
  }
  function initPlayer() {
    const initial = extractTrackInfo(Spicetify.Player?.data);
    if (initial) {
      trackInstanceSeq += 1;
      lastTrack = {
        instanceId: trackInstanceSeq,
        uri: initial.uri,
        name: initial.name,
        subtitle: initial.subtitle,
        artistUris: initial.artistUris,
        image: initial.image,
        durationMs: initial.durationMs,
        progressMs: 0,
        maxProgressMs: 0,
        startedAt: Date.now(),
        wasAutoSkipped: false,
        evaluated: false
      };
    }
    Spicetify.Player.addEventListener("songchange", handleSongChange);
    Spicetify.Player.addEventListener("onprogress", handleProgress);
    Spicetify.Player.addEventListener("onplaypause", handlePlayPause);
  }

  // src/snooze.js
  var markCurrentAutoSkipped2 = () => {
  };
  function setAutoSkipMarker(fn) {
    markCurrentAutoSkipped2 = typeof fn === "function" ? fn : () => {
    };
  }
  function summarizeSnoozeToast(addedList, durationMs) {
    const durationLabel = formatDurationLabel(durationMs);
    if (addedList.length === 1) {
      return `Snoozed "${addedList[0].name}" for ${durationLabel}`;
    }
    const allTracks = addedList.every((e) => e.type === "track");
    const allArtists = addedList.every((e) => e.type === "artist");
    const noun = allTracks ? "tracks" : allArtists ? "artists" : "items";
    return `Snoozed ${addedList.length} ${noun} for ${durationLabel}`;
  }
  function maybeSkipCurrentAfterSnooze(snoozedUriSet) {
    if (!store.settings.skipImmediately) return;
    const current = extractTrackInfo(Spicetify.Player?.data);
    if (!current) return;
    const trackHit = snoozedUriSet.has(current.uri);
    const artistHit = store.settings.respectArtists && current.artistUris.some((uri) => snoozedUriSet.has(uri));
    if (trackHit || artistHit) {
      markCurrentAutoSkipped2(current.uri);
      if (typeof Spicetify.Player?.next === "function") {
        Spicetify.Player.next();
      }
    }
  }
  async function snoozeUris(rawUris, durationMs, options = {}) {
    const uniqueUris = Array.from(
      new Set(
        (Array.isArray(rawUris) ? rawUris : []).filter((u) => parseUriType(u))
      )
    );
    if (uniqueUris.length === 0) return [];
    const safeDurationMs = Math.max(MIN_MS, Math.round(Number(durationMs) || 0));
    const reason = options.reason === "auto" ? "auto" : "manual";
    const skipCountAtTrigger = reason === "auto" ? Math.max(0, Number(options.skipCountAtTrigger) || 0) : 0;
    const metadata = await resolveMetadataBatch(uniqueUris);
    const now = Date.now();
    const added = [];
    let streakChanged = false;
    for (const uri of uniqueUris) {
      const meta = metadata[uri];
      if (!meta) continue;
      const entry = {
        uri,
        type: meta.type,
        name: meta.name,
        subtitle: meta.type === "artist" ? "" : meta.subtitle,
        image: meta.image,
        createdAt: now,
        until: now + safeDurationMs,
        durationMs: safeDurationMs,
        reason,
        skipCountAtTrigger
      };
      store.entries[uri] = entry;
      added.push(entry);
      if (meta.type === "track" && store.streaks[uri]) {
        delete store.streaks[uri];
        streakChanged = true;
      }
    }
    if (added.length === 0) return [];
    saveEntries();
    if (streakChanged) saveStreaks();
    emitChange();
    if (!options.silent) {
      notify(summarizeSnoozeToast(added, safeDurationMs));
    }
    if (options.skipIfPlaying !== false) {
      maybeSkipCurrentAfterSnooze(new Set(added.map((e) => e.uri)));
    }
    return added;
  }
  function unsnoozeUri(uri, showToast = false) {
    const entry = store.entries[uri];
    if (!entry) return false;
    delete store.entries[uri];
    if (store.stats.lastAutoUri === uri) {
      store.stats.lastAutoUri = "";
      saveStats();
    }
    saveEntries();
    emitChange();
    if (showToast) {
      notify(`Un-snoozed "${entry.name}"`);
    }
    return true;
  }
  function extendSnooze(uri, extraMs) {
    const entry = store.entries[uri];
    if (!entry) return false;
    const base = Math.max(Date.now(), entry.until);
    entry.until = base + extraMs;
    entry.durationMs = Math.max(entry.durationMs, entry.until - entry.createdAt);
    saveEntries();
    emitChange();
    return true;
  }
  function quickSnoozeCurrent() {
    const current = extractTrackInfo(Spicetify.Player?.data);
    if (!current) {
      notify("No playable track is currently active", true);
      return;
    }
    snoozeUris([current.uri], store.settings.defaultDurationMs, {
      reason: "manual"
    });
  }

  // src/telemetry.js
  var UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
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
    } catch {
    }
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
    bytes[6] = bytes[6] & 15 | 64;
    bytes[8] = bytes[8] & 63 | 128;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0"));
    return `${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex.slice(6, 8).join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10, 16).join("")}`;
  }
  function getOrCreateClientId() {
    const existing = readRaw(STORAGE_KEYS.clientId);
    if (typeof existing === "string" && UUID_V4_RE.test(existing)) {
      return existing;
    }
    const id = generateUuidV4();
    writeRaw(STORAGE_KEYS.clientId, id);
    return id;
  }
  async function maybeSendPing() {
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
          "X-Cooldown-Client": "1"
        },
        body: JSON.stringify({
          id: getOrCreateClientId(),
          version: APP_VERSION
        }),
        keepalive: true
      });
      if (resp?.ok) {
        writeRaw(STORAGE_KEYS.lastPingAt, String(now));
        return true;
      }
    } catch {
    }
    return false;
  }

  // src/styles.css
  var styles_default = '.cd-root {\n  display: flex;\n  flex-direction: column;\n  gap: 14px;\n  color: var(--spice-text, #fff);\n  font-family: inherit;\n  font-size: 13px;\n  min-height: 360px;\n  max-height: min(64vh, 560px);\n  box-sizing: border-box;\n}\n.cd-root *,\n.cd-root *::before,\n.cd-root *::after {\n  box-sizing: border-box;\n}\n.cd-topbar {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 12px;\n  border-bottom: 1px solid rgba(var(--spice-rgb-text, 255,255,255), 0.12);\n  padding-bottom: 10px;\n  flex-wrap: wrap;\n  flex-shrink: 0;\n}\n.cd-tabs {\n  display: flex;\n  gap: 6px;\n  flex-wrap: wrap;\n}\n.cd-tab {\n  appearance: none;\n  border: 0;\n  background: transparent;\n  color: var(--spice-subtext, #b3b3b3);\n  font: inherit;\n  font-weight: 600;\n  padding: 7px 12px;\n  border-radius: 6px;\n  cursor: pointer;\n  transition: background 120ms ease, color 120ms ease;\n}\n.cd-tab:hover {\n  color: var(--spice-text, #fff);\n  background: rgba(var(--spice-rgb-text, 255,255,255), 0.08);\n}\n.cd-tab.is-active {\n  color: var(--spice-text, #fff);\n  background: var(--spice-tab-active, rgba(var(--spice-rgb-text, 255,255,255), 0.16));\n}\n.cd-btn {\n  appearance: none;\n  border: 1px solid rgba(var(--spice-rgb-text, 255,255,255), 0.16);\n  background: transparent;\n  color: var(--spice-text, #fff);\n  font: inherit;\n  font-weight: 600;\n  font-size: 12px;\n  padding: 6px 12px;\n  border-radius: 999px;\n  cursor: pointer;\n  transition: background 120ms ease, border-color 120ms ease, opacity 120ms ease;\n  white-space: nowrap;\n}\n.cd-btn:hover {\n  background: rgba(var(--spice-rgb-text, 255,255,255), 0.1);\n  border-color: rgba(var(--spice-rgb-text, 255,255,255), 0.28);\n}\n.cd-btn:disabled {\n  opacity: 0.45;\n  cursor: not-allowed;\n}\n.cd-btn-primary {\n  background: var(--spice-button, #1db954);\n  border-color: transparent;\n  color: var(--spice-main, #000);\n}\n.cd-btn-primary:hover {\n  background: var(--spice-button-active, #1ed760);\n  border-color: transparent;\n}\n.cd-btn-danger {\n  color: var(--spice-notification-error, #e22134);\n  border-color: rgba(var(--spice-rgb-notification-error, 226, 33, 52), 0.4);\n}\n.cd-btn-danger:hover {\n  background: rgba(var(--spice-rgb-notification-error, 226, 33, 52), 0.14);\n  border-color: var(--spice-notification-error, #e22134);\n}\n.cd-btn-sm {\n  padding: 4px 10px;\n  font-size: 11px;\n}\n.cd-body {\n  display: flex;\n  flex-direction: column;\n  gap: 12px;\n  overflow-y: auto;\n  padding-right: 2px;\n  flex: 1;\n  min-height: 0;\n}\n.cd-stats {\n  display: grid;\n  grid-template-columns: repeat(3, minmax(0, 1fr));\n  gap: 10px;\n}\n.cd-stat-card {\n  background: var(--spice-card, rgba(var(--spice-rgb-text, 255,255,255), 0.06));\n  border: 1px solid rgba(var(--spice-rgb-text, 255,255,255), 0.08);\n  border-radius: 8px;\n  padding: 10px 12px;\n}\n.cd-stat-value {\n  font-size: 20px;\n  font-weight: 700;\n  line-height: 1.2;\n}\n.cd-stat-label {\n  font-size: 11px;\n  color: var(--spice-subtext, #b3b3b3);\n  margin-top: 2px;\n}\n.cd-undo-bar {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 10px;\n  padding: 8px 12px;\n  border-radius: 8px;\n  background: rgba(var(--spice-rgb-button, 29,185,84), 0.14);\n  border: 1px solid rgba(var(--spice-rgb-button, 29,185,84), 0.35);\n}\n.cd-undo-text {\n  min-width: 0;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n  font-size: 12px;\n}\n.cd-controls {\n  display: flex;\n  flex-direction: column;\n  gap: 8px;\n}\n.cd-controls-row {\n  display: flex;\n  align-items: center;\n  gap: 8px;\n  flex-wrap: wrap;\n}\n.cd-search-wrap {\n  position: relative;\n  flex: 1;\n  min-width: 180px;\n  display: flex;\n  align-items: center;\n}\n.cd-search-icon {\n  position: absolute;\n  left: 10px;\n  color: var(--spice-subtext, #b3b3b3);\n  display: inline-flex;\n  pointer-events: none;\n}\n.cd-input,\n.cd-select {\n  background: var(--spice-card, rgba(var(--spice-rgb-text, 255,255,255), 0.08));\n  border: 1px solid rgba(var(--spice-rgb-text, 255,255,255), 0.14);\n  color: var(--spice-text, #fff);\n  border-radius: 6px;\n  font: inherit;\n  font-size: 12px;\n  padding: 7px 10px;\n  outline: none;\n}\n.cd-input:focus,\n.cd-select:focus {\n  border-color: var(--spice-button, #1db954);\n}\n.cd-search-input {\n  width: 100%;\n  padding-left: 30px;\n}\n.cd-select option {\n  background: var(--spice-main, #121212);\n  color: var(--spice-text, #fff);\n}\n.cd-pills {\n  display: flex;\n  gap: 6px;\n  flex-wrap: wrap;\n}\n.cd-pill {\n  appearance: none;\n  border: 1px solid rgba(var(--spice-rgb-text, 255,255,255), 0.14);\n  background: transparent;\n  color: var(--spice-subtext, #b3b3b3);\n  font: inherit;\n  font-size: 11px;\n  font-weight: 600;\n  padding: 4px 10px;\n  border-radius: 999px;\n  cursor: pointer;\n}\n.cd-pill:hover {\n  color: var(--spice-text, #fff);\n}\n.cd-pill.is-active {\n  background: var(--spice-button, #1db954);\n  border-color: transparent;\n  color: var(--spice-main, #000);\n}\n.cd-list {\n  display: flex;\n  flex-direction: column;\n  gap: 8px;\n}\n.cd-row {\n  display: grid;\n  grid-template-columns: 44px minmax(0, 1fr) auto;\n  gap: 12px;\n  align-items: center;\n  padding: 9px 10px;\n  border-radius: 8px;\n  background: var(--spice-card, rgba(var(--spice-rgb-text, 255,255,255), 0.05));\n  border: 1px solid rgba(var(--spice-rgb-text, 255,255,255), 0.08);\n}\n.cd-art {\n  width: 44px;\n  height: 44px;\n  border-radius: 6px;\n  overflow: hidden;\n  background: rgba(var(--spice-rgb-text, 255,255,255), 0.08);\n  color: var(--spice-subtext, #b3b3b3);\n  display: flex;\n  align-items: center;\n  justify-content: center;\n}\n.cd-art.is-artist {\n  border-radius: 999px;\n}\n.cd-art img {\n  width: 100%;\n  height: 100%;\n  object-fit: cover;\n  display: block;\n}\n.cd-meta {\n  min-width: 0;\n  display: flex;\n  flex-direction: column;\n  gap: 3px;\n}\n.cd-title-line {\n  display: flex;\n  align-items: center;\n  gap: 6px;\n  min-width: 0;\n}\n.cd-title {\n  font-weight: 600;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n.cd-subtitle {\n  font-size: 12px;\n  color: var(--spice-subtext, #b3b3b3);\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n.cd-badge {\n  font-size: 10px;\n  font-weight: 700;\n  letter-spacing: 0.02em;\n  text-transform: uppercase;\n  padding: 2px 6px;\n  border-radius: 4px;\n  flex-shrink: 0;\n}\n.cd-badge-manual {\n  background: rgba(var(--spice-rgb-text, 255,255,255), 0.12);\n  color: var(--spice-text, #fff);\n}\n.cd-badge-auto {\n  background: rgba(var(--spice-rgb-button, 29,185,84), 0.2);\n  color: var(--spice-button-active, #1ed760);\n}\n.cd-progress-row {\n  display: flex;\n  align-items: center;\n  gap: 8px;\n  margin-top: 2px;\n}\n.cd-progress-track {\n  flex: 1;\n  height: 4px;\n  border-radius: 999px;\n  background: rgba(var(--spice-rgb-text, 255,255,255), 0.12);\n  overflow: hidden;\n}\n.cd-progress-fill {\n  height: 100%;\n  border-radius: 999px;\n  background: var(--spice-button, #1db954);\n}\n.cd-remaining {\n  font-size: 11px;\n  color: var(--spice-subtext, #b3b3b3);\n  white-space: nowrap;\n}\n.cd-actions {\n  display: flex;\n  align-items: center;\n  gap: 6px;\n}\n.cd-empty {\n  text-align: center;\n  padding: 36px 20px;\n  color: var(--spice-subtext, #b3b3b3);\n  background: var(--spice-card, rgba(var(--spice-rgb-text, 255,255,255), 0.04));\n  border: 1px dashed rgba(var(--spice-rgb-text, 255,255,255), 0.14);\n  border-radius: 8px;\n  display: flex;\n  flex-direction: column;\n  align-items: center;\n  gap: 10px;\n}\n.cd-empty-title {\n  color: var(--spice-text, #fff);\n  font-size: 15px;\n  font-weight: 600;\n}\n.cd-footer {\n  display: flex;\n  align-items: center;\n  justify-content: flex-end;\n  gap: 8px;\n  border-top: 1px solid rgba(var(--spice-rgb-text, 255,255,255), 0.1);\n  padding-top: 10px;\n  flex-wrap: wrap;\n  flex-shrink: 0;\n}\n.cd-confirm-group {\n  display: flex;\n  align-items: center;\n  gap: 6px;\n  font-size: 12px;\n  color: var(--spice-subtext, #b3b3b3);\n}\n.cd-settings-group {\n  display: flex;\n  flex-direction: column;\n  gap: 2px;\n  background: var(--spice-card, rgba(var(--spice-rgb-text, 255,255,255), 0.05));\n  border: 1px solid rgba(var(--spice-rgb-text, 255,255,255), 0.08);\n  border-radius: 8px;\n  padding: 4px 14px;\n}\n.cd-group-title {\n  font-size: 11px;\n  font-weight: 700;\n  text-transform: uppercase;\n  letter-spacing: 0.05em;\n  color: var(--spice-subtext, #b3b3b3);\n  margin: 4px 0 2px;\n}\n.cd-setting-row {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 16px;\n  padding: 10px 0;\n  border-bottom: 1px solid rgba(var(--spice-rgb-text, 255,255,255), 0.08);\n}\n.cd-setting-row:last-child {\n  border-bottom: 0;\n}\n.cd-setting-label {\n  font-weight: 600;\n  font-size: 13px;\n}\n.cd-setting-desc {\n  font-size: 11px;\n  color: var(--spice-subtext, #b3b3b3);\n  margin-top: 2px;\n}\n.cd-num-input {\n  width: 82px;\n  text-align: right;\n}\n.cd-switch {\n  position: relative;\n  width: 40px;\n  height: 22px;\n  flex-shrink: 0;\n  display: inline-block;\n}\n.cd-switch input {\n  opacity: 0;\n  width: 0;\n  height: 0;\n}\n.cd-switch-track {\n  position: absolute;\n  inset: 0;\n  border-radius: 999px;\n  background: rgba(var(--spice-rgb-text, 255,255,255), 0.22);\n  cursor: pointer;\n  transition: background 140ms ease;\n}\n.cd-switch-track::after {\n  content: "";\n  position: absolute;\n  width: 16px;\n  height: 16px;\n  left: 3px;\n  top: 3px;\n  border-radius: 50%;\n  background: #fff;\n  transition: transform 140ms ease;\n}\n.cd-switch input:checked + .cd-switch-track {\n  background: var(--spice-button, #1db954);\n}\n.cd-switch input:checked + .cd-switch-track::after {\n  transform: translateX(18px);\n}\n.cd-card {\n  background: var(--spice-card, rgba(var(--spice-rgb-text, 255,255,255), 0.05));\n  border: 1px solid rgba(var(--spice-rgb-text, 255,255,255), 0.08);\n  border-radius: 8px;\n  padding: 14px;\n  display: flex;\n  flex-direction: column;\n  gap: 10px;\n}\n.cd-card-title {\n  font-size: 14px;\n  font-weight: 700;\n}\n.cd-card-desc {\n  font-size: 12px;\n  color: var(--spice-subtext, #b3b3b3);\n}\n.cd-status {\n  font-size: 12px;\n  padding: 8px 10px;\n  border-radius: 6px;\n}\n.cd-status-ok {\n  background: rgba(var(--spice-rgb-button, 29,185,84), 0.16);\n  color: var(--spice-button-active, #1ed760);\n}\n.cd-status-err {\n  background: rgba(var(--spice-rgb-notification-error, 226, 33, 52), 0.16);\n  color: var(--spice-notification-error, #e22134);\n}\n.cd-custom-form {\n  display: flex;\n  flex-direction: column;\n  gap: 12px;\n  color: var(--spice-text, #fff);\n  font-size: 13px;\n}\n.cd-mode-toggle {\n  display: flex;\n  gap: 6px;\n}\n.cd-field-row {\n  display: flex;\n  gap: 8px;\n  align-items: center;\n}\n.cd-error {\n  font-size: 12px;\n  color: var(--spice-notification-error, #e22134);\n  min-height: 16px;\n}\n.cd-modal-actions {\n  display: flex;\n  justify-content: flex-end;\n  gap: 8px;\n}\n@media (max-width: 600px) {\n  .cd-stats {\n    grid-template-columns: 1fr;\n  }\n  .cd-row {\n    grid-template-columns: 40px minmax(0, 1fr);\n  }\n  .cd-actions {\n    grid-column: 1 / -1;\n    justify-content: flex-end;\n  }\n}\n';

  // src/ui/styles.js
  function injectStyles() {
    if (document.getElementById("cooldown-styles")) return;
    const style = document.createElement("style");
    style.id = "cooldown-styles";
    style.textContent = styles_default;
    document.head.appendChild(style);
  }

  // src/ui/customModal.js
  function openCustomSnoozeModal(uris) {
    if (!Spicetify.PopupModal?.display) return;
    injectStyles();
    const targets = (Array.isArray(uris) ? uris : []).filter((u) => parseUriType(u));
    if (targets.length === 0) return;
    let mode = "duration";
    const container = document.createElement("div");
    container.className = "cd-custom-form";
    container.addEventListener("click", (event) => event.stopPropagation());
    container.addEventListener("mousedown", (event) => event.stopPropagation());
    const countLabel = targets.length === 1 ? "Choose how long to snooze this item." : `Choose how long to snooze ${targets.length} selected items.`;
    container.innerHTML = `<div>${escapeHtml(countLabel)}</div><div class="cd-mode-toggle"><button type="button" class="cd-pill is-active" data-mode="duration">Duration</button><button type="button" class="cd-pill" data-mode="date">Until date</button></div><div class="cd-field-row" data-panel="duration"><input type="number" class="cd-input" data-field="amount" min="1" max="9999" value="12" style="width:96px"><select class="cd-select" data-field="unit" style="flex:1"><option value="${MIN_MS}">Minutes</option><option value="${HOUR_MS}" selected>Hours</option><option value="${DAY_MS}">Days</option></select></div><div class="cd-field-row" data-panel="date" style="display:none"><input type="datetime-local" class="cd-input" data-field="until" value="${escapeHtml(
      toLocalDateTimeInputValue(Date.now() + DAY_MS)
    )}" style="flex:1"></div><div class="cd-error" data-role="error"></div><div class="cd-modal-actions"><button type="button" class="cd-btn" data-action="cancel">Cancel</button><button type="button" class="cd-btn cd-btn-primary" data-action="submit">Snooze</button></div>`;
    const errorEl = container.querySelector('[data-role="error"]');
    const durationPanel = container.querySelector('[data-panel="duration"]');
    const datePanel = container.querySelector('[data-panel="date"]');
    const modeBtns = container.querySelectorAll("[data-mode]");
    modeBtns.forEach((btn) => {
      btn.addEventListener("click", (event) => {
        event.stopPropagation();
        mode = btn.getAttribute("data-mode") || "duration";
        modeBtns.forEach(
          (b) => b.classList.toggle("is-active", b.getAttribute("data-mode") === mode)
        );
        durationPanel.style.display = mode === "duration" ? "flex" : "none";
        datePanel.style.display = mode === "date" ? "flex" : "none";
        errorEl.textContent = "";
      });
    });
    container.querySelector('[data-action="cancel"]').addEventListener("click", () => Spicetify.PopupModal?.hide?.());
    container.querySelector('[data-action="submit"]').addEventListener("click", () => {
      let durationMs = 0;
      if (mode === "duration") {
        const amount = Number(container.querySelector('[data-field="amount"]').value);
        const unit = Number(container.querySelector('[data-field="unit"]').value);
        if (!Number.isFinite(amount) || amount <= 0) {
          errorEl.textContent = "Enter a duration greater than 0.";
          return;
        }
        durationMs = Math.round(amount * unit);
        if (durationMs > 365 * DAY_MS * 5) {
          errorEl.textContent = "Duration cannot exceed 5 years.";
          return;
        }
      } else {
        const rawDate = container.querySelector('[data-field="until"]').value;
        const targetTime = Date.parse(rawDate);
        if (!Number.isFinite(targetTime)) {
          errorEl.textContent = "Pick a valid date and time.";
          return;
        }
        durationMs = targetTime - Date.now();
        if (durationMs < MIN_MS) {
          errorEl.textContent = "Choose a time at least 1 minute in the future.";
          return;
        }
      }
      Spicetify.PopupModal?.hide?.();
      snoozeUris(targets, durationMs, { reason: "manual" });
    });
    Spicetify.PopupModal.display({
      title: "Custom Snooze",
      content: container,
      isLarge: false
    });
  }

  // src/ui/dashboard.js
  var activeModalCleanup = null;
  var activeDashboardRefresh = null;
  function teardownActiveModal() {
    if (typeof activeModalCleanup === "function") {
      const cleanup = activeModalCleanup;
      activeModalCleanup = null;
      cleanup();
    }
    activeDashboardRefresh = null;
  }
  function refreshDashboard() {
    if (typeof activeDashboardRefresh === "function") {
      activeDashboardRefresh();
    }
  }
  function openDashboard() {
    if (!Spicetify.PopupModal?.display) return;
    teardownActiveModal();
    injectStyles();
    purgeExpired();
    let searchDebounceTimer = null;
    const state = {
      tab: "snoozed",
      search: "",
      filter: "all",
      sort: "expiring",
      confirmAction: null,
      importMode: "merge",
      backupStatus: null
    };
    const root = document.createElement("div");
    root.className = "cd-root";
    root.addEventListener("click", (event) => event.stopPropagation());
    root.addEventListener("mousedown", (event) => event.stopPropagation());
    const topbar = document.createElement("div");
    topbar.className = "cd-topbar";
    topbar.innerHTML = '<div class="cd-tabs"><button type="button" class="cd-tab is-active" data-tab="snoozed">Snoozed</button><button type="button" class="cd-tab" data-tab="settings">Settings</button><button type="button" class="cd-tab" data-tab="backup">Backup &amp; Data</button></div><button type="button" class="cd-btn cd-btn-primary" data-action="snooze-current">Snooze Current</button>';
    const body = document.createElement("div");
    body.className = "cd-body";
    const footer = document.createElement("div");
    footer.className = "cd-footer";
    root.appendChild(topbar);
    root.appendChild(body);
    root.appendChild(footer);
    function setActiveTabUI() {
      topbar.querySelectorAll("[data-tab]").forEach((btn) => {
        btn.classList.toggle("is-active", btn.getAttribute("data-tab") === state.tab);
      });
    }
    function updateLiveCountdowns() {
      if (!root.isConnected) {
        teardownActiveModal();
        return;
      }
      const expired = purgeExpired();
      if (state.tab !== "snoozed") return;
      if (expired > 0) {
        render();
        return;
      }
      const now = Date.now();
      body.querySelectorAll("[data-entry-uri]").forEach((row) => {
        const uri = row.getAttribute("data-entry-uri");
        const entry = store.entries[uri];
        if (!entry) return;
        const leftEl = row.querySelector('[data-role="remaining"]');
        const barEl = row.querySelector('[data-role="progress"]');
        if (leftEl) {
          leftEl.textContent = `${formatRemaining(Math.max(0, entry.until - now))} left`;
        }
        if (barEl) {
          barEl.style.width = `${calcProgressPercent(entry, now).toFixed(1)}%`;
        }
      });
    }
    function attachImageFallbacks(container) {
      container.querySelectorAll("img[data-fallback-type]").forEach((img) => {
        img.addEventListener("error", () => {
          const parent = img.parentElement;
          if (!parent) return;
          const kind = img.getAttribute("data-fallback-type");
          parent.innerHTML = kind === "artist" ? FALLBACK_ARTIST_SVG : FALLBACK_TRACK_SVG;
        });
      });
    }
    function getFilteredEntries() {
      const now = Date.now();
      const query = state.search.trim().toLowerCase();
      let list = Object.values(store.entries).filter((entry) => now < entry.until);
      if (state.filter === "tracks") list = list.filter((e) => e.type === "track");
      else if (state.filter === "artists") list = list.filter((e) => e.type === "artist");
      else if (state.filter === "auto") list = list.filter((e) => e.reason === "auto");
      else if (state.filter === "manual") list = list.filter((e) => e.reason === "manual");
      if (query) {
        list = list.filter(
          (e) => e.name.toLowerCase().includes(query) || e.subtitle.toLowerCase().includes(query)
        );
      }
      if (state.sort === "recent") {
        list.sort((a, b) => b.createdAt - a.createdAt);
      } else if (state.sort === "name") {
        list.sort((a, b) => a.name.localeCompare(b.name));
      } else {
        list.sort((a, b) => a.until - b.until);
      }
      return list;
    }
    function renderSnoozedTab() {
      const now = Date.now();
      const allActive = Object.values(store.entries).filter((e) => now < e.until);
      const trackCount = allActive.filter((e) => e.type === "track").length;
      const artistCount = allActive.filter((e) => e.type === "artist").length;
      const lastAutoEntry = store.stats.lastAutoUri && store.entries[store.stats.lastAutoUri]?.reason === "auto" ? store.entries[store.stats.lastAutoUri] : null;
      const filtered = getFilteredEntries();
      let html = `<div class="cd-stats"><div class="cd-stat-card"><div class="cd-stat-value">${trackCount}</div><div class="cd-stat-label">Snoozed tracks</div></div><div class="cd-stat-card"><div class="cd-stat-value">${artistCount}</div><div class="cd-stat-label">Snoozed artists</div></div><div class="cd-stat-card"><div class="cd-stat-value">${store.stats.totalSkipsSaved}</div><div class="cd-stat-label">Skips saved</div></div></div>`;
      if (lastAutoEntry) {
        html += `<div class="cd-undo-bar"><div class="cd-undo-text">Last auto-cooldown: <strong>${escapeHtml(
          lastAutoEntry.name
        )}</strong></div><button type="button" class="cd-btn cd-btn-sm" data-action="undo-last-auto" data-uri="${escapeHtml(
          lastAutoEntry.uri
        )}">Undo</button></div>`;
      }
      html += `<div class="cd-controls"><div class="cd-controls-row"><div class="cd-search-wrap"><span class="cd-search-icon">${SEARCH_SVG}</span><input type="search" class="cd-input cd-search-input" data-role="search" placeholder="Search tracks or artists..." value="${escapeHtml(
        state.search
      )}"></div><select class="cd-select" data-role="sort" aria-label="Sort snoozed items"><option value="expiring"${state.sort === "expiring" ? " selected" : ""}>Expiring Soon</option><option value="recent"${state.sort === "recent" ? " selected" : ""}>Recently Added</option><option value="name"${state.sort === "name" ? " selected" : ""}>Name</option></select></div><div class="cd-pills">` + [
        ["all", "All"],
        ["tracks", "Tracks"],
        ["artists", "Artists"],
        ["auto", "Auto-Cooldown"],
        ["manual", "Manual"]
      ].map(
        ([id, label]) => `<button type="button" class="cd-pill${state.filter === id ? " is-active" : ""}" data-filter="${id}">${label}</button>`
      ).join("") + "</div></div>";
      if (allActive.length === 0) {
        html += '<div class="cd-empty"><div class="cd-empty-title">Nothing on cooldown right now</div><div>Right-click any track or artist to snooze it, or right-click the Cooldown playbar button to quick-snooze what is playing.</div><button type="button" class="cd-btn cd-btn-primary" data-action="snooze-current-empty">Snooze current track</button></div>';
      } else if (filtered.length === 0) {
        html += '<div class="cd-empty"><div class="cd-empty-title">No matching items</div><div>Try adjusting your search or filter.</div><button type="button" class="cd-btn" data-action="clear-filters">Clear filters</button></div>';
      } else {
        html += '<div class="cd-list">';
        for (const entry of filtered) {
          const safeUri = escapeHtml(entry.uri);
          const safeName = escapeHtml(entry.name);
          const safeSub = entry.type === "artist" ? "Artist" : escapeHtml(entry.subtitle || "Track");
          const safeImg = sanitizeImageUrl(entry.image);
          const fallbackSvg = entry.type === "artist" ? FALLBACK_ARTIST_SVG : FALLBACK_TRACK_SVG;
          const artHtml = safeImg ? `<img src="${escapeHtml(safeImg)}" alt="" data-fallback-type="${entry.type}">` : fallbackSvg;
          const badgeClass = entry.reason === "auto" ? "cd-badge-auto" : "cd-badge-manual";
          const badgeText = entry.reason === "auto" ? "Auto" : "Manual";
          const pct = calcProgressPercent(entry, now).toFixed(1);
          const left = `${formatRemaining(Math.max(0, entry.until - now))} left`;
          html += `<div class="cd-row" data-entry-uri="${safeUri}"><div class="cd-art${entry.type === "artist" ? " is-artist" : ""}">${artHtml}</div><div class="cd-meta"><div class="cd-title-line"><span class="cd-title" title="${safeName}">${safeName}</span><span class="cd-badge ${badgeClass}">${badgeText}</span></div><div class="cd-subtitle">${safeSub}</div><div class="cd-progress-row"><div class="cd-progress-track"><div class="cd-progress-fill" data-role="progress" style="width:${pct}%"></div></div><span class="cd-remaining" data-role="remaining">${escapeHtml(left)}</span></div></div><div class="cd-actions"><button type="button" class="cd-btn cd-btn-sm" data-action="extend" data-uri="${safeUri}">+1d</button><button type="button" class="cd-btn cd-btn-sm" data-action="unsnooze" data-uri="${safeUri}">Un-snooze</button></div></div>`;
        }
        html += "</div>";
      }
      body.innerHTML = html;
      attachImageFallbacks(body);
      const searchInput = body.querySelector('[data-role="search"]');
      if (searchInput) {
        searchInput.addEventListener("input", () => {
          state.search = searchInput.value;
          const caret = searchInput.selectionStart;
          if (searchDebounceTimer !== null) {
            clearTimeout(searchDebounceTimer);
          }
          searchDebounceTimer = setTimeout(() => {
            searchDebounceTimer = null;
            if (!root.isConnected) return;
            renderSnoozedTab();
            const nextInput = body.querySelector('[data-role="search"]');
            if (nextInput) {
              nextInput.focus();
              if (typeof caret === "number") {
                nextInput.setSelectionRange(caret, caret);
              }
            }
          }, 120);
        });
      }
      const sortSelect = body.querySelector('[data-role="sort"]');
      if (sortSelect) {
        sortSelect.addEventListener("change", () => {
          state.sort = sortSelect.value;
          renderSnoozedTab();
        });
      }
      body.querySelectorAll("[data-filter]").forEach((btn) => {
        btn.addEventListener("click", (event) => {
          event.stopPropagation();
          state.filter = btn.getAttribute("data-filter") || "all";
          renderSnoozedTab();
        });
      });
      const undoBtn = body.querySelector('[data-action="undo-last-auto"]');
      if (undoBtn) {
        undoBtn.addEventListener("click", (event) => {
          event.stopPropagation();
          const uri = undoBtn.getAttribute("data-uri");
          if (uri) unsnoozeUri(uri, true);
        });
      }
      const emptySnooze = body.querySelector('[data-action="snooze-current-empty"]');
      if (emptySnooze) {
        emptySnooze.addEventListener("click", (event) => {
          event.stopPropagation();
          quickSnoozeCurrent();
        });
      }
      const clearFiltersBtn = body.querySelector('[data-action="clear-filters"]');
      if (clearFiltersBtn) {
        clearFiltersBtn.addEventListener("click", (event) => {
          event.stopPropagation();
          state.search = "";
          state.filter = "all";
          renderSnoozedTab();
        });
      }
      body.querySelectorAll('[data-action="extend"]').forEach((btn) => {
        btn.addEventListener("click", (event) => {
          event.stopPropagation();
          const uri = btn.getAttribute("data-uri");
          if (uri && extendSnooze(uri, DAY_MS)) {
            notify(`Extended cooldown for "${store.entries[uri].name}" by 1 day`);
          }
        });
      });
      body.querySelectorAll('[data-action="unsnooze"]').forEach((btn) => {
        btn.addEventListener("click", (event) => {
          event.stopPropagation();
          const uri = btn.getAttribute("data-uri");
          if (uri) unsnoozeUri(uri, true);
        });
      });
      if (state.confirmAction === "unsnooze-all") {
        footer.innerHTML = '<div class="cd-confirm-group"><span>Remove all active snoozes?</span><button type="button" class="cd-btn cd-btn-sm" data-action="cancel-confirm">Cancel</button><button type="button" class="cd-btn cd-btn-sm cd-btn-danger" data-action="confirm-unsnooze-all">Confirm</button></div>';
        footer.querySelector('[data-action="cancel-confirm"]').addEventListener("click", (event) => {
          event.stopPropagation();
          state.confirmAction = null;
          renderSnoozedTab();
        });
        footer.querySelector('[data-action="confirm-unsnooze-all"]').addEventListener("click", (event) => {
          event.stopPropagation();
          state.confirmAction = null;
          store.entries = {};
          store.stats.lastAutoUri = "";
          saveEntries();
          saveStats();
          emitChange();
          notify("Cleared all snoozed items");
          render();
        });
      } else {
        footer.innerHTML = `<button type="button" class="cd-btn" data-action="clear-expired">Clear All Expired</button><button type="button" class="cd-btn cd-btn-danger" data-action="unsnooze-all"${allActive.length === 0 ? " disabled" : ""}>Un-snooze All</button>`;
        footer.querySelector('[data-action="clear-expired"]').addEventListener("click", (event) => {
          event.stopPropagation();
          const count = purgeExpired();
          notify(
            count > 0 ? `Removed ${count} expired ${count === 1 ? "entry" : "entries"}` : "No expired entries to clear"
          );
          render();
        });
        footer.querySelector('[data-action="unsnooze-all"]').addEventListener("click", (event) => {
          event.stopPropagation();
          state.confirmAction = "unsnooze-all";
          renderSnoozedTab();
        });
      }
      footer.style.display = "flex";
    }
    function renderSettingsTab() {
      const presetOptions = PRESETS.map(
        (p) => `<option value="${p.ms}"${store.settings.defaultDurationMs === p.ms ? " selected" : ""}>${escapeHtml(p.label)}</option>`
      ).join("");
      const toggleRow = (key, label, desc) => `<div class="cd-setting-row"><div><div class="cd-setting-label">${escapeHtml(label)}</div><div class="cd-setting-desc">${escapeHtml(desc)}</div></div><label class="cd-switch"><input type="checkbox" data-setting="${key}"${store.settings[key] ? " checked" : ""}><span class="cd-switch-track"></span></label></div>`;
      const numberRow = (key, label, desc, min, max) => `<div class="cd-setting-row"><div><div class="cd-setting-label">${escapeHtml(label)}</div><div class="cd-setting-desc">${escapeHtml(desc)}</div></div><input type="number" class="cd-input cd-num-input" data-num-setting="${key}" min="${min}" max="${max}" value="${store.settings[key]}"></div>`;
      body.innerHTML = `<div class="cd-group-title">Playback &amp; Snoozing</div><div class="cd-settings-group"><div class="cd-setting-row"><div><div class="cd-setting-label">Default snooze duration</div><div class="cd-setting-desc">Used for quick-snooze on the playbar button.</div></div><select class="cd-select" data-setting="defaultDurationMs">${presetOptions}</select></div>` + toggleRow(
        "skipImmediately",
        "Skip immediately when snoozing playing track",
        "Jump to the next track right away if the active track or artist is snoozed."
      ) + toggleRow(
        "showSkipToast",
        "Show notification on auto-skip",
        "Display a brief toast showing which song was skipped and its remaining cooldown."
      ) + toggleRow(
        "respectArtists",
        "Respect snoozed artists",
        "Auto-skip tracks when any credited artist is currently on cooldown."
      ) + numberRow(
        "maxConsecutiveSkips",
        "Max consecutive auto-skips",
        "Pause playback after this many back-to-back skips to prevent infinite loops (5\u2013100).",
        5,
        100
      ) + '</div><div class="cd-group-title">Auto-Cooldown Shield</div><div class="cd-settings-group">' + toggleRow(
        "autoCooldownEnabled",
        "Enable Auto-Cooldown Shield",
        "Automatically snooze tracks you repeatedly skip within the first few seconds."
      ) + numberRow(
        "skipThresholdSec",
        "Early skip threshold (seconds)",
        "Skipping within this many seconds counts toward the skip streak (5\u201360).",
        5,
        60
      ) + numberRow(
        "skipLimit",
        "Early skip limit",
        "Consecutive early skips required to trigger an auto-cooldown (2\u201310).",
        2,
        10
      ) + numberRow(
        "autoCooldownDays",
        "Auto-cooldown duration (days)",
        "How long auto-triggered tracks stay snoozed (1\u2013365).",
        1,
        365
      ) + numberRow(
        "skipWindowHours",
        "Skip streak reset window (hours)",
        "Clear a track's skip streak after this much time without an early skip (1\u2013720).",
        1,
        720
      ) + '</div><div class="cd-group-title">Privacy</div><div class="cd-settings-group">' + toggleRow(
        "telemetryEnabled",
        "Send anonymous active-user ping",
        "Sends a random ID and version to cooldown.bedinski.com once every 24 hours. No personal or listening data."
      ) + "</div>";
      footer.innerHTML = "";
      footer.style.display = "none";
      body.querySelectorAll('input[type="checkbox"][data-setting]').forEach((el) => {
        el.addEventListener("change", () => {
          const key = el.getAttribute("data-setting");
          store.settings[key] = el.checked;
          saveSettings();
        });
      });
      const durationSelect = body.querySelector('select[data-setting="defaultDurationMs"]');
      if (durationSelect) {
        durationSelect.addEventListener("change", () => {
          store.settings.defaultDurationMs = Number(durationSelect.value) || DEFAULT_SETTINGS.defaultDurationMs;
          saveSettings();
        });
      }
      const limits = {
        skipThresholdSec: [5, 60],
        skipLimit: [2, 10],
        autoCooldownDays: [1, 365],
        skipWindowHours: [1, 720],
        maxConsecutiveSkips: [5, 100]
      };
      body.querySelectorAll("[data-num-setting]").forEach((el) => {
        el.addEventListener("change", () => {
          const key = el.getAttribute("data-num-setting");
          const [min, max] = limits[key];
          const clamped = clampNumber(el.value, min, max, DEFAULT_SETTINGS[key]);
          store.settings[key] = clamped;
          el.value = String(clamped);
          saveSettings();
        });
      });
    }
    function renderBackupTab() {
      const statusHtml = state.backupStatus ? `<div class="cd-status ${state.backupStatus.isError ? "cd-status-err" : "cd-status-ok"}">${escapeHtml(state.backupStatus.message)}</div>` : "";
      const streaksResetBlock = state.confirmAction === "reset-streaks" ? '<div class="cd-confirm-group"><span>Clear all early-skip streaks?</span><button type="button" class="cd-btn cd-btn-sm" data-action="cancel-confirm">Cancel</button><button type="button" class="cd-btn cd-btn-sm cd-btn-danger" data-action="confirm-reset-streaks">Confirm</button></div>' : '<button type="button" class="cd-btn" data-action="reset-streaks">Reset Skip Streaks</button>';
      const allResetBlock = state.confirmAction === "reset-all" ? '<div class="cd-confirm-group"><span>Erase all snoozes, settings, streaks, and stats?</span><button type="button" class="cd-btn cd-btn-sm" data-action="cancel-confirm">Cancel</button><button type="button" class="cd-btn cd-btn-sm cd-btn-danger" data-action="confirm-reset-all">Confirm</button></div>' : '<button type="button" class="cd-btn cd-btn-danger" data-action="reset-all">Reset All Data</button>';
      const streakCount = Object.keys(store.streaks).length;
      body.innerHTML = `<div class="cd-card"><div class="cd-card-title">Export Backup</div><div class="cd-card-desc">Download your active snoozes, settings, skip streaks, and stats as a JSON file.</div><div><button type="button" class="cd-btn cd-btn-primary" data-action="export-json">Download JSON Backup</button></div></div><div class="cd-card"><div class="cd-card-title">Import Backup</div><div class="cd-card-desc">Restore from a previously exported Cooldown JSON file.</div><div class="cd-controls-row"><label class="cd-controls-row" style="gap:6px;cursor:pointer"><input type="radio" name="cd-import-mode" value="merge"${state.importMode === "merge" ? " checked" : ""}> Merge with existing</label><label class="cd-controls-row" style="gap:6px;cursor:pointer"><input type="radio" name="cd-import-mode" value="replace"${state.importMode === "replace" ? " checked" : ""}> Replace existing</label></div><input type="file" accept="application/json,.json" class="cd-input" data-role="import-file">` + statusHtml + `</div><div class="cd-card"><div class="cd-card-title">Reset Data</div><div class="cd-card-desc">Currently tracking ${streakCount} early-skip ${streakCount === 1 ? "streak" : "streaks"}.</div><div class="cd-controls-row">${streaksResetBlock}${allResetBlock}</div></div>`;
      footer.innerHTML = "";
      footer.style.display = "none";
      body.querySelector('[data-action="export-json"]').addEventListener("click", () => {
        downloadBackupFile();
        state.backupStatus = { isError: false, message: "Backup downloaded." };
        renderBackupTab();
      });
      body.querySelectorAll('input[name="cd-import-mode"]').forEach((radio) => {
        radio.addEventListener("change", () => {
          if (radio.checked) state.importMode = radio.value;
        });
      });
      const fileInput = body.querySelector('[data-role="import-file"]');
      fileInput.addEventListener("change", async () => {
        const file = fileInput.files && fileInput.files[0];
        if (!file) return;
        try {
          const text = await file.text();
          let parsed;
          try {
            parsed = JSON.parse(text);
          } catch {
            state.backupStatus = {
              isError: true,
              message: "Invalid JSON file. Could not parse backup."
            };
            renderBackupTab();
            return;
          }
          const check = validateBackupPayload(parsed);
          if (!check.ok) {
            state.backupStatus = { isError: true, message: check.error };
            renderBackupTab();
            return;
          }
          const imported = check.data;
          if (state.importMode === "replace") {
            store.entries = imported.entries;
            if (imported.settings) store.settings = imported.settings;
            if (imported.stats) store.stats = imported.stats;
            if (imported.streaks) store.streaks = imported.streaks;
          } else {
            store.entries = { ...store.entries, ...imported.entries };
            if (imported.settings) store.settings = imported.settings;
            if (imported.streaks) {
              store.streaks = { ...store.streaks, ...imported.streaks };
            }
            if (imported.stats) {
              store.stats = {
                totalSkipsSaved: Math.max(
                  store.stats.totalSkipsSaved,
                  imported.stats.totalSkipsSaved
                ),
                lastAutoUri: imported.stats.lastAutoUri || store.stats.lastAutoUri
              };
            }
          }
          purgeExpired(true);
          saveEntries();
          saveSettings();
          saveStreaks();
          saveStats();
          emitChange();
          const count = Object.keys(imported.entries).length;
          const note = imported.invalidCount > 0 ? ` (${imported.invalidCount} invalid skipped)` : "";
          state.backupStatus = {
            isError: false,
            message: `Imported ${count} ${count === 1 ? "entry" : "entries"}${note}.`
          };
          renderBackupTab();
        } catch {
          state.backupStatus = {
            isError: true,
            message: "Failed to read the selected file."
          };
          renderBackupTab();
        }
      });
      const cancelBtn = body.querySelector('[data-action="cancel-confirm"]');
      if (cancelBtn) {
        cancelBtn.addEventListener("click", (event) => {
          event.stopPropagation();
          state.confirmAction = null;
          renderBackupTab();
        });
      }
      const resetStreaksBtn = body.querySelector('[data-action="reset-streaks"]');
      if (resetStreaksBtn) {
        resetStreaksBtn.addEventListener("click", (event) => {
          event.stopPropagation();
          state.confirmAction = "reset-streaks";
          renderBackupTab();
        });
      }
      const confirmStreaksBtn = body.querySelector(
        '[data-action="confirm-reset-streaks"]'
      );
      if (confirmStreaksBtn) {
        confirmStreaksBtn.addEventListener("click", (event) => {
          event.stopPropagation();
          state.confirmAction = null;
          store.streaks = {};
          saveStreaks();
          state.backupStatus = {
            isError: false,
            message: "All skip streaks cleared."
          };
          renderBackupTab();
        });
      }
      const resetAllBtn = body.querySelector('[data-action="reset-all"]');
      if (resetAllBtn) {
        resetAllBtn.addEventListener("click", (event) => {
          event.stopPropagation();
          state.confirmAction = "reset-all";
          renderBackupTab();
        });
      }
      const confirmAllBtn = body.querySelector('[data-action="confirm-reset-all"]');
      if (confirmAllBtn) {
        confirmAllBtn.addEventListener("click", (event) => {
          event.stopPropagation();
          state.confirmAction = null;
          store.entries = {};
          store.settings = { ...DEFAULT_SETTINGS };
          store.streaks = {};
          store.stats = { ...DEFAULT_STATS };
          saveEntries();
          saveSettings();
          saveStreaks();
          saveStats();
          emitChange();
          state.backupStatus = {
            isError: false,
            message: "All Cooldown data has been reset."
          };
          renderBackupTab();
        });
      }
    }
    function render() {
      setActiveTabUI();
      if (state.tab === "snoozed") {
        renderSnoozedTab();
      } else if (state.tab === "settings") {
        renderSettingsTab();
      } else {
        renderBackupTab();
      }
    }
    topbar.querySelectorAll("[data-tab]").forEach((btn) => {
      btn.addEventListener("click", (event) => {
        event.stopPropagation();
        state.tab = btn.getAttribute("data-tab") || "snoozed";
        state.confirmAction = null;
        render();
      });
    });
    topbar.querySelector('[data-action="snooze-current"]').addEventListener("click", (event) => {
      event.stopPropagation();
      quickSnoozeCurrent();
    });
    render();
    Spicetify.PopupModal.display({
      title: "Cooldown",
      content: root,
      isLarge: true
    });
    backfillPlaceholderEntries();
    const intervalId = setInterval(updateLiveCountdowns, 3e4);
    let observer = null;
    if (typeof MutationObserver === "function" && document.body) {
      observer = new MutationObserver(() => {
        if (!root.isConnected) {
          teardownActiveModal();
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
    }
    activeDashboardRefresh = () => {
      if (!root.isConnected) {
        teardownActiveModal();
        return;
      }
      render();
    };
    activeModalCleanup = () => {
      clearInterval(intervalId);
      if (searchDebounceTimer !== null) {
        clearTimeout(searchDebounceTimer);
        searchDebounceTimer = null;
      }
      if (observer) {
        observer.disconnect();
        observer = null;
      }
    };
  }

  // src/ui/controls.js
  var playbarBtn = null;
  function updatePlaybarButton() {
    if (!playbarBtn) return;
    const count = Object.keys(store.entries).length;
    const label = count > 0 ? `Cooldown (${count} snoozed)` : "Cooldown";
    playbarBtn.active = count > 0;
    playbarBtn.label = label;
    if (playbarBtn.tippy && typeof playbarBtn.tippy.setContent === "function") {
      playbarBtn.tippy.setContent(label);
    }
  }
  function initPlaybarButton() {
    if (Spicetify.Playbar?.Button) {
      playbarBtn = new Spicetify.Playbar.Button(
        "Cooldown",
        MOON_ICON,
        () => openDashboard(),
        false,
        false,
        true
      );
    } else if (Spicetify.Topbar?.Button) {
      playbarBtn = new Spicetify.Topbar.Button(
        "Cooldown",
        MOON_ICON,
        () => openDashboard()
      );
    } else {
      return;
    }
    if (playbarBtn.element) {
      playbarBtn.element.addEventListener("contextmenu", (event) => {
        event.preventDefault();
        event.stopPropagation();
        quickSnoozeCurrent();
      });
    }
    updatePlaybarButton();
  }
  function registerContextMenus() {
    if (!Spicetify.ContextMenu?.SubMenu || !Spicetify.ContextMenu?.Item) {
      return;
    }
    const presetItems = PRESETS.map(
      (preset) => new Spicetify.ContextMenu.Item(preset.label, (uris) => {
        snoozeUris(uris, preset.ms, { reason: "manual" });
      })
    );
    const customItem = new Spicetify.ContextMenu.Item("Custom\u2026", (uris) => {
      openCustomSnoozeModal(uris);
    });
    const subMenu = new Spicetify.ContextMenu.SubMenu(
      "Cooldown (Snooze)",
      [...presetItems, customItem],
      areSnoozableUris
    );
    subMenu.register();
    const unsnoozeItem = new Spicetify.ContextMenu.Item(
      "Un-snooze now",
      (uris) => {
        if (Array.isArray(uris) && uris.length === 1) {
          unsnoozeUri(uris[0], true);
        }
      },
      (uris) => Array.isArray(uris) && uris.length === 1 && isActivelySnoozed(uris[0]),
      MOON_ICON
    );
    unsnoozeItem.register();
  }

  // src/index.js
  function init() {
    loadState();
    purgeExpired(true);
    setAutoSkipMarker(markCurrentAutoSkipped);
    onStateChange(() => {
      updatePlaybarButton();
      refreshDashboard();
    });
    initPlaybarButton();
    registerContextMenus();
    initPlayer();
    setTimeout(() => {
      maybeSendPing();
    }, 5e3);
  }
  function waitForSpicetify() {
    const ready = typeof Spicetify !== "undefined" && Spicetify.Player && Spicetify.Platform && Spicetify.URI;
    if (!ready) {
      setTimeout(waitForSpicetify, 100);
      return;
    }
    init();
  }
  if (!window.__cooldownInitialized) {
    window.__cooldownInitialized = true;
    waitForSpicetify();
  }
})();
