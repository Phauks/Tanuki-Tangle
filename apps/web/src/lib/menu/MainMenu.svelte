<script lang="ts">
  /**
   * The start screen, laid out like a video game's main menu: a menu column on
   * the left that opens submenus (with Back), and on the right a preview of the
   * board the next game will use.
   *
   *   Main menu → New game → Against the computer / Two players here / Host online → Game setup
   *             → Join a game (room code, play or watch)
   */
  import { createInitialState } from "@game/rules";
  import type { BoardDefinition, CardDefinition, MatchConfig } from "@game/rules";
  import { fly } from "svelte/transition";
  import Board from "../Board.svelte";
  import { t } from "../i18n/index.svelte";
  import JoinMatch from "../JoinMatch.svelte";
  import { buildConfig } from "../match";
  import { motionAllowed } from "../scene/settings.svelte";
  import Setup from "../Setup.svelte";
  import type { Preferences } from "../storage";

  interface Props {
    prefs: Preferences;
    maps: BoardDefinition[];
    customCards: CardDefinition[];
    onstart: (config: MatchConfig) => void;
    onjoin: (code: string, spectate: boolean) => void;
    busy?: boolean;
    failure?: string;
  }

  let { prefs = $bindable(), maps, customCards, onstart, onjoin, busy = false, failure = "" }: Props = $props();

  type Page = "main" | "new" | "setup" | "join";
  let stack = $state<Page[]>(["main"]);
  const page = $derived(stack[stack.length - 1] ?? "main");
  /** Which way the pages slide: forward into a submenu, or back out of one. */
  let direction = $state(1);

  function open(next: Page) {
    direction = 1;
    stack = [...stack, next];
  }

  function back() {
    if (stack.length < 2) return;
    direction = -1;
    stack = stack.slice(0, -1);
  }

  function choose(opponent: Preferences["opponent"]) {
    prefs.opponent = opponent;
    open("setup");
  }

  function onkey(e: KeyboardEvent) {
    // Escape steps back, unless it is closing something else first (a menu, a picker).
    if (e.key === "Escape" && !e.defaultPrevented && !(e.target instanceof HTMLInputElement)) back();
  }

  const slide = (node: Element) => fly(node, { x: 40 * direction, duration: motionAllowed() ? 220 : 0 });

  // The preview shows the starting position of the game these settings would make.
  const preview = $derived.by(() => {
    const built = buildConfig(prefs, maps, customCards);
    if (!built.config) return null;
    try {
      return createInitialState(built.config, "preview");
    } catch {
      return null;
    }
  });

  const setupTitle = $derived(
    prefs.opponent === "online" ? t("menu.hostOnline") : prefs.opponent === "computer" ? t("menu.vsComputer") : t("menu.twoPlayers"),
  );
  const none = new Set<string>();
</script>

<svelte:window onkeydown={onkey} />

