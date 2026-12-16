<script lang="ts">
  import { terrainMarks } from "./terrain-marks";
  import { hillsOf, replayRecord, viewFor } from "@game/rules";
  import type { CellId, GameState, Seat } from "@game/rules";
  import type { MoveReview } from "@game/opponent";
  import SceneBoard from "./scene/SceneBoard.svelte";
  import Card from "./Card.svelte";
  import ShareGame from "./ShareGame.svelte";
  import PlayerBar from "./review/PlayerBar.svelte";
  import ReviewPanel from "./review/ReviewPanel.svelte";
  import { reviewGame } from "./review";
  import { winCurve } from "@game/opponent";
  import { KIND_MARK, kindColor } from "./review/marks";
  import { t } from "./i18n/index.svelte";
  import { cuesForEvents, moodFor, sound } from "./sound";
  import type { SavedGame } from "./storage";
  import { seatName } from "./words";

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
  function seatLabel(seat: Seat): string {
    const given = game.names?.[seat];
    return given ? `${seatName(seat)} · ${given}` : seatName(seat);
  }

  // Replaying the saved actions from the seed rebuilds every position exactly.
  // svelte-ignore state_referenced_locally
  const replay = replayRecord(game.record);
  const states: GameState[] = replay.states;
  const total = Math.max(0, states.length - 1);
  // Only the actions that replayed are reviewed.
  // svelte-ignore state_referenced_locally
  const record = { ...game.record, actions: game.record.actions.slice(0, total) };

  let step = $state(0);
  let playing = $state(false);
  const SPEEDS = [0.5, 1, 2, 4];
  let speed = $state(1);
  /** True when the last step went one move forward, so the scene acts it out instead of jumping. */
  let forward = $state(false);
  let showBest = $state(true);

  // The review: worked out move by move in the background as soon as the replay opens.
  let reviews = $state.raw<(MoveReview | undefined)[]>([]);
  let working = $state(total > 0);
  let failed = $state(false);
  $effect(() => {
    const found: (MoveReview | undefined)[] = [];
    const job = reviewGame(
      record,
      (review) => {
        found[review.index] = review;
        reviews = [...found];
      },
      (ok) => {
        working = false;
        failed = !ok;
      },
    );
    return () => job.cancel();
  });

  // The room below the top of the replay, so board, player and review fit the window without scrolling.
  let stage = $state<HTMLDivElement | null>(null);
  let room = $state(0);
  let playerHeight = $state(0);
  function measure() {
    if (!stage) return;
    const top = stage.getBoundingClientRect().top + window.scrollY;
    const bottom = parseFloat(getComputedStyle(stage).getPropertyValue("--replay-bottom")) || 0;
    room = Math.max(320, window.innerHeight - top - bottom);
  }
  $effect(() => {
    void stage;
    measure();
  });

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

  /** The review of the move that led to the position on the board. */
  const shownReview = $derived(step > 0 ? reviews[step - 1] : undefined);
  const badge = $derived.by(() => {
    const kind = shownReview?.kind;
    const action = record.actions[step - 1]?.action;
    if (!kind || !action || action.type !== "move") return null;
    return { cell: action.to, mark: KIND_MARK[kind], color: kindColor(kind), label: t(`review.kinds.${kind}`) };
  });
  const arrows = $derived.by(() => {
    const best = shownReview?.best;
    return showBest && best?.type === "move" ? [{ from: best.from, to: best.to }] : [];
  });

  /** Red's win chance in the position on the board, for the bar beside it, once the review gets there. */
  const curve = $derived(winCurve(reviews));
  const redChance = $derived(reviews[Math.max(0, step - 1)] ? (curve[step] ?? null) : null);

  function goTo(next: number, withSound = false) {
    const target = Math.max(0, Math.min(total, next));
    forward = target === step + 1;
    step = target;
    const s = states[step];
    if (withSound && s) sound.playAll(cuesForEvents(s.lastEvents, s, null));
  }

  function seek(next: number) {
    goTo(next, next === step + 1);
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

  function nextSpeed() {
    speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length] as number;
  }

  function onkey(e: KeyboardEvent) {
    const target = e.target;
    if (target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement) return;
    if (target instanceof HTMLInputElement && target.type !== "range") return;
    if (e.key === "ArrowRight") goTo(step + 1, true);
    else if (e.key === "ArrowLeft") goTo(step - 1);
    else if (e.key === "Home") goTo(0);
    else if (e.key === "End") goTo(total);
    else if (e.key === " " && !(target instanceof HTMLButtonElement)) togglePlay();
    // Escape leaves the replay, unless it is closing an open popup first.
    else if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector("[role='dialog']")) onback();
    else return;
    e.preventDefault();
  }
</script>

<svelte:window onkeydown={onkey} onresize={measure} />

