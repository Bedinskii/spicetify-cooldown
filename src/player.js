import { DAY_MS, HOUR_MS } from "./constants.js";
import { extractTrackInfo, hydrateEntryFromTrack } from "./metadata.js";
import {
  emitChange,
  findActiveSnoozeForTrack,
  isActivelySnoozed,
  purgeExpired,
  saveEntries,
  saveStats,
  saveStreaks,
  store,
} from "./store.js";
import { fallbackName, isTrackUri } from "./uri.js";
import {
  formatDurationLabel,
  formatRemaining,
  notify,
  sanitizeImageUrl,
} from "./utils.js";

let lastTrack = null;
let trackInstanceSeq = 0;
let consecutiveAutoSkips = 0;
let consecutiveResetTimer = null;
let lastSongChangeKey = "";
let lastSongChangeAt = 0;

function clearConsecutiveResetTimer() {
  if (consecutiveResetTimer !== null) {
    clearTimeout(consecutiveResetTimer);
    consecutiveResetTimer = null;
  }
}

export function markCurrentAutoSkipped(uri) {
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
  const thresholdMs = store.settings.skipThresholdSec * 1000;

  if (prev.durationMs > 0 && prev.durationMs < thresholdMs + 5000) {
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
  const baseCount =
    existing && now - existing.lastSkipAt <= windowMs ? existing.count : 0;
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
      skipCountAtTrigger: nextCount,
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
  if (!lastTrack.wasAutoSkipped && pos > 3000) {
    consecutiveAutoSkips = 0;
    clearConsecutiveResetTimer();
  }
}

function handlePlayPause() {
  if (
    typeof Spicetify.Player?.isPlaying === "function" &&
    !Spicetify.Player.isPlaying()
  ) {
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
    evaluated: false,
  };

  const match = findActiveSnoozeForTrack(current);
  if (!match) {
    consecutiveResetTimer = setTimeout(() => {
      consecutiveAutoSkips = 0;
      consecutiveResetTimer = null;
    }, 3000);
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
    const detail =
      match.matchedBy === "artist"
        ? `artist "${match.entry.name}" snoozed`
        : "snoozed";
    notify(`Skipped "${current.name}" — ${detail} (${left} left)`);
  }

  if (typeof Spicetify.Player?.next === "function") {
    Spicetify.Player.next();
  }
}

export function initPlayer() {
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
      evaluated: false,
    };
  }

  Spicetify.Player.addEventListener("songchange", handleSongChange);
  Spicetify.Player.addEventListener("onprogress", handleProgress);
  Spicetify.Player.addEventListener("onplaypause", handlePlayPause);
}
