<script lang="ts">
  import type { MoveReview } from "@game/opponent";
  import { KEY_CLASSES, winCurve } from "@game/opponent";
  import { t } from "../i18n/index.svelte";
  import PlayerIcon from "./PlayerIcon.svelte";
  import { KIND_MARK, kindColor } from "./marks";

  /**
   * The replay's transport, laid out like a music player: the timeline is the
   * game's win-chance graph (like a track's waveform), with the review's key
   * moments marked on it, and the usual buttons under it.
   */
  interface Props {
    step: number;
    total: number;
    playing: boolean;
    speed: number;
    /** Reviews so far, by action index (action i leads to step i + 1). None during a game. */
    reviews?: (MoveReview | undefined)[];
    /** Smaller, for the game's History tab. */
    compact?: boolean;
    onseek: (step: number) => void;
    ontoggle: () => void;
    onspeed: () => void;
  }

  let { step, total, playing, speed, reviews = [], compact = false, onseek, ontoggle, onspeed }: Props = $props();
  /** The key-moment buttons need a review to know the key moments. */
  const hasReview = $derived(reviews.length > 0);

  const width = $derived(Math.max(1, total));
  /** Red's chance at each step that the review has reached. */
  const curve = $derived(winCurve(reviews).slice(0, total + 1));
  const line = $derived(curve.map((v, i) => `${i},${100 - v}`).join(" "));
  const area = $derived(curve.length > 1 ? `0,100 ${line} ${curve.length - 1},100` : "");
  const keys = $derived(
    reviews
      .map((r) => (r?.kind && KEY_CLASSES.includes(r.kind) ? r : null))
      .filter((r): r is MoveReview => r !== null),
  );
  const keySteps = $derived(keys.map((r) => r.index + 1));
  const previousKey = $derived([...keySteps].reverse().find((s) => s < step) ?? null);
  const nextKey = $derived(keySteps.find((s) => s > step) ?? null);
  const pct = (s: number) => `${(s / width) * 100}%`;
  /** Marks sit on the curve, but never so near the edge that they get cut off. */
  const dotTop = (redChance: number) => Math.max(18, Math.min(82, 100 - redChance));
</script>

