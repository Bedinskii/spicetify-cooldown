import cssText from "../styles.css";

export function injectStyles() {
  if (document.getElementById("cooldown-styles")) return;
  const style = document.createElement("style");
  style.id = "cooldown-styles";
  style.textContent = cssText;
  document.head.appendChild(style);
}
