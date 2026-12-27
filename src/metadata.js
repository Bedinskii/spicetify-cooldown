import { emitChange, saveEntries, store } from "./store.js";
import {
  fallbackName,
  isArtistUri,
  isPlaceholderName,
  isTrackUri,
  parseLocalTrackUri,
  parseUriType,
} from "./uri.js";
import { sanitizeImageUrl } from "./utils.js";

export function pickImage(item) {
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

export function extractArtistUris(item) {
  const set = new Set();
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
      if (
        /^artist_uri(?:_\d+|:\d+)?$/.test(key) &&
        typeof value === "string" &&
        isArtistUri(value)
      ) {
        set.add(value);
      }
    }
  }

  return Array.from(set);
}

export function extractArtistNames(item) {
  if (!item || typeof item !== "object") return "";
  if (Array.isArray(item.artists) && item.artists.length > 0) {
    const names = item.artists
      .map((a) => (typeof a?.name === "string" ? a.name.trim() : ""))
      .filter(Boolean);
    if (names.length > 0) return names.join(", ");
  }
  const meta = item.metadata || {};
  if (typeof meta.artist_name === "string" && meta.artist_name.trim()) {
    const names = [meta.artist_name.trim()];
    for (const [key, value] of Object.entries(meta)) {
      if (
        /^artist_name(?:_\d+|:\d+)?$/.test(key) &&
        typeof value === "string" &&
        value.trim() &&
        !names.includes(value.trim())
      ) {
        names.push(value.trim());
      }
    }
    return names.join(", ");
  }
  return "";
}

export function extractTrackInfo(playerData) {
  const item = playerData?.item;
  if (!item || typeof item.uri !== "string") return null;
  if (
    item.type === "ad" ||
    item.metadata?.is_advertisement === "true" ||
    item.uri.startsWith("spotify:ad:")
  ) {
    return null;
  }
  if (!isTrackUri(item.uri)) return null;

  const artistUris = extractArtistUris(item);
  const localInfo = item.uri.startsWith("spotify:local:")
    ? parseLocalTrackUri(item.uri)
    : null;

  const rawDuration =
    item.duration?.milliseconds ??
    item.metadata?.duration ??
    (typeof Spicetify?.Player?.getDuration === "function"
      ? Spicetify.Player.getDuration()
      : 0);
  const durationNum = Number(rawDuration);
  const durationMs =
    Number.isFinite(durationNum) && durationNum > 0
      ? Math.round(durationNum)
      : localInfo?.durationMs || 0;

  const name =
    (typeof item.name === "string" && item.name.trim()) ||
    (typeof item.metadata?.title === "string" && item.metadata.title.trim()) ||
    localInfo?.name ||
    fallbackName(item.uri, "track");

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
    durationMs,
  };
}

export function hydrateEntryFromTrack(track) {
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

export async function resolveMetadataBatch(uris) {
  const result = {};
  const current = extractTrackInfo(Spicetify.Player?.data);
  const unresolvedTracks = [];
  const unresolvedArtists = [];

  for (const uri of uris) {
    const type = parseUriType(uri);
    if (!type) continue;

    if (current && current.uri === uri) {
      result[uri] = {
        uri,
        type: "track",
        name: current.name,
        subtitle: current.subtitle,
        image: current.image,
      };
      continue;
    }

    if (current && type === "artist" && current.artistMap[uri]) {
      result[uri] = {
        uri,
        type: "artist",
        name: current.artistMap[uri],
        subtitle: "",
        image: "",
      };
      continue;
    }

    const existing = store.entries[uri];
    if (existing && !isPlaceholderName(existing.name, uri)) {
      result[uri] = {
        uri,
        type: existing.type,
        name: existing.name,
        subtitle: existing.subtitle,
        image: existing.image,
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
        image: "",
      };
      continue;
    }

    result[uri] = {
      uri,
      type,
      name: fallbackName(uri, type),
      subtitle: "",
      image: "",
    };

    const id = uri.split(":")[2];
    if (id) {
      if (type === "track") unresolvedTracks.push({ uri, id });
      else unresolvedArtists.push({ uri, id });
    }
  }

  const cosmosGet = Spicetify?.CosmosAsync?.get;
  if (typeof cosmosGet !== "function") return result;

  for (let i = 0; i < unresolvedTracks.length; i += 50) {
    const chunk = unresolvedTracks.slice(i, i + 50);
    const ids = chunk.map((c) => c.id).join(",");
    try {
      const data = await cosmosGet.call(
        Spicetify.CosmosAsync,
        `https://api.spotify.com/v1/tracks?ids=${ids}`
      );
      const items = Array.isArray(data?.tracks) ? data.tracks : [];
      for (let j = 0; j < items.length; j += 1) {
        const item = items[j];
        const target = chunk[j];
        if (!item || !target) continue;
        result[target.uri] = {
          uri: target.uri,
          type: "track",
          name: item.name || result[target.uri].name,
          subtitle: Array.isArray(item.artists)
            ? item.artists.map((a) => a.name).filter(Boolean).join(", ")
            : "",
          image: pickImage(item),
        };
      }
    } catch {
      for (const target of chunk) {
        try {
          const item = await cosmosGet.call(
            Spicetify.CosmosAsync,
            `https://api.spotify.com/v1/tracks/${target.id}`
          );
          if (!item) continue;
          result[target.uri] = {
            uri: target.uri,
            type: "track",
            name: item.name || result[target.uri].name,
            subtitle: Array.isArray(item.artists)
              ? item.artists.map((a) => a.name).filter(Boolean).join(", ")
              : "",
            image: pickImage(item),
          };
        } catch (error) {
          console.error("[Cooldown] Metadata request failed:", error);
        }
      }
    }
  }

  for (let i = 0; i < unresolvedArtists.length; i += 50) {
    const chunk = unresolvedArtists.slice(i, i + 50);
    const ids = chunk.map((c) => c.id).join(",");
    try {
      const data = await cosmosGet.call(
        Spicetify.CosmosAsync,
        `https://api.spotify.com/v1/artists?ids=${ids}`
      );
      const items = Array.isArray(data?.artists) ? data.artists : [];
      for (let j = 0; j < items.length; j += 1) {
        const item = items[j];
        const target = chunk[j];
        if (!item || !target) continue;
        result[target.uri] = {
          uri: target.uri,
          type: "artist",
          name: item.name || result[target.uri].name,
          subtitle: "",
          image: pickImage(item),
        };
      }
    } catch {
      for (const target of chunk) {
        try {
          const item = await cosmosGet.call(
            Spicetify.CosmosAsync,
            `https://api.spotify.com/v1/artists/${target.id}`
          );
          if (item?.name) {
            result[target.uri] = {
              uri: target.uri,
              type: "artist",
              name: item.name,
              subtitle: "",
              image: pickImage(item),
            };
            continue;
          }
        } catch {}
        try {
          const desktop = await cosmosGet.call(
            Spicetify.CosmosAsync,
            `hm://artist/v1/${target.id}/desktop?format=json`
          );
          const info = desktop?.info;
          if (info?.name) {
            result[target.uri] = {
              uri: target.uri,
              type: "artist",
              name: info.name,
              subtitle: "",
              image: sanitizeImageUrl(
                info.portraits?.[0]?.uri || info.portraits?.[0]?.url || ""
              ),
            };
          }
        } catch (error) {
          console.error("[Cooldown] Metadata request failed:", error);
        }
      }
    }
  }

  return result;
}