<div class="menu-screen" class:wide={page === "setup"}>
  <nav class="menu" aria-label={t("menu.label")}>
    {#key page}
      <div class="page" in:slide>
        {#if page === "main"}
          <h2>{t("menu.title")}</h2>
          <ul class="items">
            <li>
              <button type="button" class="item" onclick={() => open("new")}>
                <span class="item-name">{t("menu.newGame")}</span>
                <span class="item-hint">{t("menu.newGameHint")}</span>
              </button>
            </li>
            <li>
              <button type="button" class="item" onclick={() => open("join")}>
                <span class="item-name">{t("menu.joinGame")}</span>
                <span class="item-hint">{t("menu.joinGameHint")}</span>
              </button>
            </li>
          </ul>
        {:else}
          <div class="page-head">
            <button type="button" class="back" onclick={back}>
              <span aria-hidden="true">←</span>
              {t("menu.back")}
            </button>
            <h2>{page === "new" ? t("menu.newGame") : page === "join" ? t("menu.joinGame") : setupTitle}</h2>
          </div>
          {#if page === "new"}
            <ul class="items">
              <li>
                <button type="button" class="item" onclick={() => choose("computer")}>
                  <span class="item-name">{t("menu.vsComputer")}</span>
                  <span class="item-hint">{t("menu.vsComputerHint")}</span>
                </button>
              </li>
              <li>
                <button type="button" class="item" onclick={() => choose("local")}>
                  <span class="item-name">{t("menu.twoPlayers")}</span>
                  <span class="item-hint">{t("menu.twoPlayersHint")}</span>
                </button>
              </li>
              <li>
                <button type="button" class="item" onclick={() => choose("online")}>
                  <span class="item-name">{t("menu.hostOnline")}</span>
                  <span class="item-hint">{t("menu.hostOnlineHint")}</span>
                </button>
              </li>
            </ul>
          {:else if page === "setup"}
            <Setup bind:prefs {maps} {customCards} {onstart} {busy} {failure} />
          {:else}
            <JoinMatch bind:name={prefs.playerName} showName={false} {onjoin} titled={false} />
          {/if}
        {/if}
      </div>
    {/key}
  </nav>

  <aside class="preview" aria-label={t("menu.preview")}>
    <span class="preview-label">{t("menu.preview")}</span>
    {#if preview}
      <Board
        board={preview.board}
        pieces={preview.pieces}
        selected={null}
        targets={none}
        revealTargets={none}
        spiritTargets={none}
        clickable={none}
        ninja={null}
        lastMove={null}
        oncell={() => {}}
      />
      <p class="preview-note">{t("menu.previewNote")}</p>
    {:else}
      <p class="preview-note">{t("menu.previewNone")}</p>
    {/if}
  </aside>
</div>

<style>
  .menu-screen {
    --menu-width: 24rem;
    display: grid;
    grid-template-columns: minmax(0, var(--menu-width)) minmax(0, 1fr);
    gap: var(--space-5);
    align-items: start;
  }
  .menu-screen.wide {
    --menu-width: 36rem;
  }
  .menu {
    background: var(--surface);
    border: var(--keyline) solid var(--ink);
    border-radius: var(--radius);
    box-shadow: var(--shadow-print);
    padding: var(--space-4);
    overflow: hidden;
  }
  .page {
    display: grid;
    gap: var(--space-3);
  }
  h2 {
    margin: 0;
    font-size: var(--text-title-small);
  }
  .page-head {
    display: grid;
    gap: var(--space-2);
    justify-items: start;
  }
  .back {
    border-color: transparent;
    background: transparent;
    padding-left: 0;
    color: var(--muted);
    min-height: var(--tap-size);
  }
  .items {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: var(--space-3);
  }
  .item {
    width: 100%;
    display: grid;
    gap: var(--space-1);
    text-align: left;
    padding: var(--space-3) var(--space-4);
    border: var(--keyline) solid var(--ink);
    border-radius: var(--radius);
    background: var(--surface-sunken);
    box-shadow: var(--shadow-print);
    min-height: calc(1.6 * var(--tap-size));
  }
  .item:hover,
  .item:focus-visible {
    background: var(--highlight);
  }
  .item-name {
    font-size: var(--text-status);
    font-weight: 700;
  }
  .item-hint {
    font-size: var(--text-small);
    color: var(--muted);
  }
  .preview {
    display: grid;
    justify-items: center;
    gap: var(--space-2);
    position: sticky;
    top: var(--space-3);
    --board-max-w: 100%;
    --board-max-h: calc(100dvh - 12rem);
  }
  .preview-label {
    font-size: var(--text-label);
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.08em;
  }
  .preview-note {
    margin: 0;
    font-size: var(--text-small);
    color: var(--muted);
    text-align: center;
  }
  /* Narrow screens: the menu on top, the preview under it. */
  @media (max-width: 52rem) {
    .menu-screen,
    .menu-screen.wide {
      grid-template-columns: minmax(0, 1fr);
    }
    .preview {
      position: static;
      --board-max-h: 60dvh;
    }
  }
</style>
