import {
  DAY_MS,
  DEFAULT_SETTINGS,
  DEFAULT_STATS,
  FALLBACK_ARTIST_SVG,
  FALLBACK_TRACK_SVG,
  PRESETS,
  SEARCH_SVG,
} from "../constants.js";
import { backfillPlaceholderEntries } from "../metadata.js";
import { extendSnooze, quickSnoozeCurrent, unsnoozeUri } from "../snooze.js";
import {
  downloadBackupFile,
  emitChange,
  purgeExpired,
  saveEntries,
  saveSettings,
  saveStats,
  saveStreaks,
  store,
  validateBackupPayload,
} from "../store.js";
import {
  calcProgressPercent,
  clampNumber,
  escapeHtml,
  formatRemaining,
  notify,
  sanitizeImageUrl,
} from "../utils.js";
import { injectStyles } from "./styles.js";

let activeModalCleanup = null;
let activeDashboardRefresh = null;

export function teardownActiveModal() {
  if (typeof activeModalCleanup === "function") {
    const cleanup = activeModalCleanup;
    activeModalCleanup = null;
    cleanup();
  }
  activeDashboardRefresh = null;
}

export function refreshDashboard() {
  if (typeof activeDashboardRefresh === "function") {
    activeDashboardRefresh();
  }
}

