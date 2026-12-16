<script lang="ts">
  /**
   * The start screen, laid out like a video game's main menu. The left column
   * is the menu: the page's title, a Back button on every submenu (Escape
   * goes back too), and the page's choices under it. The right
   * side always shows what the next game is played with (board, rules, cards).
   *
   *   Main Menu → New Game → Local Game / Online Game / CPU
   *             → Design → Design Card / Design Map
   *             → Join Game · Rules · History · Changelog · Settings
   *   (Your games comes first once the player is in an online game.)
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
  import { ANIMALS, PLAYER_COLORS, opponentColor, pickMyAnimal, pickMyColor, playerAnimal, playerColors, showSeats, type PlayerColor } from "../seat-colors.svelte";
  import AnimalPicker from "../ui/AnimalPicker.svelte";
  import ColorPicker from "../ui/ColorPicker.svelte";
  import SettingsPanel from "../SettingsPanel.svelte";
  import type { Preferences, SoundSettings } from "../storage";
  import Changelog from "../Changelog.svelte";
  import RulesGuide from "../rules/RulesGuide.svelte";
  import History from "../History.svelte";
  import { myGames } from "../my-games.svelte";
  import YourGames from "../YourGames.svelte";
  import type { SavedGame } from "../storage";
  import IconButton from "../ui/IconButton.svelte";
  import Panel from "../ui/Panel.svelte";
  import GamePreview from "./GamePreview.svelte";
  import GameSettings from "./GameSettings.svelte";
  import TextField from "../ui/TextField.svelte";
  import { menuState, type MenuPage, type MenuSide } from "./menu-state.svelte";
  import RoomCode from "./RoomCode.svelte";

  /** Screens outside the menu that a main menu item opens. */
  export type Elsewhere = "cards" | "maps";

  interface Props {
    prefs: Preferences;
    levels: SoundSettings;
    maps: BoardDefinition[];
    customCards: CardDefinition[];
    onstart: (config: MatchConfig, online?: { public: boolean; label: string }) => void;
    onfind: (config: MatchConfig) => void;
    onjoin: (code: string, spectate: boolean) => void;
    onopen: (screen: Elsewhere) => void;
    /** Watch a saved game from History. */
    onwatch: (game: SavedGame) => void;
    /** An online room is being made or looked for. */
    busy?: boolean;
    failure?: string;
  }

  let { prefs = $bindable(), levels = $bindable(), maps, customCards, onstart, onfind, onjoin, onopen, onwatch, busy = false, failure = "" }: Props = $props();

  type Page = MenuPage;
  const page = $derived(menuState.stack[menuState.stack.length - 1] ?? "main");
  /** The other player's animal: with two drawn so far, whichever one isn't yours. */
  const otherAnimal = $derived(ANIMALS.find((animal) => animal !== playerAnimal.mine) ?? playerAnimal.mine);

  /** Pages that set up a game: the menu column widens to hold the game's choices. */
  const setupPage = $derived(page === "local" || page === "cpu" || page === "online");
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
  };

  function open(next: Page) {
    direction = 1;
    menuState.stack = [...menuState.stack, next];
    menuState.side = "game";
    if (next === "local") prefs.opponent = "local";
    if (next === "cpu") prefs.opponent = "computer";
    if (next === "online") prefs.opponent = "online";
    if (next === "join") void loadRooms();
  }

  function backTo(depth: number) {
    if (depth >= menuState.stack.length - 1) return;
    direction = -1;
    menuState.stack = menuState.stack.slice(0, depth + 1);
  }

  function onkey(e: KeyboardEvent) {
    // Escape steps back, unless it is closing something else first, or typing.
    if (e.key === "Escape" && !e.defaultPrevented && !(e.target instanceof HTMLInputElement)) backTo(menuState.stack.length - 2);
  }

  /*
   * The preview shows the game about to be played: you at the bottom in your
   * colour and animal, the other side in the computer's or second player's
   * colour (a random pick shows as the usual other colour until the game starts).
   */
  $effect.pre(() => {
    const wanted = prefs.opponent === "computer" ? prefs.computerColor : prefs.opponent === "local" ? prefs.guestColor : null;
    showSeats("red", wanted && wanted !== "random" ? (wanted as PlayerColor) : undefined);
  });

  /** What opens on the right (the preview, History, Changelog, Settings) slides in from the right edge. */
  const sideIn = (node: Element) => fly(node, { x: 80, duration: motionAllowed() ? 260 : 0 });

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

  /** Show the Rules, History, Changelog or Settings on the right, or back to the game's settings. */
  function show(side: MenuSide) {
    menuState.side = menuState.side === side ? "game" : side;
  }
  const items: { label: Parameters<typeof t>[0]; go: () => void; side?: MenuSide }[] = $derived([
    // Only once the player has an online game to go back to.
    ...(myGames.list.length > 0 ? [{ label: "myGames.title" as const, go: () => show("games"), side: "games" as const }] : []),
    { label: "menu.newGame", go: () => open("new") },
    { label: "menu.joinGame", go: () => open("join") },
    { label: "menu.design", go: () => open("design") },
    { label: "menu.rules", go: () => show("rules"), side: "rules" },
    { label: "menu.history", go: () => show("history"), side: "history" },
    { label: "menu.changelog", go: () => show("changelog"), side: "changelog" },
    { label: "menu.settings", go: () => show("settings"), side: "settings" },
  ]);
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

