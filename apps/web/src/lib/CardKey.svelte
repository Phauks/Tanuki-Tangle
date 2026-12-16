<script lang="ts">
  /**
   * The picture key for card marks, shown in the Rules tab. Each row draws the
   * mark the way Card.svelte draws it, next to what it means. Marks that only
   * some variants use appear only when a card in this game has them.
   */
  import { t } from "./i18n/index.svelte";
  import type { CardDefinition } from "@game/rules";

  interface Props {
    /** The cards in this game, to choose which rows to show. */
    cards: CardDefinition[];
    /** Whose colour "your piece" is drawn in: the seat at the bottom of the screen. */
    seat?: "red" | "blue";
  }

  let { cards, seat = "red" }: Props = $props();

  type Mark = "piece" | "move" | "moveOnly" | "captureOnly" | "twoSets" | "shuriken" | "spirit" | "spiritPiece";

  const uses = $derived({
    moveOnly: cards.some((c) => [...c.moves, ...(c.spiritMoves ?? [])].some((m) => m.when === "move-only")),
    captureOnly: cards.some((c) => [...c.moves, ...(c.spiritMoves ?? [])].some((m) => m.when === "capture-only")),
    twoSets: cards.some((c) => c.moves.some((m) => m.piece !== undefined)),
    shuriken: cards.some((c) => c.shuriken),
    spirit: cards.some((c) => c.spiritMoves?.length),
  });

  const rows = $derived(
    (
      [
        ["piece", true],
        ["move", true],
        ["moveOnly", uses.moveOnly],
        ["captureOnly", uses.captureOnly],
        ["twoSets", uses.twoSets],
        ["shuriken", uses.shuriken],
        ["spiritPiece", uses.spirit],
        ["spirit", uses.spirit],
      ] as [Mark, boolean][]
    )
      .filter(([, shown]) => shown)
      .map(([mark]) => mark),
  );

  function fill(mark: Mark): string {
    if (mark === "piece") return `var(--${seat})`;
    if (mark === "spiritPiece") return "var(--spirit)";
    if (mark === "shuriken") return "var(--shuriken)";
    if (mark === "spirit") return "var(--spirit-soft)";
    return "var(--ink)";
  }
</script>

<ul class="key" aria-label={t("key.title")}>
  {#each rows as mark (mark)}
    <li>
      <svg class="swatch" viewBox="-0.5 -0.5 1 1" aria-hidden="true">
        {#if mark === "twoSets"}
          <rect x="-0.45" y="-0.25" width="0.42" height="0.5" rx="0.08" fill={fill(mark)} />
          <rect x="0.03" y="-0.25" width="0.42" height="0.5" rx="0.08" fill={fill(mark)} />
        {:else}
          <rect x="-0.45" y="-0.45" width="0.9" height="0.9" rx="0.12" fill={fill(mark)} />
        {/if}
        {#if mark === "moveOnly"}
          <circle r="0.22" fill="var(--paper-light)" />
        {:else if mark === "captureOnly"}
          <path d="M-0.22 -0.22 L0.22 0.22 M0.22 -0.22 L-0.22 0.22" stroke="var(--paper-light)" stroke-width="0.12" />
        {:else if mark === "shuriken"}
          <path d="M0 -0.3 L0.08 -0.08 L0.3 0 L0.08 0.08 L0 0.3 L-0.08 0.08 L-0.3 0 L-0.08 -0.08 Z" fill="var(--paper-light)" />
        {/if}
      </svg>
      <span class="meaning">
        <strong>{t(`key.${mark}`)}</strong>
        <span>{t(`key.${mark}Hint`)}</span>
      </span>
    </li>
  {/each}
</ul>

<style>
  .key {
    display: grid;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: grid;
    grid-template-columns: var(--tap-size) 1fr;
    gap: var(--space-2);
    align-items: center;
  }
  .swatch {
    box-sizing: border-box;
    width: var(--tap-size);
    height: var(--tap-size);
    padding: var(--space-1);
    border: var(--keyline) solid var(--ink);
    border-radius: var(--radius);
    background: var(--surface-sunken);
  }
  .meaning {
    display: grid;
    font-size: var(--text-small);
    line-height: 1.3;
  }
  .meaning span {
    color: var(--muted);
  }
</style>