export function openDashboard() {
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
    backupStatus: null,
  };

  const root = document.createElement("div");
  root.className = "cd-root";
  root.addEventListener("click", (event) => event.stopPropagation());
  root.addEventListener("mousedown", (event) => event.stopPropagation());

  const topbar = document.createElement("div");
  topbar.className = "cd-topbar";
  topbar.innerHTML =
    '<div class="cd-tabs">' +
    '<button type="button" class="cd-tab is-active" data-tab="snoozed">Snoozed</button>' +
    '<button type="button" class="cd-tab" data-tab="settings">Settings</button>' +
    '<button type="button" class="cd-tab" data-tab="backup">Backup &amp; Data</button>' +
    "</div>" +
    '<button type="button" class="cd-btn cd-btn-primary" data-action="snooze-current">Snooze Current</button>';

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
        parent.innerHTML =
          kind === "artist" ? FALLBACK_ARTIST_SVG : FALLBACK_TRACK_SVG;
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
        (e) =>
          e.name.toLowerCase().includes(query) ||
          e.subtitle.toLowerCase().includes(query)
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
    const lastAutoEntry =
      store.stats.lastAutoUri &&
      store.entries[store.stats.lastAutoUri]?.reason === "auto"
        ? store.entries[store.stats.lastAutoUri]
        : null;

    const filtered = getFilteredEntries();

    let html =
      '<div class="cd-stats">' +
      `<div class="cd-stat-card"><div class="cd-stat-value">${trackCount}</div><div class="cd-stat-label">Snoozed tracks</div></div>` +
      `<div class="cd-stat-card"><div class="cd-stat-value">${artistCount}</div><div class="cd-stat-label">Snoozed artists</div></div>` +
      `<div class="cd-stat-card"><div class="cd-stat-value">${store.stats.totalSkipsSaved}</div><div class="cd-stat-label">Skips saved</div></div>` +
      "</div>";

    if (lastAutoEntry) {
      html +=
        '<div class="cd-undo-bar">' +
        `<div class="cd-undo-text">Last auto-cooldown: <strong>${escapeHtml(
          lastAutoEntry.name
        )}</strong></div>` +
        `<button type="button" class="cd-btn cd-btn-sm" data-action="undo-last-auto" data-uri="${escapeHtml(
          lastAutoEntry.uri
        )}">Undo</button>` +
        "</div>";
    }

    html +=
      '<div class="cd-controls">' +
      '<div class="cd-controls-row">' +
      '<div class="cd-search-wrap">' +
      `<span class="cd-search-icon">${SEARCH_SVG}</span>` +
      `<input type="search" class="cd-input cd-search-input" data-role="search" placeholder="Search tracks or artists..." value="${escapeHtml(
        state.search
      )}">` +
      "</div>" +
      '<select class="cd-select" data-role="sort" aria-label="Sort snoozed items">' +
      `<option value="expiring"${state.sort === "expiring" ? " selected" : ""}>Expiring Soon</option>` +
      `<option value="recent"${state.sort === "recent" ? " selected" : ""}>Recently Added</option>` +
      `<option value="name"${state.sort === "name" ? " selected" : ""}>Name</option>` +
      "</select>" +
      "</div>" +
      '<div class="cd-pills">' +
      [
        ["all", "All"],
        ["tracks", "Tracks"],
        ["artists", "Artists"],
        ["auto", "Auto-Cooldown"],
        ["manual", "Manual"],
      ]
        .map(
          ([id, label]) =>
            `<button type="button" class="cd-pill${
              state.filter === id ? " is-active" : ""
            }" data-filter="${id}">${label}</button>`
        )
        .join("") +
      "</div>" +
      "</div>";

    if (allActive.length === 0) {
      html +=
        '<div class="cd-empty">' +
        '<div class="cd-empty-title">Nothing on cooldown right now</div>' +
        "<div>Right-click any track or artist to snooze it, or right-click the Cooldown playbar button to quick-snooze what is playing.</div>" +
        '<button type="button" class="cd-btn cd-btn-primary" data-action="snooze-current-empty">Snooze current track</button>' +
        "</div>";
    } else if (filtered.length === 0) {
      html +=
        '<div class="cd-empty">' +
        '<div class="cd-empty-title">No matching items</div>' +
        "<div>Try adjusting your search or filter.</div>" +
        '<button type="button" class="cd-btn" data-action="clear-filters">Clear filters</button>' +
        "</div>";
    } else {
      html += '<div class="cd-list">';
      for (const entry of filtered) {
        const safeUri = escapeHtml(entry.uri);
        const safeName = escapeHtml(entry.name);
        const safeSub =
          entry.type === "artist"
            ? "Artist"
            : escapeHtml(entry.subtitle || "Track");
        const safeImg = sanitizeImageUrl(entry.image);
        const fallbackSvg =
          entry.type === "artist" ? FALLBACK_ARTIST_SVG : FALLBACK_TRACK_SVG;
        const artHtml = safeImg
          ? `<img src="${escapeHtml(safeImg)}" alt="" data-fallback-type="${entry.type}">`
          : fallbackSvg;
        const badgeClass =
          entry.reason === "auto" ? "cd-badge-auto" : "cd-badge-manual";
        const badgeText = entry.reason === "auto" ? "Auto" : "Manual";
        const pct = calcProgressPercent(entry, now).toFixed(1);
        const left = `${formatRemaining(Math.max(0, entry.until - now))} left`;

        html +=
          `<div class="cd-row" data-entry-uri="${safeUri}">` +
          `<div class="cd-art${entry.type === "artist" ? " is-artist" : ""}">${artHtml}</div>` +
          '<div class="cd-meta">' +
          `<div class="cd-title-line"><span class="cd-title" title="${safeName}">${safeName}</span><span class="cd-badge ${badgeClass}">${badgeText}</span></div>` +
          `<div class="cd-subtitle">${safeSub}</div>` +
          '<div class="cd-progress-row">' +
          `<div class="cd-progress-track"><div class="cd-progress-fill" data-role="progress" style="width:${pct}%"></div></div>` +
          `<span class="cd-remaining" data-role="remaining">${escapeHtml(left)}</span>` +
          "</div>" +
          "</div>" +
          '<div class="cd-actions">' +
          `<button type="button" class="cd-btn cd-btn-sm" data-action="extend" data-uri="${safeUri}">+1d</button>` +
          `<button type="button" class="cd-btn cd-btn-sm" data-action="unsnooze" data-uri="${safeUri}">Un-snooze</button>` +
          "</div>" +
          "</div>";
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
      footer.innerHTML =
        '<div class="cd-confirm-group">' +
        "<span>Remove all active snoozes?</span>" +
        '<button type="button" class="cd-btn cd-btn-sm" data-action="cancel-confirm">Cancel</button>' +
        '<button type="button" class="cd-btn cd-btn-sm cd-btn-danger" data-action="confirm-unsnooze-all">Confirm</button>' +
        "</div>";
      footer
        .querySelector('[data-action="cancel-confirm"]')
        .addEventListener("click", (event) => {
          event.stopPropagation();
          state.confirmAction = null;
          renderSnoozedTab();
        });
      footer
        .querySelector('[data-action="confirm-unsnooze-all"]')
        .addEventListener("click", (event) => {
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
      footer.innerHTML =
        '<button type="button" class="cd-btn" data-action="clear-expired">Clear All Expired</button>' +
        `<button type="button" class="cd-btn cd-btn-danger" data-action="unsnooze-all"${
          allActive.length === 0 ? " disabled" : ""
        }>Un-snooze All</button>`;
      footer
        .querySelector('[data-action="clear-expired"]')
        .addEventListener("click", (event) => {
          event.stopPropagation();
          const count = purgeExpired();
          notify(
            count > 0
              ? `Removed ${count} expired ${count === 1 ? "entry" : "entries"}`
              : "No expired entries to clear"
          );
          render();
        });
      footer
        .querySelector('[data-action="unsnooze-all"]')
        .addEventListener("click", (event) => {
          event.stopPropagation();
          state.confirmAction = "unsnooze-all";
          renderSnoozedTab();
        });
    }
    footer.style.display = "flex";
  }

  function renderSettingsTab() {
    const presetOptions = PRESETS.map(
      (p) =>
        `<option value="${p.ms}"${
          store.settings.defaultDurationMs === p.ms ? " selected" : ""
        }>${escapeHtml(p.label)}</option>`
    ).join("");

    const toggleRow = (key, label, desc) =>
      '<div class="cd-setting-row">' +
      `<div><div class="cd-setting-label">${escapeHtml(label)}</div><div class="cd-setting-desc">${escapeHtml(desc)}</div></div>` +
      `<label class="cd-switch"><input type="checkbox" data-setting="${key}"${
        store.settings[key] ? " checked" : ""
      }><span class="cd-switch-track"></span></label>` +
      "</div>";

    const numberRow = (key, label, desc, min, max) =>
      '<div class="cd-setting-row">' +
      `<div><div class="cd-setting-label">${escapeHtml(label)}</div><div class="cd-setting-desc">${escapeHtml(desc)}</div></div>` +
      `<input type="number" class="cd-input cd-num-input" data-num-setting="${key}" min="${min}" max="${max}" value="${store.settings[key]}">` +
      "</div>";

    body.innerHTML =
      '<div class="cd-group-title">Playback &amp; Snoozing</div>' +
      '<div class="cd-settings-group">' +
      '<div class="cd-setting-row">' +
      '<div><div class="cd-setting-label">Default snooze duration</div><div class="cd-setting-desc">Used for quick-snooze on the playbar button.</div></div>' +
      `<select class="cd-select" data-setting="defaultDurationMs">${presetOptions}</select>` +
      "</div>" +
      toggleRow(
        "skipImmediately",
        "Skip immediately when snoozing playing track",
        "Jump to the next track right away if the active track or artist is snoozed."
      ) +
      toggleRow(
        "showSkipToast",
        "Show notification on auto-skip",
        "Display a brief toast showing which song was skipped and its remaining cooldown."
      ) +
      toggleRow(
        "respectArtists",
        "Respect snoozed artists",
        "Auto-skip tracks when any credited artist is currently on cooldown."
      ) +
      numberRow(
        "maxConsecutiveSkips",
        "Max consecutive auto-skips",
        "Pause playback after this many back-to-back skips to prevent infinite loops (5–100).",
        5,
        100
      ) +
      "</div>" +
      '<div class="cd-group-title">Auto-Cooldown Shield</div>' +
      '<div class="cd-settings-group">' +
      toggleRow(
        "autoCooldownEnabled",
        "Enable Auto-Cooldown Shield",
        "Automatically snooze tracks you repeatedly skip within the first few seconds."
      ) +
      numberRow(
        "skipThresholdSec",
        "Early skip threshold (seconds)",
        "Skipping within this many seconds counts toward the skip streak (5–60).",
        5,
        60
      ) +
      numberRow(
        "skipLimit",
        "Early skip limit",
        "Consecutive early skips required to trigger an auto-cooldown (2–10).",
        2,
        10
      ) +
      numberRow(
        "autoCooldownDays",
        "Auto-cooldown duration (days)",
        "How long auto-triggered tracks stay snoozed (1–365).",
        1,
        365
      ) +
      numberRow(
        "skipWindowHours",
        "Skip streak reset window (hours)",
        "Clear a track's skip streak after this much time without an early skip (1–720).",
        1,
        720
      ) +
      "</div>" +
      '<div class="cd-group-title">Privacy</div>' +
      '<div class="cd-settings-group">' +
      toggleRow(
        "telemetryEnabled",
        "Send anonymous active-user ping",
        "Sends a random ID and version to cooldown.bedinski.com once every 24 hours. No personal or listening data."
      ) +
      "</div>";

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
        store.settings.defaultDurationMs =
          Number(durationSelect.value) || DEFAULT_SETTINGS.defaultDurationMs;
        saveSettings();
      });
    }

    const limits = {
      skipThresholdSec: [5, 60],
      skipLimit: [2, 10],
      autoCooldownDays: [1, 365],
      skipWindowHours: [1, 720],
      maxConsecutiveSkips: [5, 100],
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
    const statusHtml = state.backupStatus
      ? `<div class="cd-status ${
          state.backupStatus.isError ? "cd-status-err" : "cd-status-ok"
        }">${escapeHtml(state.backupStatus.message)}</div>`
      : "";

    const streaksResetBlock =
      state.confirmAction === "reset-streaks"
        ? '<div class="cd-confirm-group"><span>Clear all early-skip streaks?</span>' +
          '<button type="button" class="cd-btn cd-btn-sm" data-action="cancel-confirm">Cancel</button>' +
          '<button type="button" class="cd-btn cd-btn-sm cd-btn-danger" data-action="confirm-reset-streaks">Confirm</button></div>'
        : '<button type="button" class="cd-btn" data-action="reset-streaks">Reset Skip Streaks</button>';

    const allResetBlock =
      state.confirmAction === "reset-all"
        ? '<div class="cd-confirm-group"><span>Erase all snoozes, settings, streaks, and stats?</span>' +
          '<button type="button" class="cd-btn cd-btn-sm" data-action="cancel-confirm">Cancel</button>' +
          '<button type="button" class="cd-btn cd-btn-sm cd-btn-danger" data-action="confirm-reset-all">Confirm</button></div>'
        : '<button type="button" class="cd-btn cd-btn-danger" data-action="reset-all">Reset All Data</button>';

    const streakCount = Object.keys(store.streaks).length;
    body.innerHTML =
      '<div class="cd-card">' +
      '<div class="cd-card-title">Export Backup</div>' +
      '<div class="cd-card-desc">Download your active snoozes, settings, skip streaks, and stats as a JSON file.</div>' +
      '<div><button type="button" class="cd-btn cd-btn-primary" data-action="export-json">Download JSON Backup</button></div>' +
      "</div>" +
      '<div class="cd-card">' +
      '<div class="cd-card-title">Import Backup</div>' +
      '<div class="cd-card-desc">Restore from a previously exported Cooldown JSON file.</div>' +
      '<div class="cd-controls-row">' +
      `<label class="cd-controls-row" style="gap:6px;cursor:pointer"><input type="radio" name="cd-import-mode" value="merge"${
        state.importMode === "merge" ? " checked" : ""
      }> Merge with existing</label>` +
      `<label class="cd-controls-row" style="gap:6px;cursor:pointer"><input type="radio" name="cd-import-mode" value="replace"${
        state.importMode === "replace" ? " checked" : ""
      }> Replace existing</label>` +
      "</div>" +
      '<input type="file" accept="application/json,.json" class="cd-input" data-role="import-file">' +
      statusHtml +
      "</div>" +
      '<div class="cd-card">' +
      '<div class="cd-card-title">Reset Data</div>' +
      `<div class="cd-card-desc">Currently tracking ${streakCount} early-skip ${
        streakCount === 1 ? "streak" : "streaks"
      }.</div>` +
      `<div class="cd-controls-row">${streaksResetBlock}${allResetBlock}</div>` +
      "</div>";

    footer.innerHTML = "";
    footer.style.display = "none";

    body
      .querySelector('[data-action="export-json"]')
      .addEventListener("click", () => {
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
            message: "Invalid JSON file. Could not parse backup.",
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
              lastAutoUri: imported.stats.lastAutoUri || store.stats.lastAutoUri,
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
        const note =
          imported.invalidCount > 0
            ? ` (${imported.invalidCount} invalid skipped)`
            : "";
        state.backupStatus = {
          isError: false,
          message: `Imported ${count} ${count === 1 ? "entry" : "entries"}${note}.`,
        };
        renderBackupTab();
      } catch {
        state.backupStatus = {
          isError: true,
          message: "Failed to read the selected file.",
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
          message: "All skip streaks cleared.",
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
          message: "All Cooldown data has been reset.",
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

  topbar
    .querySelector('[data-action="snooze-current"]')
    .addEventListener("click", (event) => {
      event.stopPropagation();
      quickSnoozeCurrent();
    });

  render();

  Spicetify.PopupModal.display({
    title: "Cooldown",
    content: root,
    isLarge: true,
  });

  backfillPlaceholderEntries();

  const intervalId = setInterval(updateLiveCountdowns, 30000);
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
