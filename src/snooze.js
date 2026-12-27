import { MIN_MS } from "./constants.js";
import { extractTrackInfo, resolveMetadataBatch } from "./metadata.js";
import {
  emitChange,
  saveEntries,
  saveStats,
  saveStreaks,
  store,
} from "./store.js";
import { parseUriType } from "./uri.js";
import { formatDurationLabel, notify } from "./utils.js";

let markCurrentAutoSkipped = () => {};

export function setAutoSkipMarker(fn) {
  markCurrentAutoSkipped = typeof fn === "function" ? fn : () => {};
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

export function maybeSkipCurrentAfterSnooze(snoozedUriSet) {
  if (!store.settings.skipImmediately) return;
  const current = extractTrackInfo(Spicetify.Player?.data);
  if (!current) return;

  const trackHit = snoozedUriSet.has(current.uri);
  const artistHit =
    store.settings.respectArtists &&
    current.artistUris.some((uri) => snoozedUriSet.has(uri));

  if (trackHit || artistHit) {
    markCurrentAutoSkipped(current.uri);
    if (typeof Spicetify.Player?.next === "function") {
      Spicetify.Player.next();
    }
  }
}

export async function snoozeUris(rawUris, durationMs, options = {}) {
  const uniqueUris = Array.from(
    new Set(
      (Array.isArray(rawUris) ? rawUris : []).filter((u) => parseUriType(u))
    )
  );
  if (uniqueUris.length === 0) return [];
  const safeDurationMs = Math.max(MIN_MS, Math.round(Number(durationMs) || 0));
  const reason = options.reason === "auto" ? "auto" : "manual";
  const skipCountAtTrigger =
    reason === "auto" ? Math.max(0, Number(options.skipCountAtTrigger) || 0) : 0;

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
      skipCountAtTrigger,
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

export function unsnoozeUri(uri, showToast = false) {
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

export function extendSnooze(uri, extraMs) {
  const entry = store.entries[uri];
  if (!entry) return false;
  const base = Math.max(Date.now(), entry.until);
  entry.until = base + extraMs;
  entry.durationMs = Math.max(entry.durationMs, entry.until - entry.createdAt);
  saveEntries();
  emitChange();
  return true;
}

export function quickSnoozeCurrent() {
  const current = extractTrackInfo(Spicetify.Player?.data);
  if (!current) {
    notify("No playable track is currently active", true);
    return;
  }
  snoozeUris([current.uri], store.settings.defaultDurationMs, {
    reason: "manual",
  });
}
