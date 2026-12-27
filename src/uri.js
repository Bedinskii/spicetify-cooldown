export function parseUriType(uri) {
  if (typeof uri !== "string" || !uri) return null;
  if (uri.startsWith("spotify:ad:") || uri.startsWith("spotify:episode:")) {
    return null;
  }
  if (Spicetify?.URI?.fromString && Spicetify?.URI?.Type) {
    try {
      const parsed = Spicetify.URI.fromString(uri);
      if (parsed) {
        if (
          parsed.type === Spicetify.URI.Type.TRACK ||
          (Spicetify.URI.Type.LOCAL_TRACK &&
            parsed.type === Spicetify.URI.Type.LOCAL_TRACK) ||
          parsed.type === "local"
        ) {
          return "track";
        }
        if (parsed.type === Spicetify.URI.Type.ARTIST) {
          return "artist";
        }
        return null;
      }
    } catch {}
  }
  if (uri.startsWith("spotify:track:") || uri.startsWith("spotify:local:")) {
    return "track";
  }
  if (uri.startsWith("spotify:artist:")) {
    return "artist";
  }
  return null;
}

export function isTrackUri(uri) {
  return parseUriType(uri) === "track";
}

export function isArtistUri(uri) {
  return parseUriType(uri) === "artist";
}

export function shortId(uri) {
  const parts = String(uri || "").split(":");
  const id = parts[parts.length - 1] || "";
  return id.length > 8 ? id.slice(0, 8) : id || "unknown";
}

export function decodeLocalPart(part) {
  try {
    return decodeURIComponent(String(part || "").replace(/\+/g, " "));
  } catch {
    return String(part || "");
  }
}

export function parseLocalTrackUri(uri) {
  const parts = String(uri || "").split(":");
  if (parts.length < 5) return { name: "", subtitle: "", durationMs: 0 };
  const artist = decodeLocalPart(parts[2]);
  const track = decodeLocalPart(parts[4]);
  const durationSec = Number(parts[5]);
  return {
    name: track || "",
    subtitle: artist || "",
    durationMs:
      Number.isFinite(durationSec) && durationSec > 0
        ? Math.round(durationSec * 1000)
        : 0,
  };
}

export function fallbackName(uri, type) {
  if (typeof uri === "string" && uri.startsWith("spotify:local:")) {
    const local = parseLocalTrackUri(uri);
    if (local.name) return local.name;
  }
  return type === "artist" ? `Artist ${shortId(uri)}` : `Track ${shortId(uri)}`;
}

export function isPlaceholderName(name, uri) {
  if (!name) return true;
  const id = shortId(uri);
  return name === `Track ${id}` || name === `Artist ${id}`;
}

export function areSnoozableUris(uris) {
  return (
    Array.isArray(uris) &&
    uris.length > 0 &&
    uris.every((uri) => parseUriType(uri) !== null)
  );
}
