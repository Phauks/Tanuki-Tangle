<script lang="ts">
  import { cardName, t, tDynamic } from "./i18n/index.svelte";
  import type { CardDefinition, CardMove, Seat } from "@game/rules";

  interface Props {
    card: CardDefinition;
    /** Blue's cards are drawn upside down, the way they face Blue across the table. */
    flipped?: boolean;
    selected?: boolean;
    highlighted?: boolean;
    dimmed?: boolean;
    note?: string;
    /** Whose card it is, for the coloured name band: a seat, or the waiting card between them. */
    seat?: Seat | "waiting";
    /** Smaller drawing for long lists. */
    compact?: boolean;
    /** One of the cards to pick between: drawn with a pulsing ring. */
    choosing?: boolean;
    /** A second drawing of a card already on the table, left out of the card glide. */
    copy?: boolean;
    /** Turned around just to look at: drawn from the other side, in the other side's colour, with a dashed edge. */
    looking?: boolean;
    /** The waiting card: an arrow in the name band pointing at the hand that takes it next. */
    pointer?: "up" | "down";
    /** Worn-out cards: plays left before this card wears out, out of the match's limit. */
    wear?: { left: number; limit: number };
    onclick?: () => void;
  }

  let { card, seat, flipped = false, selected = false, highlighted = false, dimmed = false, note, compact = false, choosing = false, copy = false, looking = false, pointer, wear, onclick }: Props = $props();

  /** Up to this many plays are drawn as marks; past it, only the words show. */
  const WEAR_MARKS = 8;

  const SQRT3 = Math.sqrt(3);

  interface Mark {
    x: number;
    y: number;
    move?: CardMove;
    kind: "piece" | "move" | "shuriken" | "empty";
  }

  function squareMarks(moves: CardMove[], shuriken?: [number, number]) {
    const reach = Math.max(2, ...moves.map((m) => Math.max(Math.abs(m.offset[0]), Math.abs(m.offset[1]))), ...(shuriken ? shuriken.map(Math.abs) : []));
    const marks: Mark[] = [];
    for (let dy = reach; dy >= -reach; dy--) {
      for (let dx = -reach; dx <= reach; dx++) {
        const move = moves.find((m) => m.offset[0] === dx && m.offset[1] === dy);
        const isShuriken = shuriken && shuriken[0] === dx && shuriken[1] === dy;
        marks.push({ x: dx, y: -dy, move, kind: dx === 0 && dy === 0 ? "piece" : move ? "move" : isShuriken ? "shuriken" : "empty" });
      }
    }
    return { marks, reach };
  }

  function hexReach(moves: CardMove[]): number {
    return Math.max(2, ...moves.map((m) => Math.max(Math.abs(m.offset[0]), Math.abs(m.offset[1]), Math.abs(m.offset[0] + m.offset[1]))));
  }

  function hexMarks(moves: CardMove[]) {
    const marks: Mark[] = [];
    const n = hexReach(moves);
    for (let q = -n; q <= n; q++) {
      for (let r = -n; r <= n; r++) {
        if (Math.abs(q + r) > n) continue;
        const move = moves.find((m) => m.offset[0] === q && m.offset[1] === r);
        marks.push({ x: 1.5 * q, y: SQRT3 * (r + q / 2), move, kind: q === 0 && r === 0 ? "piece" : move ? "move" : "empty" });
      }
    }
    return marks;
  }

  function hexPoints(cx: number, cy: number, size: number): string {
    return Array.from({ length: 6 }, (_, i) => {
      const a = (Math.PI / 3) * i;
      return `${cx + size * Math.cos(a)},${cy + size * Math.sin(a)}`;
    }).join(" ");
  }

  /** The piece's own square is in its team's colour; the squares it moves to are ink. */
  function fill(mark: Mark, spirit = false): string {
    if (mark.kind === "piece") return spirit ? "var(--spirit)" : band === "red" || band === "blue" ? `var(--${band})` : "var(--ink)";
    if (mark.kind === "shuriken") return "var(--shuriken)";
    if (mark.kind !== "move") return "var(--paper-light)";
    if (spirit) return "var(--spirit-soft)";
    return "var(--ink)";
  }

  /** The colour of the name band: the seat it belongs to, or the other seat's while it is turned to look. */
  const band = $derived(looking && (seat === "red" || seat === "blue") ? (seat === "red" ? "blue" : "red") : seat);

  /** The card's flavor text in the current language, if it has one. It never says how the card plays. */
  const flavor = $derived(card.flavorText ? tDynamic(`cardText.${card.id}`, {}, card.flavorText) : "");

  /** The card's seal character, shown as typed. */
  const glyph = $derived(card.glyph?.trim() ?? "");

  const grids = $derived.by(() => {
    const out: { label?: string; spirit: boolean; moves: CardMove[] }[] = [];
    const masterOnly = card.moves.filter((m) => m.piece === "master");
    const studentOnly = card.moves.filter((m) => m.piece === "student");
    // One card, two move sets: any square limited to the Master or the Students splits the card in two.
    if (masterOnly.length || studentOnly.length) {
      out.push({ label: t("card.students"), spirit: false, moves: card.moves.filter((m) => m.piece !== "master") });
      out.push({ label: t("card.master"), spirit: false, moves: card.moves.filter((m) => m.piece !== "student") });
    } else out.push({ spirit: false, moves: card.moves });
    if (card.spiritMoves) out.push({ label: t("card.thenSpirit"), spirit: true, moves: card.spiritMoves });
    return out;
  });
