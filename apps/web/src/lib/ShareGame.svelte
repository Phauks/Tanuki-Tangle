<script lang="ts">
  /**
   * The "Share game" button. It makes a link that opens the game as a replay
   * (see share.ts), then hands it to the device's share sheet where there is
   * one (phones, tablets, some desktops) or copies it to the clipboard. If
   * neither works, it shows the link to copy by hand.
   */
  import { appConfig } from "../app-config";
  import { t } from "./i18n/index.svelte";
  import { shareLink } from "./share";
  import type { SharedGame } from "./share";
  import { seatName } from "./words";

  interface Props {
    /** The game to share, or null when it can't be had right now (the server is unreachable, say). */
    load: () => SharedGame | null | Promise<SharedGame | null>;
    /** Look of the button: "primary" stands out at the end of a game. */
    variant?: "primary" | "plain";
  }

  let { load, variant = "plain" }: Props = $props();

  let busy = $state(false);
  let note = $state("");
  let link = $state("");

  function message(game: SharedGame): string {
    const s = game.record.status;
    const result = s.kind === "finished" && s.winner ? t("history.won", { seat: seatName(s.winner) }) : t("share.drawn");
    return t("share.text", { result, count: game.record.actions.length });
  }

  async function share() {
    busy = true;
    note = "";
    link = "";
    try {
      const game = await load();
      if (!game) {
        note = t("share.notReady");
        return;
      }
      const url = await shareLink(game);
      const data: ShareData = { title: t("share.title", { app: appConfig.displayName }), text: message(game), url };
      if (typeof navigator.share === "function" && (navigator.canShare?.(data) ?? true)) {
        try {
          await navigator.share(data);
          note = t("share.shared");
          return;
        } catch (error) {
          // The player closed the share sheet: nothing more to do.
          if (error instanceof DOMException && error.name === "AbortError") return;
          // Otherwise fall through to copying.
        }
      }
      try {
        await navigator.clipboard.writeText(url);
        note = t("share.copied");
      } catch {
        note = t("share.copyBelow");
        link = url;
      }
    } catch (error) {
      console.warn(error);
      note = t("share.notReady");
    } finally {
      busy = false;
    }
  }

  function selectAll(event: Event) {
    (event.currentTarget as HTMLInputElement).select();
  }
</script>

<span class="share">
  <button type="button" class="share-button" class:primary={variant === "primary"} disabled={busy} onclick={share}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 12v8h14v-8" /></svg>
    {busy ? t("share.busy") : t("share.button")}
  </button>
  {#if note}<span class="note" role="status">{note}</span>{/if}
  {#if link}
    <input class="link" type="text" readonly value={link} aria-label={t("share.linkLabel")} onfocus={selectAll} />
  {/if}
</span>

<style>
  .share {
    display: inline-flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
  }
  .share-button {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
  }
  .share-button svg {
    width: 1.2em;
    height: 1.2em;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .note {
    font-size: var(--text-small);
    color: var(--muted);
  }
  .link {
    min-width: 0;
    width: 100%;
    font-size: var(--text-small);
  }
</style>