{#snippet you(colorLabel: string)}
  <ColorPicker label={colorLabel} value={playerColors.mine} colors={PLAYER_COLORS} onpick={(c) => pickMyColor(c as PlayerColor)} />
  <AnimalPicker label={t("setup.yourAnimal")} value={playerAnimal.mine} onpick={pickMyAnimal} />
{/snippet}

{#snippet startButton(label: string, onclick: () => void)}
  {#if problem || failure}<p class="problem" role="alert">{problem || failure}</p>{/if}
  <button class="primary start" type="button" disabled={!config || busy} {onclick}>{label}</button>
{/snippet}

{#snippet localPlayers()}
  {@render you(t("setup.firstColor"))}
  <ColorPicker
    label={t("setup.guestColor")}
    value={opponentColor(prefs.guestColor as PlayerColor)}
    colors={PLAYER_COLORS}
    taken={playerColors.mine}
    onpick={(c) => (prefs.guestColor = c)}
  />
  <AnimalPicker label={t("setup.guestAnimal")} value={otherAnimal} taken={playerAnimal.mine} onpick={() => {}} />
  <p class="hint">{t("setup.twoPlayersHint")}</p>
{/snippet}

{#snippet cpuPlayers()}
  {@render you(t("settings.yourColor"))}
  <ColorPicker
    label={t("setup.computerColor")}
    value={prefs.computerColor === "random" ? "random" : opponentColor(prefs.computerColor as PlayerColor)}
    colors={PLAYER_COLORS}
    taken={playerColors.mine}
    random
    onpick={(c) => (prefs.computerColor = c)}
  />
  <AnimalPicker label={t("setup.computerAnimal")} value={otherAnimal} taken={playerAnimal.mine} onpick={() => {}} />
  <Dropdown
    label={t("opponent.difficulty")}
    hint={t(`opponent.hints.${prefs.level}`)}
    bind:value={prefs.level}
    items={LEVEL_ORDER.map((id) => ({ value: id, label: t(`opponent.levels.${id}`) }))}
  />
{/snippet}

{#snippet onlinePlayers()}
  {@render you(t("settings.yourColor"))}
  <Toggle label={t("menu.publicRoom")} hint={t("menu.publicRoomHint")} bind:checked={publicRoom} />
  {#if publicRoom}
    <TextField label={t("menu.roomLabel")} bind:value={roomLabel} maxlength={60} placeholder={t("menu.roomLabelPlaceholder")} />
  {/if}
  <p class="hint">{t("menu.findPlayerHint")}</p>
  <p class="hint">{t("online.nameInSettings")}</p>
{/snippet}

{#snippet setupFooter()}
  {#if page === "online"}
    {#if problem || failure}<p class="problem" role="alert">{problem || failure}</p>{/if}
    <div class="online-start">
      <button class="primary start" type="button" disabled={!config || busy} onclick={() => config && onstart(config, { public: publicRoom, label: roomLabel.trim() })}>
        {busy ? t("online.creating") : t("menu.createRoom")}
      </button>
      <button type="button" class="find" disabled={!config || busy} onclick={() => config && onfind(config)}>
        {busy ? t("menu.findingPlayer") : t("menu.findPlayer")}
      </button>
    </div>
  {:else}
    {@render startButton(t("setup.start"), () => config && onstart(config))}
  {/if}
{/snippet}

<div class="menu-screen" class:setup={setupPage}>
  <div class="menu">
  <Panel
    nav
    title={t(titles[page])}
    onback={menuState.stack.length > 1 ? () => backTo(menuState.stack.length - 2) : undefined}
    footer={setupPage ? setupFooter : undefined}
  >
    {#key page}
      <div class="page" in:slide>
        {#if page === "main"}
          <ul class="items">
            {#each items as item (item.label)}
              <li>
                <button type="button" class="item" class:open={!!item.side && menuState.side === item.side} aria-pressed={item.side ? menuState.side === item.side : undefined} onclick={item.go}>{t(item.label)}</button>
              </li>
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
          <GameSettings bind:prefs {maps} {customCards} players={localPlayers} />
        {:else if page === "cpu"}
          <GameSettings bind:prefs {maps} {customCards} players={cpuPlayers} />
        {:else if page === "online"}
          <GameSettings bind:prefs {maps} {customCards} players={onlinePlayers} />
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
              <IconButton icon="refresh" label={t("menu.refresh")} onclick={loadRooms} />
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
        {/if}
      </div>
    {/key}
  </Panel>
  </div>

  {#if menuState.side === "games" && myGames.list.length > 0}
    <div class="side" in:sideIn><YourGames onopen={(code) => onjoin(code, false)} /></div>
  {:else if menuState.side === "rules"}
    <div class="side" in:sideIn><RulesGuide /></div>
  {:else if menuState.side === "history"}
    <div class="side" in:sideIn><History {onwatch} /></div>
  {:else if menuState.side === "changelog"}
    <div class="side" in:sideIn><Changelog /></div>
  {:else if menuState.side === "settings"}
    <div class="side settings-side" in:sideIn>
      <Panel title={t("menu.settings")}><SettingsPanel bind:levels bind:name={prefs.playerName} /></Panel>
    </div>
  {:else}
    <div class="side" in:sideIn><GamePreview {prefs} {maps} {customCards} /></div>
  {/if}
</div>

<style>
  .menu-screen {
    --menu-column: var(--measure-column);
    height: 100%;
    display: grid;
    grid-template-columns: minmax(var(--measure-narrow), var(--menu-column)) minmax(0, 1fr);
    grid-template-rows: minmax(0, 100%);
    gap: var(--space-5);
    align-items: start;
  }
  .menu-screen.setup {
    --menu-column: var(--measure-setup);
  }
  .menu {
    display: flex;
    min-height: 0;
    max-height: 100%;
    overflow: hidden;
  }
  .menu > :global(*) {
    flex: 1;
  }
  /* History, Changelog and Settings open in the right-hand column, as tall as the screen allows. */
  .side {
    display: flex;
    min-height: 0;
    max-height: 100%;
  }
  .side > :global(*) {
    flex: 1;
  }
  .settings-side {
    max-width: var(--measure-setup);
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
  .item.open,
  .item.open:hover {
    background: var(--tab-active-bg);
    color: var(--tab-active-fg);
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
  .online-start {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-2);
  }
  .start,
  .find {
    width: 100%;
    min-height: calc(1.4 * var(--tap-size));
    font-size: var(--text-status);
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
