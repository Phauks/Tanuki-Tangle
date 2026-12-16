<script lang="ts">
  import { MOVE_CLASSES, playerAccuracy, tally } from "@game/opponent";
  import type { MoveClass, MoveReview } from "@game/opponent";
  import type { Action, GameRecord, GameState, Seat } from "@game/rules";
  import { cardName, formatClock, t } from "../i18n/index.svelte";
  import { describe, pieceName, seatName } from "../words";
  import { KIND_MARK, kindColor } from "./marks";
  import { explainMove } from "./explain";
  import type { Reason } from "./explain";

  /**
   * The review beside the replay: each player's accuracy, what the move on the
   * board was worth and what would have been better, and the list of moves.
   */
  interface Props {
    record: GameRecord;
    /** Every position, from the start. */
    states: GameState[];
    step: number;
    reviews: (MoveReview | undefined)[];
    /** How many moves are reviewed, while the review is still running. */
    working: boolean;
    failed: boolean;
    showBest: boolean;
    /** Names to show beside the seats, when the game carried them. */
    seatLabel: (seat: Seat) => string;
    onseek: (step: number) => void;
  }

  let { record, states, step, reviews, working, failed, showBest = $bindable(), seatLabel, onseek }: Props = $props();

  const total = $derived(record.actions.length);
  const done = $derived(reviews.filter(Boolean).length);
  const list = $derived(reviews.filter((r): r is MoveReview => !!r));
  const accuracy = $derived({
    red: done > 0 ? playerAccuracy(list, "red") : null,
    blue: done > 0 ? playerAccuracy(list, "blue") : null,
  });
  const counts = $derived({ red: tally(list, "red"), blue: tally(list, "blue") });
  const current = $derived(step > 0 ? reviews[step - 1] : undefined);

  /** Words for one action, read in the position it was played in. */
  function moveWords(action: Action, seat: Seat, before: GameState | undefined): string {
    if (!before) return seatName(seat);
    if (action.type === "move") {
      const piece = before.pieces.find((p) => p.cell === action.from);
      return t("review.moveTitle", {
        seat: seatName(seat),
        piece: piece ? pieceName(piece.id, before) : "?",
        card: cardName(before.cards[action.card]),
      });
    }
    if (action.type === "pass") return t("review.passTitle", { seat: seatName(seat), card: cardName(before.cards[action.card]) });
    if (action.type === "resign") return t("review.resignTitle", { seat: seatName(seat) });
    return t("review.setupNote", { seat: seatName(seat) });
  }

  const chance = (value: number) => Math.round(value);

  /** A piece by whose it is and what it is: "Blue's Student". */
  function pieceWords(owner: Seat, role: string): string {
    return t(role === "master" ? "pieces.master" : "pieces.student", { seat: seatName(owner) });
  }

  /** One reason as a sentence, about the player who moved. */
  function reasonWords(r: Reason, seat: Seat, state: GameState | undefined): string {
    const other = otherOf(seat);
    const names = { seat: seatName(seat), other: seatName(other) };
    const card = (id: string) => cardName(state?.cards[id]);
    switch (r.kind) {
      case "takes":
        return t("review.why.takes", { piece: pieceWords(r.owner, r.role) });
      case "wins":
        return t(r.how === "capture" ? "review.why.winsCapture" : r.how === "temple" ? "review.why.winsTemple" : "review.why.winsHill", names);
      case "escapes":
        return t("review.why.escapes", { ...names, piece: pieceWords(seat, r.role) });
      case "leavesOpen":
        return t("review.why.leavesOpen", { ...names, piece: pieceWords(seat, r.role), card: card(r.card) });
      case "handsCard":
        return r.wins
          ? t("review.why.handsWins", { ...names, card: card(r.card) })
          : t("review.why.handsTakes", { ...names, card: card(r.card), piece: pieceWords(seat, r.takes ?? "student") });
      case "loses":
        if (r.turns !== null) {
          const count = r.turns;
          if (r.how === "temple") return t("review.why.forcedTemple", { ...names, count });
          if (r.how === "hill") return t("review.why.forcedHill", { ...names, count });
          return r.card
            ? t("review.why.forcedCaptureCard", { ...names, count, card: card(r.card) })
            : t("review.why.forcedCapture", { ...names, count });
        }
        if (r.how === "temple") return t("review.why.losesTemple", names);
        if (r.how === "hill") return t("review.why.losesHill", names);
        return r.card ? t("review.why.losesCaptureCard", { ...names, card: card(r.card) }) : t("review.why.losesCapture", names);
      case "material":
        return r.net < 0
          ? t("review.why.materialDown", { ...names, count: -r.net })
          : t("review.why.materialUp", { ...names, count: r.net });
      case "betterTakes":
        return t("review.why.betterTakes", { piece: pieceWords(other, r.role) });
      case "betterWins":
        return t(r.how === "capture" ? "review.why.betterWinsCapture" : r.how === "temple" ? "review.why.betterWinsTemple" : "review.why.betterWinsHill", names);
      case "betterMaterial":
        return t("review.why.betterMaterial", { count: r.diff });
      case "betterSafe":
        return t(r.how === "capture" ? "review.why.betterSafeCapture" : r.how === "temple" ? "review.why.betterSafeTemple" : "review.why.betterSafeHill", names);
      case "nextBest":
        return t("review.why.nextBest", { ...names, chance: Math.round(r.chance) });
    }
  }

  const BETTER: Reason["kind"][] = ["betterTakes", "betterWins", "betterMaterial", "betterSafe"];
  /** The reasons for the move on the board: what it did, and what the better move would have done. */
  const reasons = $derived.by(() => {
    const entry = step > 0 ? record.actions[step - 1] : undefined;
    const before = states[step - 1];
    if (!entry || !before || !current?.kind) return { did: [] as string[], better: [] as string[], forced: false };
    const all = explainMove(before, entry.seat, entry.action, current);
    return {
      /** A reason already says the other side can force a win, so the plain count line is left out. */
      forced: all.some((r) => r.kind === "loses" && r.turns !== null),
      did: all.filter((r) => !BETTER.includes(r.kind)).map((r) => reasonWords(r, entry.seat, before)),
      better: all.filter((r) => BETTER.includes(r.kind)).map((r) => reasonWords(r, entry.seat, before)),
    };
  });

  /** When action i was played, and how long after the action before it (or the start). */
  function timing(i: number): { at: number; took: number | null } | null {
    const at = Date.parse(record.actions[i]?.at ?? "");
    if (!Number.isFinite(at)) return null;
    const before = Date.parse(i > 0 ? (record.actions[i - 1]?.at ?? "") : record.startedAt);
    const took = Number.isFinite(before) && at >= before ? Math.round((at - before) / 1000) : null;
    return { at, took };
  }
  const otherOf = (seat: Seat): Seat => (seat === "red" ? "blue" : "red");
  const visible = $derived(MOVE_CLASSES.filter((k) => k !== "forced" || counts.red.forced + counts.blue.forced > 0));

  let listElement = $state<HTMLOListElement | null>(null);
  $effect(() => {
    // Scroll only the list, never the page, so the board stays where it is.
    const list = listElement;
    const row = list?.querySelector<HTMLElement>(`[data-step="${step}"]`);
    if (!list || !row) return;
    const top = row.parentElement?.offsetTop ?? row.offsetTop;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (top + row.offsetHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = top + row.offsetHeight - list.clientHeight;
  });

  function badgeStyle(kind: MoveClass): string {
    return `--badge:${kindColor(kind)}`;
  }
</script>

<div class="review">
  <section class="summary" aria-label={t("review.title")}>
    <h3>{t("review.title")}</h3>
    <div class="plates">
      {#each ["red", "blue"] as const as seat (seat)}
        <div class="plate {seat}">
          <span class="who">{seatLabel(seat)}</span>
          <span class="label">{t("review.accuracy")}</span>
          <strong class="score">{accuracy[seat] === null ? "–" : t("review.accuracyValue", { value: Math.round((accuracy[seat] as number) * 10) / 10 })}</strong>
        </div>
      {/each}
    </div>
    {#if working}
      <div class="progress" role="status">
        <span>{t("review.working", { done, total })}</span>
        <progress max={total} value={done}></progress>
      </div>
    {:else if failed}
      <p class="note problem">{t("review.failed")}</p>
    {/if}
  </section>

  <section class="coach" aria-live="polite">
    {#if step === 0}
      <p class="lead">{t("review.startNote")}</p>
    {:else}
      {@const entry = record.actions[step - 1]}
      {@const before = states[step - 1]}
      {@const after = states[step]}
      {#if entry}
        {@const words = moveWords(entry.action, entry.seat, before)}
        <div class="headline">
          {#if current?.kind}
            <span class="badge" style={badgeStyle(current.kind)} aria-hidden="true">{KIND_MARK[current.kind]}</span>
            <p class="lead"><span class="seat-dot {entry.seat}"></span>{t("review.is", { move: words, kind: t(`review.kindsInline.${current.kind}`) })}</p>
          {:else}
            <p class="lead"><span class="seat-dot {entry.seat}"></span>{words}</p>
          {/if}
        </div>
        {#if after}
          <p class="events">{describe(after.lastEvents, after).join(" ")}</p>
        {/if}
        {@const when = timing(step - 1)}
        {#if when}
          <p class="events">
            {t("review.playedAt", { time: formatClock(when.at) })}{#if when.took !== null}{" · "}{t("review.took", { count: when.took })}{/if}
          </p>
        {/if}
        {#if current?.kind}
          {#if reasons.did.length > 0}
            <ul class="reasons">
              {#each reasons.did as line, i (i)}<li>{line}</li>{/each}
            </ul>
          {:else}
            <p>{t(`review.explain.${current.kind}`)}</p>
          {/if}
          {#if current.finish !== null && current.finish > 0}
            <p>{t("review.wins", { count: current.finish })}</p>
          {:else if current.finish !== null && current.finish < 0 && !reasons.forced}
            <p>{t("review.loses", { count: -current.finish, seat: seatName(otherOf(entry.seat)) })}</p>
          {/if}
          {#if current.best}
            {#if current.bestFinish !== null && current.bestFinish > 0}
              <p>{t("review.missedWin", { count: current.bestFinish })}</p>
            {/if}
            <p class="better">{t("review.better", { move: moveWords(current.best, entry.seat, before) })}</p>
            {#if reasons.better.length > 0}
              <ul class="reasons better-reasons">
                {#each reasons.better as line, i (i)}<li>{line}</li>{/each}
              </ul>
            {/if}
            <label class="toggle"><input type="checkbox" bind:checked={showBest} /> {t("review.showBest")}</label>
          {/if}
          <p class="note">{t("review.winChange", { seat: seatName(entry.seat), before: chance(current.winBest), after: chance(current.winPlayed) })}</p>
        {:else if working && entry.action.type !== "choose-ninja" && entry.action.type !== "draft-pick"}
          <p class="note">{t("review.working", { done, total })}</p>
        {/if}
      {/if}
    {/if}
  </section>

  <section class="moves">
    <h4>{t("review.moves")}</h4>
    <ol bind:this={listElement}>
      <li>
        <button type="button" class="row" data-step="0" aria-current={step === 0 ? "step" : undefined} onclick={() => onseek(0)}>
          <span class="num"></span><span class="text">{t("player.opening")}</span>
        </button>
      </li>
      {#each record.actions as entry, i (i)}
        {@const r = reviews[i]}
        {@const when = timing(i)}
        <li>
          <button type="button" class="row" data-step={i + 1} aria-current={step === i + 1 ? "step" : undefined} onclick={() => onseek(i + 1)}>
            <span class="num">{t("review.moveNumber", { number: i + 1 })}</span>
            <span class="seat-dot {entry.seat}"></span>
            <span class="text">{moveWords(entry.action, entry.seat, states[i])}</span>
            {#if when}
              <time class="when" datetime={new Date(when.at).toISOString()} title={when.took !== null ? t("review.took", { count: when.took }) : undefined}>{formatClock(when.at)}</time>
            {/if}
            {#if r?.kind}
              <span class="badge small" style={badgeStyle(r.kind)} title={t(`review.kinds.${r.kind}`)}>{KIND_MARK[r.kind]}</span>
            {/if}
          </button>
        </li>
      {/each}
    </ol>
  </section>

  <details class="counts">
    <summary>{t("review.tally")}</summary>
    <table>
      <thead>
        <tr><th></th><th class="red">{seatName("red")}</th><th class="blue">{seatName("blue")}</th></tr>
      </thead>
      <tbody>
        {#each visible as kind (kind)}
          <tr>
            <th scope="row"><span class="badge small" style={badgeStyle(kind)} aria-hidden="true">{KIND_MARK[kind]}</span> {t(`review.kinds.${kind}`)}</th>
            <td>{counts.red[kind]}</td>
            <td>{counts.blue[kind]}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </details>

  <p class="note">{t("review.hindsight")}</p>
</div>

<style>
  /* Fills the height it is given; the move list takes what is left and scrolls inside. */
  .review {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    height: 100%;
    min-width: 0;
  }
  .summary,
  .coach,
  .counts,
  .review > .note {
    flex: none;
  }
  .moves {
    flex: 1 1 auto;
    min-height: var(--review-list-min);
    display: flex;
    flex-direction: column;
  }
  section,
  details {
    border: var(--keyline) solid var(--ink);
    border-radius: var(--radius);
    background: var(--surface);
    padding: var(--space-2) var(--space-3);
  }
  h3,
  h4 {
    margin: 0 0 var(--space-2);
  }
  h3 {
    font-size: var(--text-status);
  }
  h4 {
    font-size: var(--text-label);
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--muted);
  }
  .plates {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-2);
  }
  .plate {
    display: grid;
    padding: var(--space-2);
    border-radius: var(--radius);
    border: var(--keyline) solid var(--ink);
    color: var(--paper-light);
  }
  .plate.red {
    background: var(--red);
  }
  .plate.blue {
    background: var(--blue);
  }
  .who {
    font-weight: 700;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .label {
    font-size: var(--text-label);
    opacity: 0.85;
  }
  .score {
    font-size: var(--text-title-small);
    font-variant-numeric: tabular-nums;
  }
  .progress {
    display: grid;
    gap: var(--space-1);
    margin-top: var(--space-2);
    font-size: var(--text-small);
    color: var(--muted);
  }
  progress {
    width: 100%;
    accent-color: var(--ink);
  }
  .coach p {
    margin: 0 0 var(--space-2);
  }
  .headline {
    display: flex;
    gap: var(--space-2);
    align-items: center;
  }
  .lead {
    font-weight: 700;
  }
  .headline .lead {
    margin: 0;
  }
  .events,
  .note {
    font-size: var(--text-small);
    color: var(--muted);
  }
  .note {
    margin: 0;
  }
  .problem {
    color: var(--red);
  }
  .better {
    font-weight: 600;
    color: var(--review-best);
  }
  .reasons {
    margin: 0 0 var(--space-2);
    padding-left: var(--space-4);
    display: grid;
    gap: var(--space-1);
  }
  .better-reasons {
    color: var(--review-best);
  }
  .toggle {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    font-size: var(--text-small);
    margin-bottom: var(--space-2);
  }
  .badge {
    flex: none;
    display: inline-grid;
    place-items: center;
    min-width: var(--review-badge);
    height: var(--review-badge);
    padding: 0 var(--space-1);
    box-sizing: border-box;
    border-radius: calc(var(--review-badge) / 2);
    background: var(--badge);
    color: var(--paper-light);
    font-weight: 700;
    font-size: var(--text-small);
    line-height: 1;
  }
  .badge.small {
    min-width: calc(var(--review-badge) * 0.8);
    height: calc(var(--review-badge) * 0.8);
    font-size: var(--text-label);
  }
  .seat-dot {
    display: inline-block;
    flex: none;
    width: var(--space-3);
    height: var(--space-3);
    border-radius: 50%;
    border: var(--keyline) solid var(--ink);
    margin-right: var(--space-2);
    vertical-align: middle;
  }
  .seat-dot.red {
    background: var(--red);
  }
  .seat-dot.blue {
    background: var(--blue);
  }
  .moves ol {
    position: relative;
    list-style: none;
    margin: 0;
    padding: 0;
    flex: 1 1 0;
    min-height: 0;
    overflow-y: auto;
  }
  .row {
    width: 100%;
    display: flex;
    align-items: center;
    gap: var(--space-1);
    padding: var(--space-1) var(--space-2);
    border: none;
    border-radius: var(--radius);
    background: transparent;
    text-align: left;
    font-size: var(--text-small);
  }
  .row:hover {
    background: var(--surface-sunken);
  }
  .row[aria-current="step"] {
    background: var(--highlight);
    font-weight: 600;
  }
  .num {
    min-width: var(--space-5);
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .text {
    flex: 1;
    min-width: 0;
  }
  .when {
    flex: none;
    color: var(--muted);
    font-size: var(--text-label);
    font-variant-numeric: tabular-nums;
  }
  /* Stacked under the board on a narrow screen: a list of fixed height. */
  @media (max-width: 59.99rem) {
    .moves {
      flex: none;
    }
    .moves ol {
      flex: none;
      max-height: var(--review-list-height);
    }
  }
  summary {
    cursor: pointer;
    font-weight: 600;
  }
  table {
    width: 100%;
    margin-top: var(--space-2);
    border-collapse: collapse;
    font-size: var(--text-small);
  }
  th,
  td {
    padding: var(--space-1);
    text-align: left;
  }
  td {
    text-align: center;
    font-variant-numeric: tabular-nums;
  }
  thead th {
    text-align: center;
  }
  th.red {
    color: var(--red);
  }
  th.blue {
    color: var(--blue);
  }
</style>
