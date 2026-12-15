<script lang="ts">
  import { normalizeRoomCode, paths } from "@game/protocol";
  import { createMatch } from "@game/protocol/client";
  import type { BoardDefinition, CardDefinition, MatchConfig } from "@game/rules";
  import { appConfig } from "./app-config";
  import { buildInfo, commitUrl, formatBuildTime, shortCommit } from "./build-info";
  import CardMaker from "./lib/CardMaker.svelte";
  import Game from "./lib/Game.svelte";
  import History from "./lib/History.svelte";
  import { initLanguage, languageCode, t } from "./lib/i18n/index.svelte";
  import MainMenu from "./lib/menu/MainMenu.svelte";
  import MapMaker from "./lib/MapMaker.svelte";
  import SettingsMenu from "./lib/SettingsMenu.svelte";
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

  // The browser's back and forward buttons move between rooms and the start screen.
  function onAddressChange() {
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

  // Away from a game, "my" colour is shown as the first seat (the tanuki).
  $effect.pre(() => {
    if (!match && !room) showSeats("red");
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

  async function start(config: MatchConfig) {
    if (prefs.opponent !== "online") {
      // The computer's colour is its own (random unless set); a second player's is theirs. Never the player's.
      const wanted = prefs.opponent === "computer" ? prefs.computerColor : prefs.guestColor;
      match = { config, key: Date.now(), opponentColor: opponentColor(wanted as PlayerColor | "random") };
      return;
    }
    creating = true;
    createFailure = "";
    try {
      const { code } = await createMatch({ config });
      openRoom(code, false);
    } catch (error) {
      console.warn(error);
      createFailure = t("online.createFailed");
    } finally {
      creating = false;
    }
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

  const tabs: { id: Screen; key: "nav.play" | "nav.cards" | "nav.maps" | "nav.history" }[] = [
    { id: "play", key: "nav.play" },
    { id: "cards", key: "nav.cards" },
    { id: "maps", key: "nav.maps" },
    { id: "history", key: "nav.history" },
  ];
</script>

<svelte:window onpointerdown={unlockSound} onkeydown={unlockSound} onpopstate={onAddressChange} />

<main class:in-game={inGame}>
  <header>
    <div class="title">
      <h1>{appConfig.displayName}</h1>
      <p class="build" title={t("app.buildDetails", { commit: buildInfo.commit ?? "?", branch: buildInfo.branch ?? "?", time: formatBuildTime(languageCode()) })}>
        {t("app.build", { version: buildInfo.version, time: formatBuildTime(languageCode()) })}
        {#if shortCommit && commitUrl}{" · "}<a href={commitUrl} target="_blank" rel="noopener">{t("app.buildCommit", { commit: shortCommit })}</a>{/if}
      </p>
    </div>
    <nav>
      {#each tabs as tab (tab.id)}
        <button type="button" class:active={screen === tab.id} aria-current={screen === tab.id ? "page" : undefined} onclick={() => go(tab.id)}>
          {t(tab.key)}
        </button>
      {/each}
    </nav>
    <div class="settings-slot"><SettingsMenu bind:levels bind:name={prefs.playerName} /></div>
  </header>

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
            watching = game;
          }}
        />
      {/key}
    {:else}
      <MainMenu bind:prefs {maps} {customCards} onstart={start} onjoin={openRoom} busy={creating} failure={createFailure} />
    {/if}
  {:else if screen === "cards"}
    <CardMaker cards={customCards} onsave={onCards} />
  {:else if screen === "maps"}
    <MapMaker {maps} onsave={onMaps} />
  {:else if watching}
    <Replay game={watching} onback={() => (watching = null)} />
  {:else}
    <History onwatch={(game) => (watching = game)} />
  {/if}
</main>

<style>
  main {
    max-width: var(--page-width);
    margin: 0 auto;
    padding: var(--space-4);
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
    padding-bottom: var(--space-2);
    margin-bottom: var(--space-3);
    border-bottom: var(--keyline) solid var(--ink);
  }
  .title {
    margin-right: auto;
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
    margin: var(--space-1) 0 0;
    font-size: var(--text-label);
    color: var(--muted);
  }
  .build a {
    color: inherit;
  }
  .problem {
    color: var(--red);
  }
  nav {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
  }
  nav button {
    border-color: transparent;
    background: transparent;
  }
  nav button.active {
    background: var(--ink);
    border-color: var(--ink);
    color: var(--paper-light);
    font-weight: 600;
  }
  /* On a phone: title and settings on one line, the screens on a single scrolling line under them. */
  @media (max-width: 40rem) {
    header {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      grid-template-areas:
        "title settings"
        "nav nav";
      gap: var(--space-2);
    }
    .title {
      grid-area: title;
    }
    .settings-slot {
      grid-area: settings;
    }
    nav {
      grid-area: nav;
      flex-wrap: nowrap;
      overflow-x: auto;
    }
    nav button {
      white-space: nowrap;
    }
  }
  /* Mid-game on smaller screens the build line gives its room to the board. */
  @media (max-width: 64rem) {
    .in-game .build {
      display: none;
    }
  }
</style>
