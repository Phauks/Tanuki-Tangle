<script lang="ts">
  /**
   * The one colour picker: a row of round swatches, one per player colour,
   * and an optional "random" swatch. Used for your colour, a second player's
   * and the computer's.
   */
  import type { PlayerColor } from "@game/protocol";
  import { t } from "../i18n/index.svelte";
  import SettingRow from "./SettingRow.svelte";

  interface Props {
    label: string;
    value: PlayerColor | "random";
    colors: readonly PlayerColor[];
    onpick: (color: PlayerColor | "random") => void;
    /** Offer a random colour first. */
    random?: boolean;
    /** A colour another player already has: shown crossed out and not pickable. */
    taken?: PlayerColor;
  }
  let { label, value, colors, onpick, random = false, taken }: Props = $props();
  const id = $props.id();
</script>

<SettingRow {label} labelId={id} wrap>
  <span class="swatches" role="radiogroup" aria-labelledby={id}>
    {#if random}
      <button type="button" role="radio" class="swatch random" aria-checked={value === "random"} aria-label={t("setup.colorRandom")} title={t("setup.colorRandom")} onclick={() => onpick("random")}>?</button>
    {/if}
    {#each colors as color (color)}
      <button
        type="button"
        role="radio"
        class="swatch"
        style:--swatch="var(--seat-{color})"
        aria-checked={value === color}
        aria-label={color === taken ? t("setup.colorTaken", { color: t(`colors.${color}`) }) : t(`colors.${color}`)}
        title={color === taken ? t("setup.colorTaken", { color: t(`colors.${color}`) }) : t(`colors.${color}`)}
        disabled={color === taken}
        onclick={() => onpick(color)}
      >
        {#if color === taken}
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        {/if}
      </button>
    {/each}
  </span>
</SettingRow>

<style>
  .swatches {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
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
  .swatch {
    display: grid;
    place-items: center;
  }
  .swatch:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }
  .swatch svg {
    width: 70%;
    height: 70%;
    fill: none;
    stroke: var(--paper-light);
    stroke-width: 3.5;
    stroke-linecap: round;
  }
  .swatch.random {
    background: var(--surface);
    font-weight: 700;
    color: var(--ink);
  }
  .swatch[aria-checked="true"] {
    box-shadow:
      0 0 0 var(--keyline) var(--paper-light),
      0 0 0 calc(2 * var(--keyline)) var(--ink);
  }
</style>
