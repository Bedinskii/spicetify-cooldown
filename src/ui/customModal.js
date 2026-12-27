import { DAY_MS, HOUR_MS, MIN_MS } from "../constants.js";
import { snoozeUris } from "../snooze.js";
import { parseUriType } from "../uri.js";
import { escapeHtml, toLocalDateTimeInputValue } from "../utils.js";
import { injectStyles } from "./styles.js";

export function openCustomSnoozeModal(uris) {
  if (!Spicetify.PopupModal?.display) return;
  injectStyles();
  const targets = (Array.isArray(uris) ? uris : []).filter((u) => parseUriType(u));
  if (targets.length === 0) return;

  let mode = "duration";
  const container = document.createElement("div");
  container.className = "cd-custom-form";
  container.addEventListener("click", (event) => event.stopPropagation());
  container.addEventListener("mousedown", (event) => event.stopPropagation());

  const countLabel =
    targets.length === 1
      ? "Choose how long to snooze this item."
      : `Choose how long to snooze ${targets.length} selected items.`;

  container.innerHTML =
    `<div>${escapeHtml(countLabel)}</div>` +
    '<div class="cd-mode-toggle">' +
    '<button type="button" class="cd-pill is-active" data-mode="duration">Duration</button>' +
    '<button type="button" class="cd-pill" data-mode="date">Until date</button>' +
    "</div>" +
    '<div class="cd-field-row" data-panel="duration">' +
    '<input type="number" class="cd-input" data-field="amount" min="1" max="9999" value="12" style="width:96px">' +
    '<select class="cd-select" data-field="unit" style="flex:1">' +
    `<option value="${MIN_MS}">Minutes</option>` +
    `<option value="${HOUR_MS}" selected>Hours</option>` +
    `<option value="${DAY_MS}">Days</option>` +
    "</select>" +
    "</div>" +
    '<div class="cd-field-row" data-panel="date" style="display:none">' +
    `<input type="datetime-local" class="cd-input" data-field="until" value="${escapeHtml(
      toLocalDateTimeInputValue(Date.now() + DAY_MS)
    )}" style="flex:1">` +
    "</div>" +
    '<div class="cd-error" data-role="error"></div>' +
    '<div class="cd-modal-actions">' +
    '<button type="button" class="cd-btn" data-action="cancel">Cancel</button>' +
    '<button type="button" class="cd-btn cd-btn-primary" data-action="submit">Snooze</button>' +
    "</div>";

  const errorEl = container.querySelector('[data-role="error"]');
  const durationPanel = container.querySelector('[data-panel="duration"]');
  const datePanel = container.querySelector('[data-panel="date"]');
  const modeBtns = container.querySelectorAll("[data-mode]");

  modeBtns.forEach((btn) => {
    btn.addEventListener("click", (event) => {
      event.stopPropagation();
      mode = btn.getAttribute("data-mode") || "duration";
      modeBtns.forEach((b) =>
        b.classList.toggle("is-active", b.getAttribute("data-mode") === mode)
      );
      durationPanel.style.display = mode === "duration" ? "flex" : "none";
      datePanel.style.display = mode === "date" ? "flex" : "none";
      errorEl.textContent = "";
    });
  });

  container
    .querySelector('[data-action="cancel"]')
    .addEventListener("click", () => Spicetify.PopupModal?.hide?.());

  container
    .querySelector('[data-action="submit"]')
    .addEventListener("click", () => {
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
    isLarge: false,
  });
}
