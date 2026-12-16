<script lang="ts">
  /**
   * The start screen, laid out like a video game's main menu. The left column
   * is the menu: the page's title, a Back button on every submenu (Escape
   * goes back too), and the page's choices under it. The right
   * side always shows what the next game is played with (board, rules, cards).
   *
   *   Main Menu → New Game → Local Game / Online Game / CPU
   *             → Design → Design Card / Design Map
   *             → Join Game · History · Changelog · Settings
   */
  import { listPublicRooms } from "@game/protocol/client";
  import { normalizeRoomCode, type PublicRoom } from "@game/protocol";
  import { LEVEL_ORDER } from "@game/opponent";
  import Dropdown from "../ui/Dropdown.svelte";
  import Toggle from "../ui/Toggle.svelte";
  import { validateConfig } from "@game/rules";
  import type { BoardDefinition, CardDefinition, MatchConfig } from "@game/rules";
  import { fly } from "svelte/transition";
  import { t } from "../i18n/index.svelte";
  import { buildConfig } from "../match";
  import { motionAllowed } from "../scene/settings.svelte";
  import { PLAYER_COLORS, opponentColor, pickMyColor, playerColors, type PlayerColor } from "../seat-colors.svelte";
  import SettingsPanel from "../SettingsPanel.svelte";
  import type { Preferences, SoundSettings } from "../storage";
  import GameSettings from "./GameSettings.svelte";
  import RoomCode from "./RoomCode.svelte";

  /** Screens outside the menu that a main menu item opens. */
  export type Elsewhere = "cards" | "maps" | "history" | "changelog";

  interface Props {
    prefs: Preferences;
    levels: SoundSettings;
    maps: BoardDefinition[];
    customCards: CardDefinition[];
    onstart: (config: MatchConfig, online?: { public: boolean; label: string }) => void;
    onfind: (config: MatchConfig) => void;
    onjoin: (code: string, spectate: boolean) => void;
    onopen: (screen: Elsewhere) => void;
    /** An online room is being made or looked for. */
    busy?: boolean;
    failure?: string;
  }

  let { prefs = $bindable(), levels = $bindable(), maps, customCards, onstart, onfind, onjoin, onopen, busy = false, failure = "" }: Props = $props();

  type Page = "main" | "new" | "local" | "cpu" | "online" | "join" | "design" | "settings";
  let stack = $state<Page[]>(["main"]);
  const page = $derived(stack[stack.length - 1] ?? "main");
  /** Which way the pages slide: forward into a submenu, or back out of one. */
  let direction = $state(1);

  const titles: Record<Page, Parameters<typeof t>[0]> = {
    main: "menu.title",
    new: "menu.newGame",
    local: "menu.localGame",
    cpu: "menu.cpu",
    online: "menu.onlineGame",
    join: "menu.joinGame",
    design: "menu.design",
    settings: "menu.settings",
  };

  function open(next: Page) {
    direction = 1;
    stack = [...stack, next];
    if (next === "local") prefs.opponent = "local";
    if (next === "cpu") prefs.opponent = "computer";
    if (next === "online") prefs.opponent = "online";
    if (next === "join") void loadRooms();
  }

  function backTo(depth: number) {
    if (depth >= stack.length - 1) return;
    direction = -1;
    stack = stack.slice(0, depth + 1);
  }

  function onkey(e: KeyboardEvent) {
    // Escape steps back, unless it is closing something else first, or typing.
    if (e.key === "Escape" && !e.defaultPrevented && !(e.target instanceof HTMLInputElement)) backTo(stack.length - 2);
  }

  const slide = (node: Element) => fly(node, { x: 40 * direction, duration: motionAllowed() ? 220 : 0 });

  // What the game settings make, and why a game can't start if it can't.
  const built = $derived(buildConfig(prefs, maps, customCards));
  const problem = $derived(
    !built.config ? (built.usableCount < 5 ? t("setup.tooFewCards") : t("setup.cannotStart")) : validateConfig(built.config).length ? t("setup.cannotStart") : "",
  );
  const config = $derived(built.config && !problem ? ($state.snapshot(built.config) as MatchConfig) : null);

  // Online hosting.
  let publicRoom = $state(false);
  let roomLabel = $state("");

  // Joining.
  let code = $state("");
  let codeProblem = $state("");
  function join(spectate: boolean, typed = code) {
    const normal = normalizeRoomCode(typed);
    if (!normal) {
      codeProblem = t("online.join.badCode");
      return;
    }
    codeProblem = "";
    onjoin(normal, spectate);
  }

  let rooms = $state<PublicRoom[] | null>(null);
  let roomsProblem = $state("");
  async function loadRooms() {
    roomsProblem = "";
    try {
      rooms = (await listPublicRooms()).rooms;
    } catch (error) {
      console.warn(error);
      rooms = [];
      roomsProblem = t("menu.roomsFailed");
    }
  }

  const items: { label: Parameters<typeof t>[0]; go: () => void }[] = [
    { label: "menu.newGame", go: () => open("new") },
    { label: "menu.joinGame", go: () => open("join") },
    { label: "menu.design", go: () => open("design") },
    { label: "menu.history", go: () => onopen("history") },
    { label: "menu.changelog", go: () => onopen("changelog") },
    { label: "menu.settings", go: () => open("settings") },
  ];
  const designs: { label: Parameters<typeof t>[0]; go: () => void }[] = [
    { label: "menu.designCard", go: () => onopen("cards") },
    { label: "menu.designMap", go: () => onopen("maps") },
  ];
  const modes: { label: Parameters<typeof t>[0]; page: Page }[] = [
    { label: "menu.localGame", page: "local" },
    { label: "menu.onlineGame", page: "online" },
    { label: "menu.cpu", page: "cpu" },
  ];