<div class="player" class:compact role="group" aria-label={t("player.label")}>
  <div class="wave">
    <svg viewBox="0 0 {width} 100" preserveAspectRatio="none" aria-hidden="true">
      <rect class="blue-side" x="0" y="0" width={width} height="100" />
      {#if area}<polygon class="red-side" points={area} />{:else}<rect class="played" x="0" y="0" width={step} height="100" />{/if}
      <line class="even" x1="0" y1="50" x2={width} y2="50" vector-effect="non-scaling-stroke" />
      {#if curve.length > 1}<polyline class="curve" points={line} vector-effect="non-scaling-stroke" />{/if}
      <rect class="ahead" x={step} y="0" width={Math.max(0, width - step)} height="100" />
      <line class="head" x1={step} y1="0" x2={step} y2="100" vector-effect="non-scaling-stroke" />
    </svg>
    {#each keys as r (r.index)}
      {@const kind = r.kind!}
      <span class="dot" style:left={pct(r.index + 1)} style:top="{dotTop(curve[r.index + 1] ?? r.redWin)}%" style:--dot={kindColor(kind)} title={t(`review.kinds.${kind}`)}>{KIND_MARK[kind]}</span>
    {/each}
    <input
      class="seek"
      type="range"
      min="0"
      max={total}
      value={step}
      aria-label={t("player.seek")}
      aria-valuetext={step === 0 ? t("player.opening") : t("player.position", { step, total })}
      oninput={(e) => onseek(Number((e.currentTarget as HTMLInputElement).value))}
    />
  </div>

  <div class="controls">
    <span class="count">{t("player.count", { step, total })}</span>
    <div class="buttons">
      <button type="button" class="icon" onclick={() => onseek(0)} disabled={step === 0} aria-label={t("player.first")} title={t("player.first")}><PlayerIcon name="first" /></button>
      {#if hasReview}
        <button type="button" class="icon" onclick={() => previousKey !== null && onseek(previousKey)} disabled={previousKey === null} aria-label={t("player.previousKey")} title={t("player.previousKey")}><PlayerIcon name="previousKey" /></button>
      {/if}
      <button type="button" class="icon" onclick={() => onseek(step - 1)} disabled={step === 0} aria-label={t("player.previous")} title={t("player.previous")}><PlayerIcon name="previous" /></button>
      <button type="button" class="icon play" onclick={ontoggle} disabled={total === 0} aria-label={playing ? t("player.pause") : t("player.play")} title={playing ? t("player.pause") : t("player.play")}>
        <PlayerIcon name={playing ? "pause" : "play"} />
      </button>
      <button type="button" class="icon" onclick={() => onseek(step + 1)} disabled={step >= total} aria-label={t("player.next")} title={t("player.next")}><PlayerIcon name="next" /></button>
      {#if hasReview}
        <button type="button" class="icon" onclick={() => nextKey !== null && onseek(nextKey)} disabled={nextKey === null} aria-label={t("player.nextKey")} title={t("player.nextKey")}><PlayerIcon name="nextKey" /></button>
      {/if}
      <button type="button" class="icon" onclick={() => onseek(total)} disabled={step >= total} aria-label={t("player.last")} title={t("player.last")}><PlayerIcon name="last" /></button>
    </div>
    <button type="button" class="speed" onclick={onspeed} aria-label={t("player.speed", { speed })} title={t("player.speed", { speed })}>{t("player.speedShort", { speed })}</button>
  </div>
</div>

<style>
  .player {
    display: grid;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-3) var(--space-3);
    border: var(--keyline) solid var(--ink);
    border-radius: var(--radius);
    background: var(--surface);
    box-shadow: var(--shadow-print);
  }
  .player.compact {
    --player-wave-height: var(--player-wave-height-compact);
    --player-play-size: var(--player-play-size-compact);
    --player-button-size: var(--player-button-size-compact);
    padding: var(--space-2);
    gap: var(--space-1);
    box-shadow: none;
  }
  .wave {
    position: relative;
    height: var(--player-wave-height);
    border: var(--keyline) solid var(--ink);
    border-radius: var(--radius);
    overflow: hidden;
  }
  .wave:focus-within {
    outline: var(--keyline) solid var(--accent);
    outline-offset: var(--keyline);
  }
  svg {
    display: block;
    width: 100%;
    height: 100%;
  }
  .blue-side {
    fill: var(--blue-soft);
  }
  .red-side {
    fill: var(--red-soft);
  }
  /* No review to draw (during a game): the part played so far fills in, like a progress bar. */
  .played {
    fill: var(--highlight);
  }
  .even {
    stroke: var(--line);
    stroke-dasharray: 4 4;
  }
  .curve {
    fill: none;
    stroke: var(--ink);
    stroke-width: var(--keyline);
  }
  .ahead {
    fill: var(--surface);
    opacity: 0.55;
  }
  .head {
    stroke: var(--ink);
    stroke-width: calc(2 * var(--keyline));
  }
  .dot {
    position: absolute;
    transform: translate(-50%, -50%);
    min-width: calc(var(--review-badge) * 0.8);
    height: calc(var(--review-badge) * 0.8);
    padding: 0 var(--space-1);
    box-sizing: border-box;
    border-radius: calc(var(--review-badge) / 2);
    background: var(--dot);
    color: var(--paper-light);
    border: var(--keyline) solid var(--paper-light);
    font-size: var(--text-label);
    font-weight: 700;
    line-height: 1;
    display: grid;
    place-items: center;
    pointer-events: none;
  }
  .seek {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    opacity: 0;
    cursor: pointer;
  }
  .controls {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    grid-template-areas: "count buttons speed";
    align-items: center;
    gap: var(--space-2);
  }
  /* A phone: the counter and speed share a line, the buttons get their own. */
  @media (max-width: 40rem) {
    .controls {
      grid-template-columns: 1fr 1fr;
      grid-template-areas:
        "count speed"
        "buttons buttons";
      gap: var(--space-1);
    }
    .buttons {
      justify-content: center;
    }
  }
  .buttons {
    grid-area: buttons;
  }
  .speed {
    grid-area: speed;
  }
  .count {
    grid-area: count;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
    color: var(--muted);
    font-size: var(--text-small);
  }
  .buttons {
    display: flex;
    align-items: center;
    gap: var(--space-1);
  }
  .icon {
    width: var(--player-button-size);
    height: var(--player-button-size);
    padding: 0;
    display: grid;
    place-items: center;
    border-radius: 50%;
    border-color: transparent;
    background: transparent;
    color: var(--ink);
  }
  .icon:hover:not(:disabled) {
    background: var(--highlight);
  }
  .icon:disabled {
    color: var(--line);
    cursor: default;
  }
  .icon.play {
    width: var(--player-play-size);
    height: var(--player-play-size);
    background: var(--ink);
    color: var(--paper-light);
    border-color: var(--ink);
    box-shadow: var(--shadow-print);
  }
  .icon.play:hover:not(:disabled) {
    background: var(--ink);
    color: var(--accent-soft);
  }
  .speed {
    justify-self: end;
    padding: var(--space-1) var(--space-2);
    font-size: var(--text-small);
    font-variant-numeric: tabular-nums;
    border-radius: var(--radius);
  }
</style>