<section class="replay">
  <div class="top">
    <button type="button" class="back" onclick={onback}><span aria-hidden="true">‹</span> {backLabel ?? t("replay.back")}</button>
    <h2>{game.shared ? t("share.heading") : t("replay.title")}</h2>
    {#if onkeep}
      {#if kept}<span class="note" role="status">{t("share.kept")}</span>
      {:else}<button type="button" onclick={keep}>{t("share.keep")}</button>{/if}
    {/if}
    {#if replay.ok}<ShareGame load={() => ({ record: game.record, ...(game.names ? { names: game.names } : {}) })} />{/if}
  </div>

  {#if !replay.ok}<p class="problem">{game.shared ? t("share.olderRules") : t("replay.broken", { step: total })}</p>{/if}

  {#if view && current}
    <div class="stage" bind:this={stage} style:--replay-room="{room}px" style:--player-height="{playerHeight}px">
      <div class="left">
      <div class="board-area">
        <div
          class="eval"
          role="img"
          aria-label={redChance !== null
            ? t("review.evalBar", { red: seatName("red"), blue: seatName("blue"), redChance: Math.round(redChance), blueChance: 100 - Math.round(redChance) })
            : t("review.graph")}
          style:--red-share="{redChance ?? 50}%"
        >
          <span class="eval-red"></span>
        </div>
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
          {arrows}
          {badge}
          inBackdrop
        />
      </div>

      <div class="rail">
        <div class="hand blue">
          <span class="seat-label blue">{seatLabel("blue")}</span>
          {#each view.hands.blue as id (id)}
            {@const card = view.cards[id]}
            {#if card}<Card {card} seat="blue" flipped compact />{/if}
          {/each}
        </div>
        {#if view.spare && view.cards[view.spare]}
          <div class="hand waiting">
            <span class="seat-label">{t("game.waitingCard")}</span>
            <Card card={view.cards[view.spare]!} seat="waiting" compact />
          </div>
        {/if}
        <div class="hand red">
          <span class="seat-label red">{seatLabel("red")}</span>
          {#each view.hands.red as id (id)}
            {@const card = view.cards[id]}
            {#if card}<Card {card} seat="red" compact />{/if}
          {/each}
        </div>
      </div>

      <div class="player-slot" bind:clientHeight={playerHeight}>
        <PlayerBar {step} {total} {playing} {speed} {reviews} onseek={seek} ontoggle={togglePlay} onspeed={nextSpeed} />
      </div>
      </div>

      <div class="panel">
        <ReviewPanel {record} {states} {step} {reviews} {working} {failed} bind:showBest {seatLabel} onseek={seek} />
      </div>
    </div>
  {/if}
</section>

<style>
  .replay {
    display: grid;
    gap: var(--space-3);
  }
  .top {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
    align-items: center;
  }
  /* Leaving the replay is the first thing on the screen, drawn like the menu's own Back. */
  .back {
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
  h2 {
    margin: 0;
    font-size: var(--text-status);
  }
  /*
   * Wide screens: board (with the win-chance bar beside it) and the player
   * under it on the left, the cards in a rail, the review panel on the right.
   * Narrow screens stack them: board, player, review, cards.
   */
  .stage {
    --card-grid-size: var(--card-grid-size-compact);
    --board-max-w: calc(100vw - 2 * var(--space-4) - var(--eval-bar-width) - var(--space-2));
    --board-max-h: var(--replay-board-h);
    /* Pixels left at the window's bottom; read by measure(). */
    --replay-bottom: 24;
    display: grid;
    gap: var(--space-3);
    grid-template-columns: minmax(0, 1fr);
    align-items: start;
  }
  .left {
    display: grid;
    gap: var(--space-3);
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas:
      "board"
      "player"
      "rail";
    align-items: start;
    min-width: 0;
  }
  /* Narrow: board, player, then the review, with the cards last. */
  @media (max-width: 59.99rem) {
    .left {
      display: contents;
    }
    .left > .board-area,
    .left > .player-slot,
    .left > .rail {
      grid-area: auto;
    }
    .panel {
      order: 1;
    }
    .rail {
      order: 2;
    }
  }
  @media (min-width: 60rem) {
    .stage {
      --board-max-w: var(--replay-board-w);
      --board-max-h: calc(var(--replay-room) - var(--player-height) - var(--space-3));
      grid-template-columns: auto minmax(var(--panel-min-width), 1fr);
    }
    .panel {
      height: var(--replay-room);
    }
    .left {
      grid-template-columns: auto auto;
      grid-template-areas:
        "board rail"
        "player player";
    }
  }
  .board-area {
    grid-area: board;
    display: flex;
    gap: var(--space-2);
    justify-content: center;
    align-items: stretch;
    min-width: 0;
  }
  .eval {
    position: relative;
    width: var(--eval-bar-width);
    flex: none;
    border: var(--keyline) solid var(--ink);
    border-radius: var(--radius);
    background: var(--blue);
    overflow: hidden;
  }
  .eval-red {
    position: absolute;
    inset: auto 0 0 0;
    height: var(--red-share);
    background: var(--red);
    transition: height 0.35s ease;
  }
  .rail {
    grid-area: rail;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
    justify-content: center;
    align-content: start;
  }
  @media (min-width: 60rem) {
    .rail {
      flex-direction: column;
      flex-wrap: nowrap;
      width: var(--replay-rail-width);
      max-height: calc(var(--replay-room) - var(--player-height) - var(--space-3));
    }
    .hand {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .hand .seat-label {
      grid-column: 1 / -1;
    }
    .hand.waiting > :global(.card) {
      grid-column: 1 / -1;
      justify-self: center;
      width: calc(50% - var(--space-1) / 2);
    }
  }
  .hand {
    display: grid;
    gap: var(--space-1);
    justify-items: stretch;
  }
  @media (max-width: 59.99rem) {
    .hand {
      grid-auto-flow: column;
      align-items: center;
    }
  }
  .seat-label {
    font-weight: 700;
    font-size: var(--text-small);
    color: var(--muted);
  }
  .seat-label.red {
    color: var(--red);
  }
  .seat-label.blue {
    color: var(--blue);
  }
  .player-slot {
    grid-area: player;
    min-width: 0;
  }
  .panel {
    min-width: 0;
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
