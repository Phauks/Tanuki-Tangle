/**
 * The one place the app's name and address live.
 *
 * Every other package reads these values from here, so renaming the game is a
 * change to app.json alone. The Wrangler file for the server is generated from
 * the same JSON by scripts/write-wrangler-config.mjs.
 */
import app from "../app.json";

export interface AppConfig {
  /** The name players see, in titles and text. */
  displayName: string;
  /** One sentence for page descriptions and link previews. */
  shortDescription: string;
  /** The Cloudflare Worker's name. Changing it creates a new Worker with empty match storage. */
  workerName: string;
  /** The public hostname the Worker serves. */
  hostname: string;
  /** The source repository's web address, for linking a build to its commit. */
  repository: string;
}

export const appConfig: Readonly<AppConfig> = Object.freeze({ ...app });
