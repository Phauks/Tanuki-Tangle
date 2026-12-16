<script lang="ts">
  import { untrack } from "svelte";
  import { normalizeRoomCode, paths } from "@game/protocol";
  import { createMatch, findMatch } from "@game/protocol/client";
  import type { BoardDefinition, CardDefinition, MatchConfig } from "@game/rules";
  import { appConfig } from "./app-config";
  import { buildInfo, commitUrl, formatBuildTime, shortCommit } from "./build-info";
  import CardMaker from "./lib/CardMaker.svelte";
  import Game from "./lib/Game.svelte";
  import Backdrop from "./lib/scene3d/Backdrop.svelte";
  import { backdrop } from "./lib/scene3d/backdrop.svelte";
  import { initLanguage, languageCode, t } from "./lib/i18n/index.svelte";
  import MainMenu from "./lib/menu/MainMenu.svelte";
  import MapMaker from "./lib/MapMaker.svelte";
  import GameMenu from "./lib/menu/GameMenu.svelte";
  import OnlineGame from "./lib/OnlineGame.svelte";
  import Replay from "./lib/Replay.svelte";
  import { opponentColor, showSeats, type PlayerColor } from "./lib/seat-colors.svelte";
  import { REPLAY_PATH, decodeGame } from "./lib/share";
  import { sound } from "./lib/sound";
  import {
    loadCustomCards,
    loadCustomMaps,
    loadPreferences,
    loadSoundSettings,
    saveCustomCards,
    saveCustomMaps,
    savePreferences,
    saveGame,
    saveSoundSettings,
  } from "./lib/storage";
  import type { SavedGame, SoundSettings } from "./lib/storage";

  /** The main menu (and the games it starts), or a screen one of its items opens. */
  type Screen = "play" | "cards" | "maps" | "history";

  void initLanguage();

  let screen = $state<Screen>("play");
  let prefs = $state(loadPreferences());
  let customCards = $state<CardDefinition[]>(loadCustomCards());
  let maps = $state<BoardDefinition[]>(loadCustomMaps());
  let match = $state<{ config: MatchConfig; key: number; opponentColor: PlayerColor } | null>(null);
  let watching = $state<SavedGame | null>(null);
  let levels = $state<SoundSettings>(loadSoundSettings());

  /** An online room, opened from its address (/match/CODE, with ?watch to spectate). */
  interface Room {
    code: string;
    spectate: boolean;
    key: number;
  }

  function roomFromAddress(): Room | null {
    const found = /^\/match\/([^/]+)\/?$/.exec(location.pathname);
    const code = found ? normalizeRoomCode(decodeURIComponent(found[1] ?? "")) : null;
    return code ? { code, spectate: new URLSearchParams(location.search).has("watch"), key: Date.now() } : null;
  }

  let room = $state<Room | null>(roomFromAddress());

  /**
   * A game someone shared: its whole record rides in the link after "#" (see
   * lib/share.ts). "loading" while it unpacks, "broken" if the link is damaged.
   */
  let shared = $state<SavedGame | "loading" | "broken" | null>(null);

  async function openShared() {
    if (location.pathname !== REPLAY_PATH) {
      shared = null;
      return;
    }
    shared = "loading";
    const found = await decodeGame(location.hash);
    if (location.pathname !== REPLAY_PATH) return;
    shared = found
      ? {
          // The seed names the game, so saving the same link twice keeps one copy.
          id: `shared-${found.record.seed}`,
          record: found.record,
          opponent: "local",
          computerSeat: "blue",
          shared: true,
          ...(found.names ? { names: found.names } : {}),
        }
      : "broken";
    screen = "play";
  }
  void openShared();

  function leaveShared() {
    if (location.pathname === REPLAY_PATH) history.pushState(null, "", "/");
    shared = null;
  }
  let creating = $state(false);
  let createFailure = $state("");

  function openRoom(code: string, spectate: boolean) {
    history.pushState(null, "", paths.page(code) + (spectate ? "?watch" : ""));
    room = { code, spectate, key: Date.now() };
    screen = "play";
  }

  function leaveRoom() {
    if (roomFromAddress()) history.pushState(null, "", "/");
    room = null;
  }

  // A replay opened from History gets its own entry in the browser's history,
  // so the browser's Back button returns to the History list.
  function watch(game: SavedGame) {
    history.pushState({ replay: true }, "");
    watching = game;
  }
  // Leaving a replay goes back to the menu, which still shows History beside it.
  $effect(() => {
    if (screen === "history" && !watching) screen = "play";
  });

  function stopWatching() {
    if ((history.state as { replay?: boolean } | null)?.replay) history.back();
    else watching = null;
  }

  // The browser's back and forward buttons move between rooms and the start screen.
  function onAddressChange() {
    if (!(history.state as { replay?: boolean } | null)?.replay) watching = null;
    room = roomFromAddress();
    if (room) screen = "play";
    void openShared();
  }

  // A deleted map can't be chosen any more.
  $effect(() => {
    if (prefs.board.startsWith("map:") && !maps.some((m) => `map:${m.id}` === prefs.board)) prefs.board = "classic";
  });

  $effect(() => {
    savePreferences($state.snapshot(prefs));
  });

  $effect(() => {
    const snapshot = $state.snapshot(levels);
    sound.setLevels(snapshot);
    saveSoundSettings(snapshot);
  });

  // Browsers allow sound only after the player interacts with the page.
  function unlockSound() {
    sound.unlock();
  }

  let page = $state<HTMLElement | null>(null);
  let screenBox = $state<HTMLElement | null>(null);
  /** A press on the bare page, where only the garden shows: on the pond, the koi come to look. */
  function tapGarden(event: PointerEvent) {
    unlockSound();
    if (event.target === page || event.target === screenBox) backdrop.tap(event.clientX, event.clientY);
  }

  // Away from a game, "my" colour is shown as the first seat. The main menu
  // then shows the opponent's colour for the game being set up.
  $effect.pre(() => {
    if (!match && !room) untrack(() => showSeats("red"));
  });

  // Leaving the table or a replay quiets the music.
  $effect(() => {
    if (!match && !watching && !room && (!shared || typeof shared === "string")) sound.setMood("silent");
  });

  function go(next: Screen) {
    screen = next;
    watching = null;
    if (shared) leaveShared();
  }

  async function start(config: MatchConfig, online?: { public: boolean; label: string }) {
    if (prefs.opponent !== "online") {
      // The computer's colour is its own (random unless set); a second player's is theirs. Never the player's.
      const wanted = prefs.opponent === "computer" ? prefs.computerColor : prefs.guestColor;
      const theirs = opponentColor(wanted as PlayerColor | "random");
      // Show the real colours before the first events are written into the game's log.
      showSeats(prefs.opponent === "computer" && prefs.computerSeat === "red" ? "blue" : "red", theirs);
      match = { config, key: Date.now(), opponentColor: theirs };
      return;
    }
    creating = true;
    createFailure = "";
    try {
      const { code } = await createMatch({
        config,
        ...(online?.public ? { public: true, ...(online.label ? { label: online.label } : {}) } : {}),
      });
      openRoom(code, false);
    } catch (error) {
      console.warn(error);
      createFailure = t("online.createFailed");
    } finally {
      creating = false;
    }
  }

  /** Matchmaking: the server pairs players who chose the same game; the room opens as usual. */
  async function find(config: MatchConfig) {
    creating = true;
    createFailure = "";
    try {
      const { code } = await findMatch({ config });
      openRoom(code, false);
    } catch (error) {
      console.warn(error);
      createFailure = t("menu.findFailed");
    } finally {
      creating = false;
    }
  }

  /** Leave a game (or any screen) for the main menu. */
  function toMainMenu() {
    match = null;
    leaveRoom();
    go("play");
  }

  function onCards(cards: CardDefinition[]) {
    customCards = cards;
    saveCustomCards($state.snapshot(cards) as CardDefinition[]);
  }

  function onMaps(next: BoardDefinition[]) {
    maps = next;
    saveCustomMaps($state.snapshot(next) as BoardDefinition[]);
  }

  /** A game is on screen: the page widens and the header slims down so board and cards fit. */
  const inGame = $derived(screen === "play" && (!!room || !!match));
