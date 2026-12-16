<script lang="ts">
  /**
   * The menu during a game: give up the game, go back to the main menu, and
   * the settings that matter mid-game (sound, the scene, the computer's pace).
   * In an online game it also lists the player's other online games, to switch to.
   */
  import { t } from "../i18n/index.svelte";
  import { myGames } from "../my-games.svelte";
  import MyGamesList from "../MyGamesList.svelte";
  import { session } from "../session.svelte";
  import SettingsPanel from "../SettingsPanel.svelte";
  import type { SoundSettings } from "../storage";

  interface Props {
    levels: SoundSettings;
    name: string;
    /** Leave the game for the main menu. */
    onleave: () => void;
    /** The online room on screen, if any. */
    room?: string | null;
    /** Go to another of the player's online games. */
    onswitch?: (code: string) => void;
  }

  let { levels = $bindable(), name = $bindable(), onleave, room = null, onswitch }: Props = $props();

  const otherGames = $derived(myGames.list.some((g) => g.code !== room));

  function switchTo(code: string) {
    open = false;
    onswitch?.(code);
  }

  let open = $state(false);
  let confirmConcede = $state(false);
  let root: HTMLDivElement | undefined = $state();

  function toggle() {
    open = !open;
    confirmConcede = false;
  }

  function concede() {
    if (!confirmConcede) {
      confirmConcede = true;
      return;
    }
    session.concede?.();
    confirmConcede = false;
    open = false;
  }

  function onWindowPointer(e: PointerEvent) {
    if (open && root && !root.contains(e.target as Node)) open = false;
  }

  function onWindowKey(e: KeyboardEvent) {
    if (open && e.key === "Escape") open = false;
  }
</script>

<svelte:window onpointerdown={onWindowPointer} onkeydown={onWindowKey} />

<div class="game-menu" bind:this={root}>
  <button type="button" class="menu-button" aria-expanded={open} aria-haspopup="true" onclick={toggle}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
    {t("menu.gameMenu")}
  </button>

  {#if open}
    <div class="panel" role="dialog" aria-label={t("menu.gameMenu")}>
      <div class="actions">
        <button type="button" onclick={onleave}>{t("menu.toMainMenu")}</button>
        {#if session.concede}
          <button type="button" class="danger" onclick={concede}>
            {confirmConcede ? t("settings.concedeConfirm") : t("settings.concede")}
          </button>
        {/if}
      </div>
      {#if onswitch && otherGames}
        <section class="games" aria-label={t("myGames.others")}>
          <h3>{t("myGames.others")}</h3>
          <MyGamesList current={room} showEmpty={false} onopen={switchTo} />
        </section>
      {/if}
      <SettingsPanel bind:levels bind:name player={false} />
    </div>
  {/if}
</div>

<style>
  .game-menu {
    position: relative;
  }
  .menu-button {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--tap-size);
    border: var(--keyline) solid var(--ink);
    border-radius: var(--radius);
    background: var(--surface);
    box-shadow: var(--shadow-print);
    font-weight: 700;
  }
  .menu-button svg {
    width: 1.2em;
    height: 1.2em;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.4;
    stroke-linecap: round;
  }
  .menu-button[aria-expanded="true"] {
    background: var(--ink);
    color: var(--paper-light);
  }
  .panel {
    position: absolute;
    right: 0;
    top: calc(100% + var(--space-2));
    z-index: 50;
    width: min(22rem, calc(100vw - 2 * var(--space-4)));
    max-height: calc(100dvh - 6rem);
    overflow: auto;
    display: grid;
    gap: var(--space-3);
    padding: var(--space-3);
    border: var(--keyline) solid var(--ink);
    border-radius: var(--radius);
    background: var(--surface);
    box-shadow: var(--shadow-print);
  }
  .actions {
    display: grid;
    gap: var(--space-2);
    padding-bottom: var(--space-3);
    border-bottom: var(--keyline) solid var(--line);
  }
  .games {
    padding-bottom: var(--space-3);
    border-bottom: var(--keyline) solid var(--line);
  }
  .games h3 {
    margin: 0;
    font-size: var(--text-small);
  }
  .danger {
    color: var(--red);
    border-color: var(--red);
    font-weight: 600;
  }
</style>
