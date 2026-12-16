<script lang="ts">
  import { templesOf } from "@game/rules";
  import type { BoardCell, BoardDefinition, CellId, Piece } from "@game/rules";
  import { t } from "./i18n/index.svelte";
  import { seatName } from "./words";
  import { HEX, SQUARE, boardLayout, hexCorners } from "./scene/layout";
  import { NO_TERRAIN_MARKS } from "./terrain-marks";
  import type { TerrainMarks } from "./terrain-marks";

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
    /** Turn the board half a turn, so Blue's side is at the bottom. */
    upsideDown?: boolean;
    /** Pieces to pick between, marked like a selected piece. */
    choices?: Set<CellId>;
    /** Cells to bring forward while the rest of the board dims (the Rules tab's hover). */
    spotlight?: Set<CellId> | null;
    /** A Ninja the viewer is allowed to see. */
    ninja: string | null;
    lastMove: { from: CellId; to: CellId } | null;
    /** Hill cells to mark, when the Hold the hill rule is on. */
    hills?: CellId[];
    /** Pieces stuck in a mire and caved-in sinkholes, when the Terrain rules are on. */
    marks?: TerrainMarks;
    oncell: (cell: CellId) => void;
    /** The cell under the pointer or keyboard focus, or null when it leaves the board. */
    onhover?: (cell: CellId | null) => void;
    /**
     * A piece is being dragged: `at` is where it is now, in board units, and
     * null when it is let go (`dropped` is true when it was let go on a square
     * it can move to, which then gets an `oncell` like a click).
     */
    ondrag?: (from: CellId, at: { x: number; y: number } | null, dropped: boolean) => void;
    /**
     * When the animated scene draws the board and pieces underneath, this SVG
     * stays on top as a see-through layer that only takes clicks, keyboard
     * focus and screen reader labels.
     */
    overlay?: boolean;
    /** Lets the animated scene measure where the board sits on screen. */
    element?: SVGSVGElement | null;
    /** Arrows drawn over the board, such as the better move in a game review. */
    arrows?: { from: CellId; to: CellId }[];
    /** A small round mark on a cell's corner, such as a move's review label. */
    badge?: { cell: CellId; mark: string; color: string; label: string } | null;
    /**
     * Assist: target squares where the move wins at once ("wins"), or where every
     * move there lets the other side win next turn ("loses"), with words saying why.
     */
    warnings?: Map<CellId, { kind: "wins" | "loses"; label: string }>;
  }

  let { board, pieces, selected, targets, revealTargets, spiritTargets, clickable, upsideDown = false, choices, spotlight = null, ninja, lastMove, hills = [], marks = NO_TERRAIN_MARKS, oncell, onhover, ondrag, overlay = false, element = $bindable(null), arrows = [], badge = null, warnings }: Props = $props();

  const layout = $derived(boardLayout(board, upsideDown));

  const cellById = $derived(new Map(board.cells.map((c) => [c.id, c])));

  function hexPoints(cx: number, cy: number): string {
    return hexCorners(cx, cy, HEX - 2)
      .map((c) => `${c.x},${c.y}`)
      .join(" ");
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
    const shown = p.id === ninja ? t("pieces.hiddenNinja", { piece: name }) : name;
    return marks.held.has(p.cell) ? t("pieces.stuck", { piece: shown }) : shown;
  }

  /** One outline per cell, used to cut the spotlit cells out of the dimming wash. */
  function cellOutline(cell: BoardCell): string {
    const p = layout.pos(cell);
    if (board.topology === "square") {
      const h = SQUARE / 2;
      return `M${p.x - h} ${p.y - h}h${SQUARE}v${SQUARE}h${-SQUARE}Z`;
    }
    const corners = hexCorners(p.x, p.y, HEX);
    return `M${corners.map((c) => `${c.x} ${c.y}`).join("L")}Z`;
  }
  const view = $derived({ x: layout.minX - 6, y: layout.minY - 6, w: layout.maxX - layout.minX + 12, h: layout.maxY - layout.minY + 12 });
  const spotlit = $derived(spotlight && spotlight.size > 0 ? board.cells.filter((c) => spotlight.has(c.id)) : []);

  /*
   * Drag and drop, alongside clicking: press on a piece you can move, drag it
   * to a square and let go. It is the same as clicking the piece, then the
   * square, so the game sees no difference. Keyboard and screen reader play
   * stay on the cells' own Enter and Space.
   */
  interface Drag {
    from: CellId;
    pointer: number;
    x0: number;
    y0: number;
    /** False until the pointer has moved far enough to be a drag rather than a click. */
    moving: boolean;
    at: { x: number; y: number } | null;
    over: CellId | null;
  }
  let drag = $state<Drag | null>(null);
  /** The click that ends a drag is not a click on a cell. */
  let swallowClick = false;
  /** How far, in CSS pixels, the pointer moves before a press becomes a drag. */
  const DRAG_START = 6;

  function cellOf(target: EventTarget | null): CellId | null {
    const el = target instanceof Element ? target.closest<SVGGElement>("[data-cell]") : null;
    return (el?.dataset.cell as CellId | undefined) ?? null;
  }

  function boardPoint(e: PointerEvent): { x: number; y: number } | null {
    const m = element?.getScreenCTM();
    if (!m) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  }

  const canLand = (cell: CellId) => targets.has(cell) || revealTargets.has(cell) || spiritTargets.has(cell);
  const grabbable = $derived(new Set(pieces.map((p) => p.cell).filter((cell) => clickable.has(cell))));

  function pointerDown(e: PointerEvent): void {
    if (e.button !== 0) return;
    const cell = cellOf(e.target);
    if (!cell || !grabbable.has(cell)) return;
    drag = { from: cell, pointer: e.pointerId, x0: e.clientX, y0: e.clientY, moving: false, at: null, over: null };
  }

  function pointerMove(e: PointerEvent): void {
    if (!drag || e.pointerId !== drag.pointer) return;
    if (!drag.moving) {
      if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < DRAG_START) return;
      drag.moving = true;
      element?.setPointerCapture(e.pointerId);
      if (selected !== drag.from) oncell(drag.from);
    }
    drag.at = boardPoint(e);
    drag.over = cellOf(document.elementFromPoint(e.clientX, e.clientY));
    if (drag.at) ondrag?.(drag.from, drag.at, false);
  }

  function pointerUp(e: PointerEvent): void {
    const d = drag;
    if (!d || e.pointerId !== d.pointer) return;
    drag = null;
    if (!d.moving) return;
    swallowClick = true;
    setTimeout(() => (swallowClick = false), 0);
    const to = d.over;
    const lands = !!to && to !== d.from && canLand(to);
    ondrag?.(d.from, null, lands);
    if (lands && to) oncell(to);
  }

  function pointerCancel(e: PointerEvent): void {
    if (!drag || e.pointerId !== drag.pointer) return;
    if (drag.moving) ondrag?.(drag.from, null, false);
    drag = null;
  }

  function clickCapture(e: MouseEvent): void {
    if (!swallowClick) return;
    swallowClick = false;
    e.stopPropagation();
    e.preventDefault();
  }

  function cellLabel(cell: CellId, temple: "red" | "blue" | null): string {
    const warning = warnings?.get(cell);
    return warning ? `${baseLabel(cell, temple)}. ${warning.label}` : baseLabel(cell, temple);
  }
  function baseLabel(cell: CellId, temple: "red" | "blue" | null): string {
    const closed = marks.closed.get(cell);
    if (closed !== undefined) return t("board.cellClosed", { cell, count: closed });
    if (temple) return t("board.cellTemple", { cell, seat: seatName(temple) });
    if (hills.includes(cell)) return t("board.cellHill", { cell });
    return t("board.cell", { cell });
  }
