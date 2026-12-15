<script lang="ts">
  import { terrainMarks } from "./terrain-marks";
  import { hillsOf, replayRecord, viewFor } from "@game/rules";
  import type { CellId, GameState } from "@game/rules";
  import SceneBoard from "./scene/SceneBoard.svelte";
  import Card from "./Card.svelte";
  import ShareGame from "./ShareGame.svelte";
  import { t } from "./i18n/index.svelte";
  import { cuesForEvents, moodFor, sound } from "./sound";
  import type { SavedGame } from "./storage";
  import { describe, seatName } from "./words";

  interface Props {
    game: SavedGame;
    onback: () => void;
    /** Words on the back button; "Back to history" when left out. */
    backLabel?: string;
    /** For a game opened from a shared link: keeps it in this device's past games. */
    onkeep?: () => void;
  }

  let { game, onback, backLabel, onkeep }: Props = $props();
  let kept = $state(false);

  function keep() {
    onkeep?.();
    kept = true;
  }

  /** A seat's name, with the player's own name after it when the game carried one. */
  function seatLabel(seat: "red" | "blue"): string {
    const given = game.names?.[seat];
    return given ? `${seatName(seat)} · ${given}` : seatName(seat);
  }

  // Replaying the saved actions from the seed rebuilds every position exactly.
  // svelte-ignore state_referenced_locally
  const replay = replayRecord(game.record);
  const states: GameState[] = replay.states;
  const total = Math.max(0, states.length - 1);

  let step = $state(0);
  let playing = $state(false);
  let speed = $state(1);
  /** True when the last step went one move forward, so the scene acts it out instead of jumping. */
  let forward = $state(false);

  const EMPTY = new Set<CellId>();
  const current = $derived(states[step] as GameState | undefined);
  // Replays show everything: both hands, hidden Ninjas and the deck.
  const view = $derived(current ? viewFor(current, "spectator") : null);
  const lastMove = $derived.by(() => {
    const moved = current?.lastEvents.find((e) => e.type === "piece-moved" || e.type === "spirit-swapped");
    if (moved?.type === "piece-moved") return { from: moved.from, to: moved.to };
    if (moved?.type === "spirit-swapped") return { from: moved.studentTo, to: moved.spiritTo };
    return null;
  });
  const lines = $derived(current ? describe(current.lastEvents, current) : []);

  function goTo(next: number, withSound = false) {
    const target = Math.max(0, Math.min(total, next));
    forward = target === step + 1;
    step = target;
    const s = states[step];
    if (withSound && s) sound.playAll(cuesForEvents(s.lastEvents, s, null));
  }

  $effect(() => {
    sound.setMood(moodFor(current ?? null));
  });

  $effect(() => {
    if (!playing) return;
    if (step >= total) {
      playing = false;
      return;
    }
    const timer = setTimeout(() => goTo(step + 1, true), 1100 / speed);
    return () => clearTimeout(timer);
  });

  function togglePlay() {
    if (step >= total) goTo(0);
    playing = !playing;
  }

  function onkey(e: KeyboardEvent) {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    if (e.key === "ArrowRight") goTo(step + 1, true);
    else if (e.key === "ArrowLeft") goTo(step - 1);
    else if (e.key === " ") {
      e.preventDefault();
      togglePlay();
    }
  }
</script>

<svelte:window onkeydown={onkey} />

