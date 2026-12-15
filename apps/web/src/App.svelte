<script lang="ts">
  import { normalizeRoomCode, paths } from "@game/protocol";
  import { createMatch } from "@game/protocol/client";
  import type { BoardDefinition, CardDefinition, MatchConfig } from "@game/rules";
  import { appConfig } from "./app-config";
  import { buildInfo, commitUrl, formatBuildTime, shortCommit } from "./build-info";
  import CardMaker from "./lib/CardMaker.svelte";
  import Game from "./lib/Game.svelte";
  import History from "./lib/History.svelte";
  import JoinMatch from "./lib/JoinMatch.svelte";
  import { LANGUAGES, initLanguage, languageCode, setLanguage, t } from "./lib/i18n/index.svelte";
  import MapMaker from "./lib/MapMaker.svelte";
  import OnlineGame from "./lib/OnlineGame.svelte";
  import Replay from "./lib/Replay.svelte";
  import Setup from "./lib/Setup.svelte";
  import { PRINT_STYLE_IDS, type PrintStyleId } from "./lib/scene/print";
  import { setSceneEnabled, setSceneStyle, sceneSettings } from "./lib/scene/settings.svelte";
  import { sound } from "./lib/sound";
  import {
    loadCustomCards,
    loadCustomMaps,
    loadPreferences,
    loadSoundSettings,
    saveCustomCards,
    saveCustomMaps,
    savePreferences,
    saveSoundSettings,
  } from "./lib/storage";
  import type { SavedGame, SoundSettings } from "./lib/storage";

  type Screen = "play" | "cards" | "maps" | "history";

  void initLanguage();

  let screen = $state<Screen>("play");
  let prefs = $state(loadPreferences());
  let customCards = $state<CardDefinition[]>(loadCustomCards());
  let maps = $state<BoardDefinition[]>(loadCustomMaps());
  let match = $state<{ config: MatchConfig; key: number } | null>(null);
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

  // Leaving the table or a replay quiets the music.
  $effect(() => {
    if (!match && !watching && !room) sound.setMood("silent");
  });

  function go(next: Screen) {
    screen = next;
    watching = null;
  }

  async function start(config: MatchConfig) {
    if (prefs.opponent !== "online") {
      match = { config, key: Date.now() };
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

  const tabs: { id: Screen; key: "nav.play" | "nav.cards" | "nav.maps" | "nav.history" }[] = [
    { id: "play", key: "nav.play" },
    { id: "cards", key: "nav.cards" },
    { id: "maps", key: "nav.maps" },
    { id: "history", key: "nav.history" },
  ];
</script>

<svelte:window onpointerdown={unlockSound} onkeydown={unlockSound} onpopstate={onAddressChange} />

<main>
  <header>
    <div class="title">
      <h1>{appConfig.displayName}</h1>
      <p class="subtitle">{t("app.tagline")}</p>
      <p class="build" title={t("app.buildDetails", { commit: buildInfo.commit ?? "?", branch: buildInfo.branch ?? "?", time: formatBuildTime(languageCode()) })}>
        {t("app.build", { version: buildInfo.version, time: formatBuildTime(languageCode()) })}
        {#if shortCommit && commitUrl}{" · "}<a href={commitUrl} target="_blank" rel="noopener">{t("app.buildCommit", { commit: shortCommit })}</a>{/if}
      </p>
    </div>
    <div class="settings">
      <label>
        <input type="checkbox" checked={sceneSettings.enabled} onchange={(e) => setSceneEnabled((e.currentTarget as HTMLInputElement).checked)} />
        {t("scene.label")}
      </label>
      {#if sceneSettings.enabled}
        <label>
          {t("scene.look")}
          <select value={sceneSettings.style} onchange={(e) => setSceneStyle((e.currentTarget as HTMLSelectElement).value as PrintStyleId)}>
            {#each PRINT_STYLE_IDS as id (id)}<option value={id}>{t(`scene.looks.${id}`)}</option>{/each}
          </select>
        </label>
      {/if}
      <label class="sound-toggle">
        <input type="checkbox" checked={!levels.muted} onchange={(e) => (levels.muted = !(e.currentTarget as HTMLInputElement).checked)} />
        {t("sound.label")}
      </label>
      {#if !levels.muted}
        <label>{t("sound.music")} <input type="range" min="0" max="1" step="0.05" bind:value={levels.music} /></label>
        <label>{t("sound.effects")} <input type="range" min="0" max="1" step="0.05" bind:value={levels.effects} /></label>
      {/if}
      {#if LANGUAGES.length > 1}
        <label>
          {t("nav.language")}
          <select value={languageCode()} onchange={(e) => setLanguage((e.currentTarget as HTMLSelectElement).value)}>
            {#each LANGUAGES as language (language.code)}<option value={language.code}>{language.name}</option>{/each}
          </select>
        </label>
      {/if}
    </div>
  </header>

  <nav>
    {#each tabs as tab (tab.id)}
      <button type="button" class:active={screen === tab.id} aria-current={screen === tab.id ? "page" : undefined} onclick={() => go(tab.id)}>
        {t(tab.key)}
      </button>
    {/each}
  </nav>

  {#if screen === "play"}
    {#if room}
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
          onexit={() => (match = null)}
        />
      {/key}
    {:else}
      <JoinMatch bind:name={prefs.playerName} onjoin={openRoom} />
      <Setup bind:prefs {maps} {customCards} onstart={start} busy={creating} failure={createFailure} />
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
    max-width: 72rem;
    margin: 0 auto;
    padding: 1.25rem;
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    flex-wrap: wrap;
    gap: 0.8rem;
  }
  header h1 {
    margin: 0;
    font-size: 2rem;
    letter-spacing: 0.03em;
  }
  .subtitle {
    margin: 0.2rem 0 0;
    color: var(--muted);
  }
  .build {
    margin: 0.15rem 0 0;
    font-size: 0.75rem;
    color: var(--muted);
  }
  .build a {
    color: inherit;
  }
  .settings {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem 0.9rem;
    align-items: center;
    font-size: 0.9rem;
  }
  .settings input[type="range"] {
    width: 5.5rem;
    vertical-align: middle;
  }
  nav {
    display: flex;
    gap: 0.3rem;
    margin: 0.9rem 0 1rem;
    border-bottom: 2px solid var(--line);
  }
  nav button {
    border-radius: 0.5rem 0.5rem 0 0;
    border-bottom: none;
    margin-bottom: -2px;
  }
  nav button.active {
    background: var(--paper);
    border-color: var(--line);
    border-bottom: 2px solid var(--paper);
    font-weight: 600;
  }
</style>
