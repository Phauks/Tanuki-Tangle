/**
 * Stand-in for the shared app settings. The match server's pull request adds
 * packages/config ("@game/config") as the single place the app's name lives;
 * once it merges, this file should re-export from there instead:
 *
 *   export { appConfig } from "@game/config";
 *
 * Until then this is the only place the name appears in the client.
 */
export const appConfig = {
  displayName: "Tanuki Tangle",
};