</script>

<svelte:window onkeydown={onkey} />

{#snippet swatches(label: string, chosen: PlayerColor, colors: readonly PlayerColor[], pick: (color: PlayerColor) => void)}
  <div class="field" role="radiogroup" aria-label={label}>
    <span>{label}</span>
    <span class="swatches">
      {#each colors as color (color)}
        <button
          type="button"
          role="radio"
          class="swatch"
          style:--swatch="var(--seat-{color})"
          aria-checked={chosen === color}
          aria-label={t(`colors.${color}`)}
          title={t(`colors.${color}`)}
          onclick={() => pick(color)}
        ></button>
      {/each}
    </span>
  </div>
{/snippet}

{#snippet startButton(label: string, onclick: () => void)}
  {#if problem || failure}<p class="problem" role="alert">{problem || failure}</p>{/if}
  <button class="primary start" type="button" disabled={!config || busy} {onclick}>{label}</button>
{/snippet}

<div class="menu-screen">
  <nav class="menu" aria-label={t("menu.label")}>
    <div class="head">
      {#if stack.length > 1}
        <button type="button" class="back" onclick={() => backTo(stack.length - 2)}><span aria-hidden="true">‹</span> {t("menu.back")}</button>
      {/if}
      <h2>{t(titles[page])}</h2>
    </div>

    {#key page}
      <div class="page" in:slide>
        {#if page === "main"}
          <ul class="items">
            {#each items as item (item.label)}
              <li><button type="button" class="item" onclick={item.go}>{t(item.label)}</button></li>
            {/each}
          </ul>
        {:else if page === "design"}
          <ul class="items">
            {#each designs as item (item.label)}
              <li><button type="button" class="item" onclick={item.go}>{t(item.label)}</button></li>
            {/each}
          </ul>
        {:else if page === "new"}
          <ul class="items">
            {#each modes as mode (mode.page)}
              <li><button type="button" class="item" onclick={() => open(mode.page)}>{t(mode.label)}</button></li>
            {/each}
          </ul>
        {:else if page === "local"}
          {@render swatches(t("setup.firstColor"), playerColors.mine, PLAYER_COLORS, pickMyColor)}
          {@render swatches(
            t("setup.guestColor"),
            opponentColor(prefs.guestColor as PlayerColor),
            PLAYER_COLORS.filter((c) => c !== playerColors.mine),
            (c) => (prefs.guestColor = c),
          )}
          <p class="hint">{t("setup.twoPlayersHint")}</p>
          {@render startButton(t("setup.start"), () => config && onstart(config))}
        {:else if page === "cpu"}
          {@render swatches(t("settings.yourColor"), playerColors.mine, PLAYER_COLORS, pickMyColor)}
          <Dropdown
            label={t("setup.computerPlays")}
            bind:value={prefs.computerSeat}
            items={[
              { value: "blue", label: t("sides.foxes") },
              { value: "red", label: t("sides.tanuki") },
            ]}
          />
          <div class="field">
            <Dropdown label={t("opponent.difficulty")} bind:value={prefs.level} items={LEVEL_ORDER.map((id) => ({ value: id, label: t(`opponent.levels.${id}`) }))} />
            <span class="hint">{t(`opponent.hints.${prefs.level}`)}</span>
          </div>
          <Dropdown
            label={t("setup.computerColor")}
            bind:value={prefs.computerColor}
            items={[
              { value: "random", label: t("setup.colorRandom") },
              ...PLAYER_COLORS.filter((c) => c !== playerColors.mine).map((color) => ({ value: color, label: t(`colors.${color}`) })),
            ]}
          />
          {@render startButton(t("setup.start"), () => config && onstart(config))}
        {:else if page === "online"}
          {@render swatches(t("settings.yourColor"), playerColors.mine, PLAYER_COLORS, pickMyColor)}
          <Toggle label={t("menu.publicRoom")} hint={t("menu.publicRoomHint")} bind:checked={publicRoom} />
          {#if publicRoom}
            <label class="field">
              {t("menu.roomLabel")}
              <input bind:value={roomLabel} maxlength="60" placeholder={t("menu.roomLabelPlaceholder")} />
            </label>
          {/if}
          {@render startButton(busy ? t("online.creating") : t("menu.createRoom"), () => config && onstart(config, { public: publicRoom, label: roomLabel.trim() }))}
          <p class="or">{t("menu.orFind")}</p>
          <button type="button" class="find" disabled={!config || busy} onclick={() => config && onfind(config)}>
            {busy ? t("menu.findingPlayer") : t("menu.findPlayer")}
          </button>
          <p class="hint">{t("menu.findPlayerHint")}</p>
          <p class="hint">{t("online.nameInSettings")}</p>
        {:else if page === "join"}
          <form
            class="join"
            onsubmit={(e) => {
              e.preventDefault();
              join(false);
            }}
          >
            <RoomCode bind:value={code} />
            {#if codeProblem}<p class="problem" role="alert">{codeProblem}</p>{/if}
            <div class="row">
              <button type="submit" class="primary">{t("online.join.play")}</button>
              <button type="button" onclick={() => join(true)}>{t("online.join.watch")}</button>
            </div>
          </form>
          <div class="rooms">
            <div class="rooms-head">
              <h3>{t("menu.openRooms")}</h3>
              <button type="button" class="refresh" aria-label={t("menu.refresh")} title={t("menu.refresh")} onclick={loadRooms}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.34-5.66" /><path d="M20 4v5h-5" /></svg>
              </button>
            </div>
            {#if roomsProblem}
              <p class="hint">{roomsProblem}</p>
            {:else if rooms && rooms.length === 0}
              <p class="hint">{t("menu.noRooms")}</p>
            {:else if rooms}
              <ul class="room-list">
                {#each rooms as room (room.code)}
                  <li>
                    {#if room.host.picture}<img class="host-picture" src={room.host.picture} alt="" />{/if}
                    <span class="room-text">
                      <strong>{room.label || t("online.room", { code: room.code })}</strong>
                      <span class="hint">{t("menu.hostedBy", { name: room.host.name || t("menu.someone") })}</span>
                    </span>
                    <button type="button" onclick={() => join(false, room.code)}>{t("online.join.play")}</button>
                  </li>
                {/each}
              </ul>
            {/if}
          </div>
          <p class="hint">{t("online.nameInSettings")}</p>
        {:else if page === "settings"}
          <SettingsPanel bind:levels bind:name={prefs.playerName} />
        {/if}
      </div>
    {/key}
  </nav>

  <GameSettings bind:prefs {maps} {customCards} />
</div>

<style>
  .menu-screen {
    display: grid;
    grid-template-columns: minmax(var(--measure-narrow), var(--measure-column)) minmax(0, 1fr);
    gap: var(--space-5);
    align-items: start;
  }
  .menu {
    display: grid;
    gap: var(--space-3);
    padding: var(--space-4);
    border: var(--keyline) solid var(--ink);
    border-radius: var(--radius);
    background: var(--surface);
    box-shadow: var(--shadow-print);
    overflow: hidden;
  }
  /* The menu's title, with a Back button in front of it on every submenu. */
  .head {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: 0 0 var(--space-2);
    border-bottom: var(--keyline) solid var(--ink);
  }
  .back {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    min-height: var(--tap-size);
    padding: 0 var(--space-3);
    border: var(--keyline) solid var(--ink);
    border-radius: var(--radius);
    background: var(--surface);
    box-shadow: var(--shadow-print);
    font-weight: 700;
  }
  h2 {
    margin: 0;
    font-size: var(--text-title-small);
  }
  h3 {
    margin: 0;
    font-size: var(--text-status);
  }
  .page {
    display: grid;
    gap: var(--space-3);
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
    text-align: left;
    padding: var(--space-3) var(--space-4);
    border: var(--keyline) solid var(--ink);
    border-radius: var(--radius);
    background: var(--surface-sunken);
    box-shadow: var(--shadow-print);
    min-height: calc(1.4 * var(--tap-size));
    font-size: var(--text-status);
    font-weight: 700;
  }
  .item:hover,
  .item:focus-visible {
    background: var(--highlight);
  }
  .field {
    display: grid;
    gap: var(--space-1);
  }
  .hint {
    margin: 0;
    font-size: var(--text-small);
    color: var(--muted);
  }
  .problem {
    margin: 0;
    color: var(--red);
  }
  .start,
  .find {
    width: 100%;
    min-height: calc(1.4 * var(--tap-size));
    font-size: var(--text-status);
  }
  .or {
    margin: 0;
    text-align: center;
    color: var(--muted);
  }
  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
  }
  .swatch {
    width: calc(0.8 * var(--tap-size));
    height: calc(0.8 * var(--tap-size));
    padding: 0;
    border: var(--keyline) solid var(--ink);
    border-radius: 50%;
    background: var(--swatch);
  }
  .swatch[aria-checked="true"] {
    box-shadow: 0 0 0 var(--keyline) var(--paper-light), 0 0 0 calc(2 * var(--keyline)) var(--ink);
  }
  .join {
    display: grid;
    gap: var(--space-3);
  }
  .row {
    display: flex;
    gap: var(--space-2);
  }
  .rooms {
    display: grid;
    gap: var(--space-2);
    padding-top: var(--space-3);
    border-top: var(--keyline) solid var(--line);
  }
  .refresh {
    width: var(--tap-size);
    height: var(--tap-size);
    padding: 0;
    display: grid;
    place-items: center;
    border: var(--keyline) solid var(--ink);
    border-radius: 50%;
    background: var(--surface);
  }
  .refresh svg {
    width: 60%;
    height: 60%;
    fill: none;
    stroke: var(--ink);
    stroke-width: 2.4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .rooms-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .room-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: var(--space-2);
  }
  .room-list li {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-2);
    border: var(--keyline) solid var(--ink);
    border-radius: var(--radius);
    background: var(--surface-sunken);
  }
  .host-picture {
    width: var(--tap-size);
    height: var(--tap-size);
    border-radius: 50%;
    border: var(--keyline) solid var(--ink);
    object-fit: cover;
  }
  .room-text {
    flex: 1;
    display: grid;
    min-width: 0;
  }
  /* Narrow screens: the menu on top, the game settings under it. */
  @media (max-width: 52rem) {
    .menu-screen {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
