import { mount } from "svelte";
import App from "./App.svelte";
import { appConfig } from "./app-config";
import { recoverMissingStyles } from "./pwa/missing-styles";
import UpdatePrompt from "./pwa/UpdatePrompt.svelte";
import "./app.css";

document.title = appConfig.displayName;
const target = document.getElementById("app");
if (!target) throw new Error("Missing #app element.");

// A page that came without its stylesheet clears its offline copy and reloads
// instead of starting (see pwa/missing-styles.ts).
if (!recoverMissingStyles()) {
  mount(App, { target });
  // Offline support and the "new version" notice live outside the game's own markup.
  mount(UpdatePrompt, { target: document.body });
}