</script>

<svelte:window onpointerdown={tapGarden} onkeydown={unlockSound} onpopstate={onAddressChange} />

<!-- The garden fills the window behind every screen; the interface floats on top. -->
<Backdrop />

<main class:in-game={inGame} bind:this={page}>
  <header>
    <div class="title">
      <h1>{appConfig.displayName}</h1>
      <p class="build" title={t("app.buildDetails", { commit: buildInfo.commit ?? "?", branch: buildInfo.branch ?? "?", time: formatBuildTime(languageCode()) })}>
        {t("app.build", { version: buildInfo.version, time: formatBuildTime(languageCode()) })}
        {#if shortCommit && commitUrl}{" · "}<a href={commitUrl} target="_blank" rel="noopener">{t("app.buildCommit", { commit: shortCommit })}</a>{/if}
      </p>
    </div>
    {#if inGame}
      <GameMenu
        bind:levels
        bind:name={prefs.playerName}
        onleave={toMainMenu}
        room={room?.code ?? null}
        onswitch={(code) => {
          match = null;
          openRoom(code, false);
        }}
      />
    {/if}
  </header>

  <!-- The page is one screen tall: every screen is laid out to fit a laptop without scrolling. -->
  <div class="screen" bind:this={screenBox}>
  {#if screen === "play"}
    {#if shared === "loading"}
      <p>{t("share.opening")}</p>
    {:else if shared === "broken"}
      <p class="problem">{t("share.broken")}</p>
      <button type="button" onclick={leaveShared}>{t("share.backToMenu")}</button>
    {:else if shared}
      {@const game = shared}
      <Replay {game} onback={leaveShared} backLabel={t("share.backToMenu")} onkeep={() => saveGame($state.snapshot(game) as SavedGame)} />
    {:else if room}
      {#key room.key}
        <OnlineGame code={room.code} spectate={room.spectate} name={prefs.playerName} onexit={leaveRoom} />
      {/key}
    {:else if match}
      {#key match.key}
        <Game
          config={match.config}
          opponent={prefs.opponent === "computer" ? "computer" : "local"}
          computerSeat={prefs.computerSeat}
          level={prefs.level}
          opponentColor={match.opponentColor}
          onexit={() => (match = null)}
          onreview={(game) => {
            match = null;
            screen = "history";
            watch(game);
          }}
        />
      {/key}
    {:else}
      <MainMenu
        bind:prefs
        bind:levels
        {maps}
        {customCards}
        onstart={start}
        onfind={find}
        onjoin={openRoom}
        onopen={go}
        onwatch={(game) => {
          screen = "history";
          watch(game);
        }}
        busy={creating}
        failure={createFailure}
      />
    {/if}
  {:else if screen === "cards" || screen === "maps"}
    <!-- The design pages open from the menu's Design item and lead back to it. -->
    <div class="design-screen">
      <button type="button" class="to-menu" onclick={() => go("play")}><span aria-hidden="true">‹</span> {t("menu.back")}</button>
      <div class="design-body">
        {#if screen === "cards"}
          <CardMaker cards={customCards} onsave={onCards} />
        {:else}
          <MapMaker {maps} onsave={onMaps} />
        {/if}
      </div>
    </div>
  {:else if watching}
    <Replay game={watching} onback={stopWatching} />
  {/if}
  </div>
</main>

<style>
  main {
    position: relative;
    z-index: 1;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    height: 100dvh;
    max-width: var(--page-width);
    margin: 0 auto;
    padding: var(--space-3) var(--space-4);
  }
  /* What is left below the header. A screen that still overflows scrolls here, not the page. */
  .screen {
    flex: 1 1 0;
    min-height: 0;
    overflow: auto;
  }
  /* Phones and upright tablets scroll the page as usual. */
  @media (max-width: 60rem) {
    main {
      height: auto;
      min-height: 100dvh;
    }
    .screen {
      overflow: visible;
    }
  }
  main.in-game {
    padding: var(--space-3) var(--space-4);
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-3) var(--space-5);
    margin-bottom: var(--space-3);
    /* A strip of paper over the garden, so the title reads over the pond. */
    padding: var(--space-1) var(--space-3);
    border: var(--keyline) solid var(--ink);
    border-radius: var(--radius);
    background: var(--panel-glass);
    backdrop-filter: blur(var(--panel-blur));
    box-shadow: var(--shadow-print);
  }
  /* Name and build line share one row, so the header stays slim on a laptop. */
  .title {
    margin-right: auto;
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 0 var(--space-3);
  }
  header h1 {
    margin: 0;
    font-size: var(--text-title);
    letter-spacing: 0.03em;
  }
  .in-game header h1 {
    font-size: var(--text-title-small);
  }
  .build {
    margin: 0;
    font-size: var(--text-label);
    color: var(--muted);
  }
  .build a {
    color: inherit;
  }
  .problem {
    color: var(--red);
  }
  .design-screen {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    height: 100%;
  }
  .design-body {
    flex: 1 1 0;
    min-height: 0;
  }
  .to-menu {
    align-self: flex-start;
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    border: var(--keyline) solid var(--ink);
    border-radius: var(--radius);
    background: var(--surface);
    box-shadow: var(--shadow-print);
    font-weight: 700;
    min-height: var(--tap-size);
  }
  /* Mid-game on smaller screens the build line gives its room to the board. */
  @media (max-width: 64rem) {
    .in-game .build {
      display: none;
    }
  }
</style>
