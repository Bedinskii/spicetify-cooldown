import { initPlayer, markCurrentAutoSkipped } from "./player.js";
import { setAutoSkipMarker } from "./snooze.js";
import { loadState, onStateChange, purgeExpired } from "./store.js";
import { maybeSendPing } from "./telemetry.js";
import {
  initPlaybarButton,
  registerContextMenus,
  updatePlaybarButton,
} from "./ui/controls.js";
import { refreshDashboard } from "./ui/dashboard.js";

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
  }, 5000);
}

function waitForSpicetify() {
  const ready =
    typeof Spicetify !== "undefined" &&
    Spicetify.Player &&
    Spicetify.Platform &&
    Spicetify.URI;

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
