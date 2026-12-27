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

let backfillInFlight = false;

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
      const name =
        (typeof item.metadata?.title === "string" && item.metadata.title.trim()) ||
        (typeof item.name === "string" && item.name.trim()) ||
        "";
      if (name && !isPlaceholderName(name, uri)) {
        map[uri] = {
          uri,
          type: "track",
          name,
          subtitle: extractArtistNames(item),
          image: pickImage(item),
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
            image: "",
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
          image: "",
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
            image: "",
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
    union.albumOfTrack?.coverArt?.sources?.[0]?.url ||
      union.album?.coverArt?.sources?.[0]?.url ||
      ""
  );

  return {
    uri,
    type: "track",
    name: String(union.name).trim(),
    subtitle: artistNames.join(", "),
    image,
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
    image,
  };
}

async function resolveViaGraphQL(target) {
  const gqlRequest = Spicetify?.GraphQL?.Request;
  const defs = Spicetify?.GraphQL?.Definitions;
  if (typeof gqlRequest !== "function" || !defs) return null;

  try {
    if (target.type === "track" && defs.getTrack) {
      const res = await gqlRequest.call(Spicetify.GraphQL, defs.getTrack, {
        uri: target.uri,
      });
      return parseGraphQLTrack(res, target.uri);
    }
    if (target.type === "artist") {
      const def = defs.queryArtistOverview || defs.queryArtistMinimal;
      if (!def) return null;
      const res = await gqlRequest.call(Spicetify.GraphQL, def, {
        uri: target.uri,
        locale: "",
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
          subtitle: Array.isArray(item.artists)
            ? item.artists.map((a) => a.name).filter(Boolean).join(", ")
            : "",
          image: pickImage(item),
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
        image: pickImage(item),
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
        ),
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
      image: sanitizeImageUrl(data?.thumbnail_url || ""),
    };
  } catch (error) {
    console.error("[Cooldown] oEmbed metadata request failed:", error);
    return null;
  }
}

export async function resolveMetadataBatch(uris) {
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
        image: resolved.image || "",
      };
    }
  }

  return result;
}

export async function backfillPlaceholderEntries() {
  if (backfillInFlight) return 0;
  const now = Date.now();
  const candidates = Object.values(store.entries)
    .filter((entry) => now < entry.until && isPlaceholderName(entry.name, entry.uri))
    .map((entry) => entry.uri);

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