</script>

<svg bind:this={element} class="board" class:overlay style:--aspect={(layout.maxX - layout.minX + 12) / (layout.maxY - layout.minY + 12)} viewBox="{layout.minX - 6} {layout.minY - 6} {layout.maxX - layout.minX + 12} {layout.maxY - layout.minY + 12}" role="grid" tabindex="-1" aria-label={t("board.label")} class:dragging={drag?.moving} onpointerdown={pointerDown} onpointermove={pointerMove} onpointerup={pointerUp} onpointercancel={pointerCancel} onclickcapture={clickCapture}>
  {#each board.cells as cell (cell.id)}
    {@const p = layout.pos(cell)}
    {@const temple = templeOf(cell.id)}
    <g
      class="cell"
      class:target={targets.has(cell.id)}
      class:reveal={revealTargets.has(cell.id)}
      class:spirit-target={spiritTargets.has(cell.id)}
      class:selected={selected === cell.id || !!choices?.has(cell.id)}
      class:last={lastMove && (lastMove.from === cell.id || lastMove.to === cell.id)}
      class:temple-red={temple === "red"}
      data-terrain={cell.terrain ?? "plain"}
      class:temple-blue={temple === "blue"}
      class:grab={grabbable.has(cell.id)}
      class:drop={!!drag?.moving && drag.over === cell.id && canLand(cell.id)}
      data-cell={cell.id}
      role="gridcell"
      tabindex="0"
      aria-label={cellLabel(cell.id, temple)}
      onclick={() => oncell(cell.id)}
      onpointerenter={() => onhover?.(cell.id)}
      onpointerleave={() => onhover?.(null)}
      onfocus={() => onhover?.(cell.id)}
      onblur={() => onhover?.(null)}
      onkeydown={(e) => (e.key === "Enter" || e.key === " ") && oncell(cell.id)}
    >
      {#if board.topology === "square"}
        <rect x={p.x - SQUARE / 2 + 2} y={p.y - SQUARE / 2 + 2} width={SQUARE - 4} height={SQUARE - 4} rx="6" />
      {:else}
        <polygon points={hexPoints(p.x, p.y)} />
      {/if}
      {#if hills.includes(cell.id)}
        <path class="hill-mark" d="M{p.x - 26} {p.y + 24} L{p.x - 8} {p.y + 6} L{p.x} {p.y + 14} L{p.x + 12} {p.y} L{p.x + 26} {p.y + 24} Z" />
      {/if}
      {#if marks.closed.has(cell.id)}
        {@const left = marks.closed.get(cell.id) ?? 0}
        <g class="sinkhole-mark">
          <title>{t("board.closedTitle", { count: left })}</title>
          <ellipse cx={p.x} cy={p.y} rx="27" ry="22" class="hole" />
          <path class="crack" d="M{p.x - 27} {p.y} l-8 -5 M{p.x + 27} {p.y} l9 4 M{p.x} {p.y - 22} l3 -9 M{p.x - 4} {p.y + 22} l-4 8" />
          <text x={p.x} y={p.y} font-size="24" class="turns-left">{left}</text>
        </g>
      {/if}
      {#if temple}
        <path class="temple-mark" d="M{p.x - 16} {p.y + 18} L{p.x - 16} {p.y - 8} M{p.x + 16} {p.y + 18} L{p.x + 16} {p.y - 8} M{p.x - 22} {p.y - 10} L{p.x + 22} {p.y - 10} M{p.x - 19} {p.y - 2} L{p.x + 19} {p.y - 2}" />
      {/if}
    </g>
  {/each}

  {#each pieces as piece (piece.id)}
    {@const c = cellById.get(piece.cell)}
    {#if c}
      {@const p = drag?.moving && drag.at && drag.from === piece.cell ? drag.at : layout.pos(c)}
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

  <!-- Mud around pieces stuck in a mire. Drawn apart from the pieces so it also shows over the animated scene. -->
  {#each [...marks.held] as cellId (cellId)}
    {@const c = cellById.get(cellId)}
    {#if c}
      {@const p = layout.pos(c)}
      <g class="mire-mark" pointer-events="none" aria-hidden="true">
        <path d="M{p.x - 32} {p.y + 14} q8 -7 16 0 t16 0 t16 0 t16 0 l0 10 q-32 10 -64 0 Z" />
        <circle cx={p.x - 20} cy={p.y + 22} r="2.5" class="bubble" />
        <circle cx={p.x + 16} cy={p.y + 21} r="2" class="bubble" />
      </g>
    {/if}
  {/each}

  {#each arrows as arrow, i (i)}
    {@const a = cellById.get(arrow.from)}
    {@const b = cellById.get(arrow.to)}
    {#if a && b}
      {@const p = layout.pos(a)}
      {@const q = layout.pos(b)}
      {@const len = Math.hypot(q.x - p.x, q.y - p.y) || 1}
      {@const ux = (q.x - p.x) / len}
      {@const uy = (q.y - p.y) / len}
      <g class="arrow" aria-hidden="true">
        <line x1={p.x} y1={p.y} x2={q.x - ux * 26} y2={q.y - uy * 26} />
        <polygon points="{q.x + ux * 4},{q.y + uy * 4} {q.x - ux * 30 - uy * 18},{q.y - uy * 30 + ux * 18} {q.x - ux * 30 + uy * 18},{q.y - uy * 30 - ux * 18}" />
      </g>
    {/if}
  {/each}

  {#if badge}
    {@const c = cellById.get(badge.cell)}
    {#if c}
      {@const p = layout.pos(c)}
      {@const corner = board.topology === "square" ? SQUARE / 2 - 12 : HEX * 0.62}
      <g class="badge" style:--badge-color={badge.color} transform="translate({p.x + corner}, {p.y - corner})" role="img" aria-label={badge.label}>
        <circle r="15" />
        <text text-anchor="middle" dominant-baseline="central">{badge.mark}</text>
      </g>
    {/if}
  {/if}

  {#if warnings && warnings.size > 0}
    <g class="assist" pointer-events="none">
      {#each board.cells.filter((c) => warnings.has(c.id)) as cell (cell.id)}
        {@const w = warnings.get(cell.id)!}
        {@const p = layout.pos(cell)}
        {@const corner = board.topology === "square" ? SQUARE / 2 - 12 : HEX * 0.62}
        <g class="assist-mark {w.kind}">
          <title>{w.label}</title>
          <path class="assist-ring" d={cellOutline(cell)} transform="translate({p.x}, {p.y}) scale(0.86) translate({-p.x}, {-p.y})" />
          <g transform="translate({p.x - corner}, {p.y - corner})">
            {#if w.kind === "loses"}
              <path class="assist-sign" d="M0 -15 L14 11 L-14 11 Z" />
              <path class="assist-glyph" d="M0 -6 V3 M0 6.5 V7" />
            {:else}
              <circle class="assist-sign" r="14" />
              <path class="assist-glyph" d="M0 -8 L2.4 -2.6 L8 -2.4 L3.6 1.2 L5 7 L0 3.8 L-5 7 L-3.6 1.2 L-8 -2.4 L-2.4 -2.6 Z" />
            {/if}
          </g>
        </g>
      {/each}
    </g>
  {/if}

  {#if spotlit.length > 0}
    <!-- Everything but the spotlit cells sinks under a paper wash; the spotlit ones get a ring. -->
    <g class="spotlight" pointer-events="none" aria-hidden="true">
      <path class="wash" fill-rule="evenodd" d="M{view.x} {view.y}h{view.w}v{view.h}h{-view.w}Z {spotlit.map(cellOutline).join(' ')}" />
      {#each spotlit as cell (cell.id)}<path class="ring" d={cellOutline(cell)} />{/each}
    </g>
  {/if}
</svg>

<style>
  /*
   * The table may set --board-max-w and --board-max-h (the room it has); the
   * board then fills as much of that as its shape allows. The animated scene's
   * stage adds --scene-pad-x and --scene-pad-y for its frame around the board.
   */
  .board {
    width: min(
      calc(var(--board-max-w, min(92vw, 34rem)) - var(--scene-pad-x, 0px)),
      calc((var(--board-max-h, 400vh) - var(--scene-pad-y, 0px)) * var(--aspect, 1))
    );
    height: auto;
    user-select: none;
  }
  /* As a see-through layer over the animated scene, only focus rings show. */
  .board.overlay .cell rect,
  .board.overlay .cell polygon {
    fill: transparent !important;
    stroke: transparent;
  }
  .board.overlay .cell:focus-visible rect,
  .board.overlay .cell:focus-visible polygon {
    stroke: var(--accent);
  }
  /* Pieces you can move can be dragged; touch drags them instead of scrolling the page. */
  .cell.grab {
    touch-action: none;
  }
  .cell.grab rect,
  .cell.grab polygon {
    cursor: grab;
  }
  .board.dragging,
  .board.dragging .cell rect,
  .board.dragging .cell polygon {
    cursor: grabbing;
  }
  /* The square under a dragged piece, when it can land there. */
  .board .cell.drop rect,
  .board .cell.drop polygon {
    stroke: var(--accent);
    stroke-width: 5;
  }
  .board.overlay .piece,
  .board.overlay .temple-mark {
    display: none;
  }
  .spotlight .wash {
    fill: var(--paper-light);
    opacity: 0.72;
  }
  .spotlight .ring {
    fill: none;
    stroke: var(--accent);
    stroke-width: 5;
    animation: spot-pulse 1.2s ease-in-out infinite alternate;
  }
  @keyframes spot-pulse {
    to {
      stroke-width: 2;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .spotlight .ring {
      animation: none;
    }
  }
  .cell rect,
  .cell polygon {
    fill: var(--paper-light);
    stroke: var(--line);
    stroke-width: 2;
    cursor: pointer;
    transition: fill 0.12s ease;
  }
  /* No browser focus ring: a clicked cell would get a second frame around the scene's own selection marks. Keyboard focus is shown by the stroke below. */
  .cell:focus,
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
  .cell[data-terrain="mire"] rect,
  .cell[data-terrain="mire"] polygon {
    fill: var(--terrain-mire);
  }
  .cell[data-terrain="sinkhole"] rect,
  .cell[data-terrain="sinkhole"] polygon {
    fill: var(--terrain-sinkhole);
  }
  .sinkhole-mark {
    pointer-events: none;
  }
  .sinkhole-mark .hole {
    fill: var(--sinkhole-open);
    stroke: var(--ink);
    stroke-width: 2;
    opacity: 0.85;
  }
  .sinkhole-mark .crack {
    stroke: var(--ink);
    stroke-width: 2;
    fill: none;
    opacity: 0.7;
  }
  .sinkhole-mark .turns-left {
    fill: var(--paper-light);
    font-weight: 700;
    text-anchor: middle;
    dominant-baseline: central;
  }
  .mire-mark path {
    fill: var(--mire-mud);
    stroke: var(--ink);
    stroke-width: 2;
  }
  .mire-mark .bubble {
    fill: var(--terrain-mire);
    stroke: var(--ink);
    stroke-width: 1;
  }
  .hill-mark {
    fill: var(--terrain-grass);
    stroke: var(--muted);
    stroke-width: 1.5;
    opacity: 0.85;
    pointer-events: none;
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
  .arrow {
    pointer-events: none;
    opacity: 0.85;
  }
  .arrow line {
    stroke: var(--review-arrow);
    stroke-width: 10;
    stroke-linecap: round;
  }
  .arrow polygon {
    fill: var(--review-arrow);
    stroke: var(--paper-light);
    stroke-width: 2;
    stroke-linejoin: round;
  }
  .badge {
    pointer-events: none;
  }
  .badge circle {
    fill: var(--badge-color);
    stroke: var(--paper-light);
    stroke-width: 3;
  }
  .badge text {
    fill: var(--paper-light);
    font-size: 15px;
    font-weight: 700;
  }
  .assist-ring {
    fill: none;
    stroke-width: 4;
  }
  .assist-mark.loses .assist-ring {
    stroke: var(--assist-loses);
    stroke-dasharray: 8 6;
  }
  .assist-mark.wins .assist-ring {
    stroke: var(--assist-wins);
  }
  .assist-mark.loses .assist-sign {
    fill: var(--assist-loses);
  }
  .assist-mark.wins .assist-sign {
    fill: var(--assist-wins);
  }
  .assist-sign {
    stroke: var(--paper-light);
    stroke-width: 2.5;
    stroke-linejoin: round;
  }
  .assist-mark.loses .assist-glyph {
    fill: none;
    stroke: var(--paper-light);
    stroke-width: 3.2;
    stroke-linecap: round;
  }
  .assist-mark.wins .assist-glyph {
    fill: var(--paper-light);
  }
  .ninja {
    fill: var(--ink);
    stroke: var(--paper-light);
    stroke-width: 2;
  }
</style>
