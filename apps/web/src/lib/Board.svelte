<script lang="ts">
  import { templesOf } from "@game/rules";
  import type { BoardCell, BoardDefinition, CellId, Piece } from "@game/rules";
  import { t } from "./i18n/index.svelte";
  import { seatName } from "./words";

  interface Props {
    board: BoardDefinition;
    pieces: Piece[];
    selected: CellId | null;
    /** Cells the selected piece can move to. */
    targets: Set<CellId>;
    /** Cells a move would reveal a Ninja on. */
    revealTargets: Set<CellId>;
    /** Cells the Wind Spirit may move to, during the second step of a Wind Spirit card. */
    spiritTargets: Set<CellId>;
    /** Pieces that can be clicked right now. */
    clickable: Set<CellId>;
    /** A Ninja the viewer is allowed to see. */
    ninja: string | null;
    lastMove: { from: CellId; to: CellId } | null;
    oncell: (cell: CellId) => void;
  }

  let { board, pieces, selected, targets, revealTargets, spiritTargets, clickable, ninja, lastMove, oncell }: Props = $props();

  const SQRT3 = Math.sqrt(3);
  const SQUARE = 80;
  const HEX = 46;

  const layout = $derived.by(() => {
    if (board.topology === "square") {
      const maxY = Math.max(...board.cells.map((c) => c.y));
      const pos = (c: BoardCell) => ({ x: c.x * SQUARE + SQUARE / 2, y: (maxY - c.y) * SQUARE + SQUARE / 2 });
      const xs = board.cells.map((c) => pos(c).x);
      const ys = board.cells.map((c) => pos(c).y);
      return { pos, minX: Math.min(...xs) - SQUARE / 2, minY: Math.min(...ys) - SQUARE / 2, maxX: Math.max(...xs) + SQUARE / 2, maxY: Math.max(...ys) + SQUARE / 2 };
    }
    const pos = (c: BoardCell) => ({ x: 1.5 * HEX * c.x, y: SQRT3 * HEX * (c.y + c.x / 2) });
    const xs = board.cells.map((c) => pos(c).x);
    const ys = board.cells.map((c) => pos(c).y);
    return { pos, minX: Math.min(...xs) - HEX, minY: Math.min(...ys) - HEX, maxX: Math.max(...xs) + HEX, maxY: Math.max(...ys) + HEX };
  });

  const cellById = $derived(new Map(board.cells.map((c) => [c.id, c])));

  function hexPoints(cx: number, cy: number): string {
    return Array.from({ length: 6 }, (_, i) => {
      const a = (Math.PI / 3) * i;
      return `${cx + (HEX - 2) * Math.cos(a)},${cy + (HEX - 2) * Math.sin(a)}`;
    }).join(" ");
  }

  const temples = $derived({ red: new Set(templesOf(board, "red")), blue: new Set(templesOf(board, "blue")) });

  function templeOf(cell: CellId): "red" | "blue" | null {
    if (temples.red.has(cell)) return "red";
    if (temples.blue.has(cell)) return "blue";
    return null;
  }

  function pieceLabel(p: Piece): string {
    if (p.role === "spirit" || !p.owner) return t("pieces.spiritTitle");
    const name = t(p.role === "master" ? "pieces.master" : "pieces.student", { seat: seatName(p.owner) });
    return p.id === ninja ? t("pieces.hiddenNinja", { piece: name }) : name;
  }
</script>

