import { mount } from "svelte";
import App from "./App.svelte";
import { appConfig } from "./app-config";
import "./app.css";

document.title = appConfig.displayName;
const target = document.getElementById("app");
if (!target) throw new Error("Missing #app element.");
export default mount(App, { target });
