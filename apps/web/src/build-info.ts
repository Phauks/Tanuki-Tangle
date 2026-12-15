/**
 * Which build of the client is running: its version, the commit it was built
 * from and when. Vite fills in __BUILD_INFO__ at build time (vite.config.ts).
 */
import { appConfig } from "./app-config";

export interface BuildInfo {
  version: string;
  /** Full commit hash, or null when the build couldn't tell. */
  commit: string | null;
  branch: string | null;
  /** When the build ran, as an ISO 8601 time. */
  builtAt: string;
}

declare const __BUILD_INFO__: BuildInfo;

export const buildInfo: BuildInfo = __BUILD_INFO__;

/** The commit's first seven characters, the usual short form. */
export const shortCommit: string | null = buildInfo.commit?.slice(0, 7) ?? null;

/** The commit's page in the source repository, or null without a commit. */
export const commitUrl: string | null = buildInfo.commit
  ? `${appConfig.repository}/commit/${buildInfo.commit}`
  : null;

/** The build time in the reader's language and time zone. */
export function formatBuildTime(language: string): string {
  return new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "short" }).format(
    new Date(buildInfo.builtAt),
  );
}
