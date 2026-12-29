export const APP_VERSION = "1.1.0";
export const TELEMETRY_ENDPOINT = "https://cooldown.bedinski.com/api/ping";

export const STORAGE_KEYS = {
  entries: "cooldown:v1:entries",
  settings: "cooldown:v1:settings",
  streaks: "cooldown:v1:streaks",
  stats: "cooldown:v1:stats",
  clientId: "cooldown:v1:clientId",
  lastPingAt: "cooldown:v1:lastPingAt",
};

export const DAY_MS = 86400000;
export const HOUR_MS = 3600000;
export const MIN_MS = 60000;
export const PING_INTERVAL_MS = DAY_MS;

export const PRESETS = [
  { label: "1 hour", ms: HOUR_MS },
  { label: "24 hours", ms: DAY_MS },
  { label: "3 days", ms: 3 * DAY_MS },
  { label: "7 days", ms: 7 * DAY_MS },
  { label: "14 days", ms: 14 * DAY_MS },
  { label: "30 days", ms: 30 * DAY_MS },
];

export const DEFAULT_SETTINGS = {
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
  telemetryEnabled: true,
};

export const DEFAULT_STATS = {
  totalSkipsSaved: 0,
  lastAutoUri: "",
};

export const MOON_ICON =
  '<svg role="img" viewBox="0 0 16 16" width="16" height="16" fill="none" style="fill:none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" shape-rendering="geometricPrecision" aria-hidden="true">' +
  '<path stroke-width="1.5" d="M7.5 2.75a5.75 5.75 0 1 0 5.65 6.9 4.55 4.55 0 0 1-5.65-6.9Z"/>' +
  '<path stroke-width="1.35" d="M10.25 2h4.25l-4.25 4.25h4.25"/>' +
  "</svg>";

export const FALLBACK_TRACK_SVG =
  '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M9 18V6l10-2v12"/>' +
  '<circle cx="6.5" cy="18" r="2.5"/>' +
  '<circle cx="16.5" cy="16" r="2.5"/>' +
  "</svg>";

export const FALLBACK_ARTIST_SVG =
  '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<circle cx="12" cy="8.5" r="3.5"/>' +
  '<path d="M5 19.5c1.5-3.4 4.1-5 7-5s5.5 1.6 7 5"/>' +
  "</svg>";

export const SEARCH_SVG =
  '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<circle cx="7" cy="7" r="4.5"/>' +
  '<path d="M10.5 10.5 14 14"/>' +
  "</svg>";