<section class="replay">
  <div class="top">
    <button type="button" class="quiet" onclick={onback}>{backLabel ?? t("replay.back")}</button>
    <h2>{game.shared ? t("share.heading") : t("replay.title")}</h2>
    {#if onkeep}
      {#if kept}<span class="note" role="status">{t("share.kept")}</span>
      {:else}<button type="button" onclick={keep}>{t("share.keep")}</button>{/if}
    {/if}
    {#if replay.ok}<ShareGame load={() => ({ record: game.record, ...(game.names ? { names: game.names } : {}) })} />{/if}
  </div>
  {#if game.names?.red || game.names?.blue}
    <p class="note">{t("share.players", { red: game.names?.red ?? seatName("red"), blue: game.names?.blue ?? seatName("blue") })}</p>
  {/if}

  {#if !replay.ok}<p class="problem">{game.shared ? t("share.olderRules") : t("replay.broken", { step: total })}</p>{/if}

  {#if view && current}
    <div class="transport" role="group" aria-label={t("replay.title")}>
      <button type="button" onclick={() => goTo(0)} disabled={step === 0}>{t("replay.first")}</button>
      <button type="button" onclick={() => goTo(step - 1)} disabled={step === 0}>{t("replay.previous")}</button>
      <button type="button" class="primary" onclick={togglePlay} disabled={total === 0}>{playing ? t("replay.pause") : t("replay.play")}</button>
      <button type="button" onclick={() => goTo(step + 1, true)} disabled={step >= total}>{t("replay.next")}</button>
      <button type="button" onclick={() => goTo(total)} disabled={step >= total}>{t("replay.last")}</button>
      <label class="speed">
        {t("replay.speed")}
        <select bind:value={speed}>
          <option value={0.5}>0.5×</option>
          <option value={1}>1×</option>
          <option value={2}>2×</option>
          <option value={4}>4×</option>
        </select>
      </label>
    </div>
    <label class="slider">
      <span>{step === 0 ? t("replay.start") : t("replay.step", { step, total })}</span>
      <input type="range" min="0" max={total} value={step} aria-label={t("replay.slider")} oninput={(e) => goTo(Number((e.currentTarget as HTMLInputElement).value))} />
    </label>

    <div class="hand">
      <span class="seat-label blue">{seatLabel("blue")}</span>
      {#each view.hands.blue as id (id)}
        {@const card = view.cards[id]}
        {#if card}<Card {card} flipped compact />{/if}
      {/each}
    </div>
    <div class="middle">
      <SceneBoard
        board={view.board}
        pieces={view.pieces}
        events={view.lastEvents}
        stamp={current}
        animate={forward}
        masked={Object.values(view.modules.onikage?.ninja ?? {}).filter((id): id is string => !!id)}
        selected={null}
        targets={EMPTY}
        revealTargets={EMPTY}
        spiritTargets={EMPTY}
        clickable={EMPTY}
        ninja={null}
        {lastMove}
        hills={current?.modules.hill ? hillsOf(current.board) : []}
        marks={terrainMarks(view)}
        oncell={() => {}}
      />
      <aside class="side">
        {#if view.spare && view.cards[view.spare]}
          <span class="label">{t("game.waitingCard")}</span>
          <Card card={view.cards[view.spare]!} compact />
        {/if}
        <ol class="log" aria-live="polite">
          {#each lines as line, i (i)}<li>{line}</li>{/each}
        </ol>
      </aside>
    </div>
    <div class="hand">
      <span class="seat-label red">{seatLabel("red")}</span>
      {#each view.hands.red as id (id)}
        {@const card = view.cards[id]}
        {#if card}<Card {card} compact />{/if}
      {/each}
    </div>
  {/if}
</section>

<style>
  .replay {
    display: grid;
    gap: 0.7rem;
  }
  .top {
    display: flex;
    flex-wrap: wrap;
    gap: 1rem;
    align-items: center;
  }
  h2 {
    margin: 0;
    font-size: 1.15rem;
  }
  .transport {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    align-items: center;
  }
  .speed {
    margin-left: 0.6rem;
  }
  .slider {
    display: grid;
    gap: 0.2rem;
    max-width: 40rem;
  }
  .slider span {
    color: var(--muted);
    font-size: 0.9rem;
  }
  .hand {
    display: flex;
    gap: 0.6rem;
    align-items: center;
    flex-wrap: wrap;
  }
  .seat-label {
    font-weight: 700;
    min-width: 3rem;
  }
  .seat-label.red {
    color: var(--red);
  }
  .seat-label.blue {
    color: var(--blue);
  }
  .middle {
    display: flex;
    gap: 1.2rem;
    flex-wrap: wrap;
    align-items: flex-start;
  }
  .side {
    display: grid;
    gap: 0.5rem;
    min-width: 14rem;
    flex: 1;
    align-content: start;
  }
  .label {
    font-size: 0.8rem;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }
  .log {
    margin: 0;
    padding-left: 1.2rem;
    color: var(--muted);
  }
  .problem {
    color: var(--red);
  }
  .note {
    margin: 0;
    font-size: var(--text-small);
    color: var(--muted);
  }
</style>