</script>

<button
  class="card {band ? `seat-${band}` : ''}"
  class:looking
  class:compact
  class:selected
  class:highlighted
  class:dimmed
  class:choosing
  class:flipped
  type="button"
  {onclick}
  aria-pressed={selected}
  title={flavor || undefined}
  data-flip-id={copy ? undefined : card.id}
>
  <span class="name"
    >{#if pointer}<svg class="pointer" viewBox="0 0 24 24" aria-hidden="true"><path d={pointer === "down" ? "M12 4v14M5 12l7 7 7-7" : "M12 20V6M5 12l7-7 7 7"} /></svg>{/if}{cardName(card)}{#if looking}<span class="visually-hidden"> {t("card.lookingOnly")}</span>{/if}</span>
  <span class="grids">
    {#if glyph}<span class="glyph" lang="ja" aria-hidden="true">{#each Array.from(glyph) as ch, i (i)}<span>{ch}</span>{/each}</span>{/if}
    {#each grids as grid, gi (gi)}
      <span class="grid">
        {#if card.topology === "square"}
          {@const { marks, reach } = squareMarks(grid.moves, gi === 0 ? card.shuriken : undefined)}
          <svg viewBox="{-reach - 0.5} {-reach - 0.5} {2 * reach + 1} {2 * reach + 1}" aria-hidden="true">
            {#each marks as m, i (i)}
              <rect x={m.x - 0.45} y={m.y - 0.45} width="0.9" height="0.9" rx="0.12" fill={fill(m, grid.spirit)} />
              {#if m.move?.when === "move-only"}
                <circle cx={m.x} cy={m.y} r="0.22" fill="var(--paper-light)" />
              {:else if m.move?.when === "capture-only"}
                <path d="M{m.x - 0.22} {m.y - 0.22} L{m.x + 0.22} {m.y + 0.22} M{m.x + 0.22} {m.y - 0.22} L{m.x - 0.22} {m.y + 0.22}" stroke="var(--paper-light)" stroke-width="0.12" />
              {/if}
              {#if m.kind === "shuriken"}
                <path d="M{m.x} {m.y - 0.3} L{m.x + 0.08} {m.y - 0.08} L{m.x + 0.3} {m.y} L{m.x + 0.08} {m.y + 0.08} L{m.x} {m.y + 0.3} L{m.x - 0.08} {m.y + 0.08} L{m.x - 0.3} {m.y} L{m.x - 0.08} {m.y - 0.08} Z" fill="var(--paper-light)" />
              {/if}
            {/each}
          </svg>
        {:else}
          {@const n = hexReach(grid.moves)}
          <svg viewBox="{-1.5 * n - 1} {-1.732 * n - 1} {3 * n + 2} {3.464 * n + 2}" aria-hidden="true">
            {#each hexMarks(grid.moves) as m, i (i)}
              <polygon points={hexPoints(m.x, m.y, 0.92)} fill={fill(m, grid.spirit)} stroke="var(--paper)" stroke-width="0.1" />
              {#if m.move?.when === "move-only"}
                <circle cx={m.x} cy={m.y} r="0.3" fill="var(--paper-light)" />
              {:else if m.move?.when === "capture-only"}
                <path d="M{m.x - 0.3} {m.y - 0.3} L{m.x + 0.3} {m.y + 0.3} M{m.x + 0.3} {m.y - 0.3} L{m.x - 0.3} {m.y + 0.3}" stroke="var(--paper-light)" stroke-width="0.16" />
              {/if}
            {/each}
          </svg>
        {/if}
        {#if grid.label}<span class="grid-label">{grid.label}</span>{/if}
      </span>
    {/each}
  </span>
  {#if flavor && !compact}<span class="flavor">{flavor}</span>{/if}
  {#if wear}
    <span class="wear" class:low={wear.left === 1} title={t("game.wearLeft", { count: wear.left })}>
      {#if wear.limit <= WEAR_MARKS}
        <span class="wear-marks" aria-hidden="true">
          {#each Array.from({ length: wear.limit }, (_, i) => i < wear.left) as fresh, i (i)}
            <span class="wear-mark" class:spent={!fresh}></span>
          {/each}
        </span>
        <span class="visually-hidden">{t("game.wearLeft", { count: wear.left })}</span>
      {:else}
        {t("game.wearLeft", { count: wear.left })}
      {/if}
    </span>
  {/if}
  {#if note}<span class="note">{note}</span>{/if}
</button>

<style>
  .card {
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    gap: 0.3rem;
    padding: 0.5rem 0.6rem;
    min-width: 7.5rem;
    border: var(--keyline) solid var(--line);
    border-radius: var(--radius);
    background: var(--paper);
    color: var(--ink);
    font: inherit;
    cursor: pointer;
    transition: transform 0.15s ease, box-shadow 0.15s ease;
  }
  /* A seat's card: ink outline, printed shadow and a band of the seat's colour behind the name. */
  .card[class*="seat-"] {
    padding-top: 0;
    border-color: var(--ink);
    background: var(--surface-sunken);
    box-shadow: var(--shadow-print);
    overflow: hidden;
  }
  .card[class*="seat-"] .name {
    align-self: stretch;
    margin: 0 -0.6rem;
    padding: var(--space-1) var(--space-2);
    border-bottom: var(--keyline) solid var(--ink);
    text-align: center;
  }
  .card.seat-red .name {
    background: var(--red);
    color: var(--paper-light);
  }
  .card.seat-blue .name {
    background: var(--blue);
    color: var(--paper-light);
  }
  .card.seat-waiting .name {
    background: var(--accent);
    color: var(--ink);
  }
  .card.compact[class*="seat-"] .name {
    margin: 0 -0.4rem;
  }
  /*
   * The name sits on the edge nearest whoever plays the card this way round:
   * at the top for the player at the bottom of the screen, at the bottom for
   * the player across the table.
   */
  .card.flipped[class*="seat-"] {
    padding-top: 0.5rem;
    padding-bottom: 0;
  }
  .card.flipped[class*="seat-"] .name {
    order: 2;
    border-bottom: none;
    border-top: var(--keyline) solid var(--ink);
  }
  .card .name .pointer {
    width: 1em;
    height: 1em;
    margin-right: var(--space-1);
    vertical-align: -0.15em;
    fill: none;
    stroke: currentColor;
    stroke-width: 3;
    stroke-linecap: round;
    stroke-linejoin: round;
    transform: none;
  }
  .card.looking {
    border-style: dashed;
  }
  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .wear {
    font-size: var(--text-label);
    color: var(--muted);
  }
  .wear-marks {
    display: flex;
    gap: var(--space-1);
  }
  /* One mark per play left: filled while fresh, hollow once spent. */
  .wear-mark {
    width: var(--space-2);
    height: var(--space-2);
    border: var(--keyline) solid var(--ink);
    border-radius: 50%;
    background: var(--ink);
  }
  .wear-mark.spent {
    background: transparent;
    border-color: var(--line);
  }
  .wear.low .wear-mark:not(.spent) {
    background: var(--red);
    border-color: var(--red);
  }
  /* Turning a card swaps its grid at once: no spin, which felt nauseating. */
  .card.flipped svg {
    transform: rotate(180deg);
  }
  .card.selected {
    border-color: var(--accent);
    background: var(--highlight);
    box-shadow: 0 0 0 calc(1.5 * var(--keyline)) var(--accent), var(--shadow-print);
    transform: translateY(calc(-1.5 * var(--keyline)));
  }
  .card.highlighted {
    border-color: var(--accent);
  }
  .card.choosing {
    border-color: var(--accent);
    animation: choose-pulse 1.2s ease-in-out infinite;
  }
  @keyframes choose-pulse {
    0%,
    100% {
      box-shadow: 0 0 0 var(--keyline) var(--accent), var(--shadow-print);
    }
    50% {
      box-shadow: 0 0 0 calc(3 * var(--keyline)) var(--accent), var(--shadow-print);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .card.choosing {
      animation: none;
      box-shadow: 0 0 0 calc(2 * var(--keyline)) var(--accent), var(--shadow-print);
    }
  }
  .card.dimmed {
    opacity: 0.55;
  }
  .name {
    font-weight: 600;
    letter-spacing: 0.02em;
  }
  .grids {
    display: flex;
    gap: 0.4rem;
  }
  .grid {
    display: flex;
    flex-direction: column;
    align-items: center;
  }
  svg {
    width: var(--card-grid-size);
    height: var(--card-grid-size);
  }
  .card.compact {
    min-width: 5.5rem;
    padding: 0.35rem 0.4rem;
    font-size: 0.85rem;
  }
  .card.compact svg {
    width: var(--card-grid-size-compact);
    height: var(--card-grid-size-compact);
  }
  .grid-label,
  .note {
    font-size: 0.7rem;
    color: var(--muted);
  }
  /* The seal character: stamped in vermilion ink, one character under the next, read top to bottom. */
  .glyph {
    display: flex;
    flex-direction: column;
    align-items: center;
    align-self: center;
    padding: var(--space-1);
    border: var(--keyline) solid var(--seal);
    border-radius: var(--radius);
    color: var(--seal);
    font-family: var(--font-glyph);
    font-size: var(--text-glyph);
    line-height: 1.1;
  }
  .card.compact .glyph {
    font-size: var(--text-glyph-compact);
  }
  .flavor {
    max-width: 12rem;
    font-size: 0.7rem;
    font-style: italic;
    line-height: 1.25;
    color: var(--muted);
    text-align: center;
  }
</style>