<svg class="board" viewBox="{layout.minX - 6} {layout.minY - 6} {layout.maxX - layout.minX + 12} {layout.maxY - layout.minY + 12}" role="grid" aria-label={t("board.label")}>
  {#each board.cells as cell (cell.id)}
    {@const p = layout.pos(cell)}
    {@const temple = templeOf(cell.id)}
    <g
      class="cell"
      class:target={targets.has(cell.id)}
      class:reveal={revealTargets.has(cell.id)}
      class:spirit-target={spiritTargets.has(cell.id)}
      class:selected={selected === cell.id}
      class:last={lastMove && (lastMove.from === cell.id || lastMove.to === cell.id)}
      class:temple-red={temple === "red"}
      data-terrain={cell.terrain ?? "plain"}
      class:temple-blue={temple === "blue"}
      role="gridcell"
      tabindex="0"
      aria-label={temple ? t("board.cellTemple", { cell: cell.id, seat: seatName(temple) }) : t("board.cell", { cell: cell.id })}
      onclick={() => oncell(cell.id)}
      onkeydown={(e) => (e.key === "Enter" || e.key === " ") && oncell(cell.id)}
    >
      {#if board.topology === "square"}
        <rect x={p.x - SQUARE / 2 + 2} y={p.y - SQUARE / 2 + 2} width={SQUARE - 4} height={SQUARE - 4} rx="6" />
      {:else}
        <polygon points={hexPoints(p.x, p.y)} />
      {/if}
      {#if temple}
        <path class="temple-mark" d="M{p.x - 16} {p.y + 18} L{p.x - 16} {p.y - 8} M{p.x + 16} {p.y + 18} L{p.x + 16} {p.y - 8} M{p.x - 22} {p.y - 10} L{p.x + 22} {p.y - 10} M{p.x - 19} {p.y - 2} L{p.x + 19} {p.y - 2}" />
      {/if}
    </g>
  {/each}

  {#each pieces as piece (piece.id)}
    {@const c = cellById.get(piece.cell)}
    {#if c}
      {@const p = layout.pos(c)}
      <g class="piece {piece.owner ?? 'neutral'} {piece.role}" class:clickable={clickable.has(piece.cell)} style="transform: translate({p.x}px, {p.y}px)" aria-label={pieceLabel(piece)} pointer-events="none">
        {#if piece.role === "spirit"}
          <circle r="22" class="body" />
          <path class="swirl" d="M0 0 m-2 0 a4 4 0 1 1 6 4 a9 9 0 1 1 -14 -9 a14 14 0 0 1 22 -2" />
        {:else}
          <circle r={piece.role === "master" ? 28 : 21} class="body" />
          {#if piece.role === "master"}
            <path class="crown" d="M-13 6 L-13 -6 L-6 1 L0 -10 L6 1 L13 -6 L13 6 Z" />
          {/if}
          {#if piece.id === ninja}
            <circle r="9" class="ninja" />
          {/if}
        {/if}
      </g>
    {/if}
  {/each}
</svg>

<style>
  .board {
    width: min(92vw, 34rem);
    height: auto;
    user-select: none;
  }
  .cell rect,
  .cell polygon {
    fill: var(--paper-light);
    stroke: var(--line);
    stroke-width: 2;
    cursor: pointer;
    transition: fill 0.12s ease;
  }
  .cell:focus-visible {
    outline: none;
  }
  .cell:focus-visible rect,
  .cell:focus-visible polygon {
    stroke: var(--accent);
    stroke-width: 4;
  }
  .cell[data-terrain="grass"] rect,
  .cell[data-terrain="grass"] polygon {
    fill: var(--terrain-grass);
  }
  .cell[data-terrain="stone"] rect,
  .cell[data-terrain="stone"] polygon {
    fill: var(--terrain-stone);
  }
  .cell[data-terrain="wood"] rect,
  .cell[data-terrain="wood"] polygon {
    fill: var(--terrain-wood);
  }
  .cell[data-terrain="water"] rect,
  .cell[data-terrain="water"] polygon {
    fill: var(--terrain-water);
  }
  .cell[data-terrain="sand"] rect,
  .cell[data-terrain="sand"] polygon {
    fill: var(--terrain-sand);
  }
  .cell.temple-red rect,
  .cell.temple-red polygon {
    fill: var(--red-soft);
  }
  .cell.temple-blue rect,
  .cell.temple-blue polygon {
    fill: var(--blue-soft);
  }
  .cell.last rect,
  .cell.last polygon {
    fill: var(--last-move);
  }
  .cell.selected rect,
  .cell.selected polygon {
    fill: var(--accent-soft);
  }
  .cell.target rect,
  .cell.target polygon {
    fill: var(--target);
  }
  .cell.reveal rect,
  .cell.reveal polygon {
    fill: var(--shuriken-soft);
  }
  .cell.spirit-target rect,
  .cell.spirit-target polygon {
    fill: var(--spirit-soft);
  }
  .temple-mark {
    stroke: var(--muted);
    stroke-width: 3;
    fill: none;
    opacity: 0.5;
    pointer-events: none;
  }
  .piece {
    transition: transform 0.28s cubic-bezier(0.3, 1.4, 0.5, 1);
  }
  .piece .body {
    stroke: var(--ink);
    stroke-width: 2.5;
  }
  .piece.red .body {
    fill: var(--red);
  }
  .piece.blue .body {
    fill: var(--blue);
  }
  .piece.neutral .body {
    fill: var(--spirit);
  }
  .piece.clickable .body {
    stroke: var(--accent);
    stroke-width: 4;
  }
  .crown {
    fill: var(--paper-light);
    stroke: var(--ink);
    stroke-width: 1.5;
  }
  .swirl {
    fill: none;
    stroke: var(--paper-light);
    stroke-width: 3;
    stroke-linecap: round;
  }
  .ninja {
    fill: var(--ink);
    stroke: var(--paper-light);
    stroke-width: 2;
  }
</style>
