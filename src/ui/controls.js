import { MOON_ICON, PRESETS } from "../constants.js";
import { quickSnoozeCurrent, snoozeUris, unsnoozeUri } from "../snooze.js";
import { isActivelySnoozed, store } from "../store.js";
import { areSnoozableUris } from "../uri.js";
import { openCustomSnoozeModal } from "./customModal.js";
import { openDashboard } from "./dashboard.js";

let playbarBtn = null;

export function updatePlaybarButton() {
  if (!playbarBtn) return;
  const count = Object.keys(store.entries).length;
  const label = count > 0 ? `Cooldown (${count} snoozed)` : "Cooldown";
  playbarBtn.active = count > 0;
  playbarBtn.label = label;
  if (playbarBtn.tippy && typeof playbarBtn.tippy.setContent === "function") {
    playbarBtn.tippy.setContent(label);
  }
}

export function initPlaybarButton() {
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

export function registerContextMenus() {
  if (!Spicetify.ContextMenu?.SubMenu || !Spicetify.ContextMenu?.Item) {
    return;
  }

  const presetItems = PRESETS.map(
    (preset) =>
      new Spicetify.ContextMenu.Item(preset.label, (uris) => {
        snoozeUris(uris, preset.ms, { reason: "manual" });
      })
  );

  const customItem = new Spicetify.ContextMenu.Item("Custom…", (uris) => {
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
    (uris) =>
      Array.isArray(uris) && uris.length === 1 && isActivelySnoozed(uris[0]),
    MOON_ICON
  );
  unsnoozeItem.register();
}
