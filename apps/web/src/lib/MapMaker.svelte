<script lang="ts">
  import IconButton from "./ui/IconButton.svelte";
  import ListTable from "./ui/ListTable.svelte";
  import { boardSize } from "./board-size";
  import Toggle from "./ui/Toggle.svelte";
  import { TERRAINS, cellId, templesOf, validateBoard } from "@game/rules";
  import type { BoardCell, BoardDefinition, CellId, Terrain, Topology } from "@game/rules";
  import { t, tDynamic } from "./i18n/index.svelte";

  interface Props {
    maps: BoardDefinition[];
    onsave: (maps: BoardDefinition[]) => void;
  }

  let { maps, onsave }: Props = $props();

  type Tool = "cells" | "master" | "student" | "temple" | "center" | "hill" | Terrain | "plain";

  const SQRT3 = Math.sqrt(3);

  let editingId = $state<string | null>(null);
  let name = $state("");
  let topology = $state<Topology>("square");
  let width = $state(5);
  let height = $state(5);
  let radius = $state(3);
  let cells = $state<Record<CellId, BoardCell>>({});
  let master = $state<CellId | null>(null);
  let students = $state<CellId[]>([]);
  /** Red's temples. Blue's are their mirror images. */
  let temples = $state<CellId[]>([]);
  /** Hill cells for the Hold the hill rule. */
  let hills = $state<CellId[]>([]);
  let center = $state<CellId | null>(null);
  let tool = $state<Tool>("cells");
  let symmetric = $state(true);
  let problem = $state("");

  /** Every cell the grid could hold, present or not. */
  const slots = $derived.by(() => {
    const out: { id: CellId; x: number; y: number }[] = [];
    if (topology === "square") {
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) out.push({ id: cellId(x, y), x, y });
    } else {
      for (let q = -radius; q <= radius; q++)
        for (let r = -radius; r <= radius; r++) if (Math.abs(q + r) <= radius) out.push({ id: cellId(q, r), x: q, y: r });
    }
    return out;
  });

  /** Blue sits opposite Red: a half turn of the board. */
  function mirror(id: CellId): CellId {
    const [x, y] = id.split(",").map(Number) as [number, number];
    return topology === "square" ? cellId(width - 1 - x, height - 1 - y) : cellId(-x, -y);
  }

  function screen(slot: { x: number; y: number }) {
    return topology === "square" ? { x: slot.x, y: height - 1 - slot.y } : { x: 1.5 * slot.x, y: SQRT3 * (slot.y + slot.x / 2) };
  }

  function fresh() {
    const next: Record<CellId, BoardCell> = {};
    for (const s of slots) next[s.id] = { id: s.id, x: s.x, y: s.y };
    cells = next;
    if (topology === "square") {
      const mid = Math.floor((width - 1) / 2);
      master = cellId(mid, 0);
      students = Array.from({ length: width }, (_, x) => x)
        .filter((x) => x !== mid)
        .slice(0, 8)
        .map((x) => cellId(x, 0));
      center = cellId(mid, Math.floor((height - 1) / 2));
    } else {
      const bottom = (q: number) => Math.min(radius, radius - q);
      master = cellId(0, radius);
      students = [-2, -1, 1, 2].filter((q) => Math.abs(q) <= radius).map((q) => cellId(q, bottom(q)));
      center = cellId(0, 0);
    }
    temples = master ? [master] : [];
    hills = [];
    problem = "";
  }

  // Start with a full board of the chosen size.
  fresh();

  function resize() {
    if (topology === "square") {
      width = Math.max(3, Math.min(9, Math.round(width) || 5));
      height = Math.max(3, Math.min(9, Math.round(height) || 5));
    } else radius = Math.max(2, Math.min(5, radius));
    fresh();
  }

  function apply(id: CellId) {
    problem = "";
    const both = (fn: (cell: CellId) => void) => {
      fn(id);
      if (symmetric && mirror(id) !== id) fn(mirror(id));
    };
    if (tool === "cells") {
      const present = !!cells[id];
      both((c) => {
        const next = { ...cells };
        if (present) delete next[c];
        else {
          const [x, y] = c.split(",").map(Number) as [number, number];
          next[c] = { id: c, x, y };
        }
        cells = next;
        if (present) {
          students = students.filter((s) => s !== c);
          temples = temples.filter((s) => s !== c);
          hills = hills.filter((s) => s !== c);
          if (master === c) master = null;
          if (center === c) center = null;
        }
      });
      return;
    }
    if (!cells[id]) return;
    if (tool === "master") {
      // A temple that sat under the Master moves with it.
      if (master && temples.length === 1 && temples[0] === master) temples = [id];
      master = id;
      students = students.filter((s) => s !== id);
    } else if (tool === "hill") {
      const adding = !hills.includes(id);
      both((c) => {
        hills = adding ? [...hills.filter((h) => h !== c), c] : hills.filter((h) => h !== c);
      });
    } else if (tool === "temple") {
      temples = temples.includes(id) ? temples.filter((s) => s !== id) : [...temples, id];
    } else if (tool === "student") {
      students = students.includes(id) ? students.filter((s) => s !== id) : [...students.filter((s) => s !== master), id];
    } else if (tool === "center") {
      center = id;
    } else {
      const terrain = tool === "plain" ? undefined : tool;
      both((c) => {
        const cell = cells[c];
        if (!cell) return;
        const { terrain: _old, ...rest } = cell;
        cells = { ...cells, [c]: terrain ? { ...rest, terrain } : rest };
      });
    }
  }

  function build(): BoardDefinition | string {
    if (!master) return t("mapMaker.needMaster");
    if (temples.length === 0) return t("mapMaker.needTemple");
    if (!center) return t("mapMaker.needCenter");
    const blueMaster = mirror(master);
    const blueStudents = students.map(mirror);
    if (!cells[blueMaster] || blueStudents.some((s) => !cells[s])) return t("mapMaker.blueOffBoard");
    if ([master, ...students].some((c) => c === blueMaster || blueStudents.includes(c))) return t("mapMaker.overlap");
    const redTemples = [...temples];
    if (redTemples.some((c) => redTemples.includes(mirror(c)))) return t("mapMaker.templeOverlap");
    const id = editingId ?? `map-${Math.random().toString(36).slice(2, 10)}`;
    return {
      id,
      name: name.trim() || t("mapMaker.untitled"),
      topology,
      cells: Object.values(cells).map((c) => ({ ...c })),
      start: { red: { master, students: [...students] }, blue: { master: blueMaster, students: blueStudents } },
      temples: { red: redTemples[0] as CellId, blue: mirror(redTemples[0] as CellId) },
      ...(redTemples.length > 1 ? { extraTemples: { red: redTemples.slice(1), blue: redTemples.slice(1).map(mirror) } } : {}),
      center,
      ...(hills.length ? { hills: [...hills] } : {}),
    };
  }

  function save() {
    const board = build();
    if (typeof board === "string") {
      problem = board;
      return;
    }
    // The engine's reasons are for developers; the player sees a translated one.
    if (validateBoard(board)) {
      problem = t("mapMaker.invalid");
      return;
    }
    onsave([...maps.filter((m) => m.id !== board.id), board]);
    editingId = null;
    name = "";
    fresh();
  }

  function edit(map: BoardDefinition) {
    editingId = map.id;
    name = map.name;
    topology = map.topology;
    if (map.topology === "square") {
      width = Math.max(...map.cells.map((c) => c.x)) + 1;
      height = Math.max(...map.cells.map((c) => c.y)) + 1;
    } else radius = Math.max(...map.cells.map((c) => Math.max(Math.abs(c.x), Math.abs(c.y), Math.abs(c.x + c.y))));
    cells = Object.fromEntries(map.cells.map((c) => [c.id, { ...c }]));
    // The map maker draws Red's side and mirrors it for Blue.
    const redStart = map.start.red ?? { master: map.center, students: [] };
    master = redStart.master;
    students = [...redStart.students];
    temples = templesOf(map, "red");
    hills = [...(map.hills ?? [])];
    center = map.center;
    problem = "";
  }

  function remove(map: BoardDefinition) {
    onsave(maps.filter((m) => m.id !== map.id));
  }

  function hexPoints(cx: number, cy: number): string {
    return Array.from({ length: 6 }, (_, i) => {
      const angle = (Math.PI / 3) * i;
      return `${cx + 0.95 * Math.cos(angle)},${cy + 0.95 * Math.sin(angle)}`;
    }).join(" ");
  }

  const view = $derived.by(() => {
    const pts = slots.map(screen);
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    return { x: Math.min(...xs) - 1, y: Math.min(...ys) - 1, w: Math.max(...xs) - Math.min(...xs) + 2, h: Math.max(...ys) - Math.min(...ys) + 2 };
  });

  const blue = $derived({ master: master ? mirror(master) : null, students: students.map(mirror), temples: temples.map(mirror) });

  const pieceTools: {
    id: Tool;
    key: "mapMaker.toolMaster" | "mapMaker.toolStudent" | "mapMaker.toolTemple" | "mapMaker.toolCenter" | "mapMaker.toolHill";
    icon: string;
  }[] = [
    { id: "master", key: "mapMaker.toolMaster", icon: "master" },
    { id: "student", key: "mapMaker.toolStudent", icon: "student" },
    { id: "temple", key: "mapMaker.toolTemple", icon: "temple" },
    { id: "center", key: "mapMaker.toolCenter", icon: "spirit" },
    { id: "hill", key: "mapMaker.toolHill", icon: "hill" },
  ];
</script>

<section class="maker">
  <div class="controls">
    <h2>{editingId ? t("mapMaker.editMap") : t("mapMaker.newMap")}</h2>
    <label>{t("mapMaker.name")} <input type="text" maxlength="60" bind:value={name} placeholder={t("mapMaker.namePlaceholder")} /></label>
    <div class="row">
      <label><input type="radio" checked={topology === "square"} onchange={() => ((topology = "square"), fresh())} /> {t("mapMaker.squares")}</label>
      <label><input type="radio" checked={topology === "hex"} onchange={() => ((topology = "hex"), fresh())} /> {t("mapMaker.hexes")}</label>
    </div>
    <div class="row">
      {#if topology === "square"}
        <label>{t("mapMaker.width")} <input type="number" min="3" max="9" bind:value={width} onchange={resize} /></label>
        <label>{t("mapMaker.height")} <input type="number" min="3" max="9" bind:value={height} onchange={resize} /></label>
      {:else}
        <label>{t("mapMaker.size")} <input type="number" min="2" max="5" bind:value={radius} onchange={resize} /></label>
      {/if}
    </div>
    <div class="tools" role="radiogroup" aria-label={t("mapMaker.tool")}>
      <span class="group-label">{t("mapMaker.pieces")}</span>
      <div class="chips">
        {#each pieceTools as item (item.id)}
          <button type="button" class="chip" role="radio" aria-checked={tool === item.id} onclick={() => (tool = item.id)}>
            <svg viewBox="-1 -1 2 2" class="icon" aria-hidden="true">
              {#if item.icon === "master"}<circle r="0.75" class="red master" />
              {:else if item.icon === "student"}<circle r="0.55" class="red" />
              {:else if item.icon === "temple"}<rect x="-0.8" y="-0.8" width="1.6" height="1.6" rx="0.2" class="temple-mark red-temple" />
              {:else if item.icon === "hill"}<path d="M-0.9 0.7 L-0.3 -0.2 L0 0.2 L0.4 -0.6 L0.9 0.7 Z" class="hill-mark" />
              {:else}<circle r="0.45" class="spirit" />{/if}
            </svg>
            {t(item.key)}
          </button>
        {/each}
      </div>
      {#if tool === "temple"}<p class="hint">{t("mapMaker.toolTempleHint")}</p>{/if}
      {#if tool === "hill"}<p class="hint">{t("mapMaker.toolHillHint")}</p>{/if}
      <span class="group-label">{t("mapMaker.ground")}</span>
      <div class="chips">
        <button type="button" class="chip" role="radio" aria-checked={tool === "cells"} onclick={() => (tool = "cells")}>
          <span class="swatch hole"></span>{t("mapMaker.toolCells")}
        </button>
        <button type="button" class="chip" role="radio" aria-checked={tool === "plain"} onclick={() => (tool = "plain")}>
          <span class="swatch" data-terrain="plain"></span>{t("terrain.plain")}
        </button>
        {#each TERRAINS as terrain (terrain)}
          <button type="button" class="chip" role="radio" aria-checked={tool === terrain} onclick={() => (tool = terrain)}>
            <span class="swatch" data-terrain={terrain}></span>{tDynamic(`terrain.${terrain}`, {}, terrain)}
          </button>
        {/each}
      </div>
    </div>
    <Toggle label={t("mapMaker.mirror")} bind:checked={symmetric} />
    <p class="hint">{t("mapMaker.hint")}</p>
    {#if problem}<p class="problem">{problem}</p>{/if}
    <div class="row">
      <button type="button" class="primary" onclick={save}>{editingId ? t("mapMaker.saveChanges") : t("mapMaker.save")}</button>
      <button type="button" class="quiet" onclick={() => ((editingId = null), (name = ""), fresh())}>{t("mapMaker.startOver")}</button>
    </div>
  </div>

  <svg class="canvas" viewBox="{view.x} {view.y} {view.w} {view.h}" role="grid" aria-label={t("mapMaker.canvas")}>
    {#each slots as slot (slot.id)}
      {@const p = screen(slot)}
      {@const cell = cells[slot.id]}
      <g
        class="slot"
        class:present={!!cell}
        data-terrain={cell?.terrain ?? "plain"}
        role="gridcell"
        tabindex="0"
        aria-label={t("board.cell", { cell: slot.id })}
        onclick={() => apply(slot.id)}
        onkeydown={(e) => e.key === "Enter" && apply(slot.id)}
      >
        {#if topology === "square"}
          <rect x={p.x - 0.46} y={p.y - 0.46} width="0.92" height="0.92" rx="0.08" />
        {:else}
          <polygon points={hexPoints(p.x, p.y)} />
        {/if}
        {#if cell}
          {#if hills.includes(slot.id)}<path d="M{p.x - 0.4} {p.y + 0.35} L{p.x - 0.12} {p.y - 0.02} L{p.x} {p.y + 0.12} L{p.x + 0.18} {p.y - 0.15} L{p.x + 0.4} {p.y + 0.35} Z" class="hill-mark" />{/if}
          {#if temples.includes(slot.id)}<rect x={p.x - 0.36} y={p.y - 0.36} width="0.72" height="0.72" rx="0.1" class="temple-mark red-temple" />{/if}
          {#if blue.temples.includes(slot.id)}<rect x={p.x - 0.36} y={p.y - 0.36} width="0.72" height="0.72" rx="0.1" class="temple-mark blue-temple" />{/if}
          {#if master === slot.id}<circle cx={p.x} cy={p.y} r="0.34" class="red master" />{/if}
          {#if students.includes(slot.id)}<circle cx={p.x} cy={p.y} r="0.25" class="red" />{/if}
          {#if blue.master === slot.id}<circle cx={p.x} cy={p.y} r="0.34" class="blue master" />{/if}
          {#if blue.students.includes(slot.id)}<circle cx={p.x} cy={p.y} r="0.25" class="blue" />{/if}
          {#if center === slot.id}<circle cx={p.x} cy={p.y} r="0.16" class="spirit" />{/if}
        {/if}
      </g>
    {/each}
  </svg>

  <div class="saved">
    <h2>{t("mapMaker.yours")}</h2>
    <ListTable label={t("mapMaker.yours")} headings={[t("mapMaker.name"), t("mapMaker.cells")]} rows={maps} key={(map) => map.id} empty={t("mapMaker.none")}>
      {#snippet cells(map)}
        <td><strong>{map.name}</strong></td>
        <td>{t("boardSize", boardSize(map))}</td>
      {/snippet}
      {#snippet actions(map)}
        <IconButton icon="edit" label={t("mapMaker.editNamed", { name: map.name })} onclick={() => edit(map)} />
        <IconButton icon="delete" danger label={t("mapMaker.deleteNamed", { name: map.name })} onclick={() => remove(map)} />
      {/snippet}
    </ListTable>
  </div>
</section>

<style>
  /* Three columns on a laptop (tools, board, saved maps), so nothing scrolls; they stack on narrow screens. */
  .maker {
    height: 100%;
    display: grid;
    grid-template-columns: minmax(0, var(--measure-column)) minmax(0, 1fr) minmax(0, var(--measure-narrow));
    gap: var(--space-5);
    align-items: start;
  }
  @media (max-width: 60rem) {
    .maker {
      height: auto;
      grid-template-columns: 1fr;
    }
  }
  .controls {
    display: grid;
    gap: var(--space-2);
    max-height: 100%;
    overflow: auto;
  }
  .saved {
    max-height: 100%;
    overflow: auto;
  }
  /* Same title size as every panel (ui/Panel.svelte). */
  h2 {
    margin: 0;
    font-size: var(--text-title-small);
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem 1rem;
  }
  .tools {
    display: grid;
    gap: 0.35rem;
  }
  .group-label {
    font-size: 0.75rem;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.06em;
    margin-top: 0.2rem;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.25rem 0.6rem;
    font-size: 0.9rem;
    border-radius: 999px;
  }
  .chip[aria-checked="true"] {
    background: var(--ink);
    border-color: var(--ink);
    color: var(--paper-light);
  }
  .icon {
    width: 0.95rem;
    height: 0.95rem;
  }
  .swatch.hole {
    background: transparent;
    border-style: dashed;
  }
  .swatch[data-terrain="plain"] {
    background: var(--paper-light);
  }
  .temple-mark {
    fill: none;
    stroke-width: 0.08;
    stroke-dasharray: 0.16 0.08;
  }
  .hill-mark {
    fill: var(--terrain-grass);
    stroke: var(--muted);
    stroke-width: 0.04;
  }
  .red-temple {
    stroke: var(--red);
  }
  .blue-temple {
    stroke: var(--blue);
  }
  .chip[aria-checked="true"] .temple-mark {
    stroke: var(--paper-light);
  }
  /* SVG cells take focus for the keyboard; the browser's own ring would be scaled by the viewBox. */
  .slot {
    outline: none;
  }
  .slot:focus-visible rect,
  .slot:focus-visible polygon {
    stroke: var(--accent);
    stroke-width: 0.1;
  }
  .swatch {
    display: inline-block;
    width: 0.8rem;
    height: 0.8rem;
    border-radius: 0.2rem;
    vertical-align: -0.1rem;
    border: 1px solid var(--line);
  }
  .hint {
    color: var(--muted);
    font-size: 0.85rem;
    margin: 0;
  }
  .problem {
    color: var(--red);
    margin: 0;
  }
  /* The board takes the middle column's full height, as large as fits. */
  .canvas {
    width: 100%;
    height: 100%;
    max-height: 100%;
    cursor: pointer;
  }
  @media (max-width: 60rem) {
    .canvas {
      width: min(92vw, var(--measure-column));
      height: auto;
    }
  }
  .slot rect,
  .slot polygon {
    fill: transparent;
    stroke: var(--line);
    stroke-width: 0.03;
    stroke-dasharray: 0.08 0.06;
  }
  .slot.present rect,
  .slot.present polygon {
    fill: var(--paper-light);
    stroke-dasharray: none;
    stroke-width: 0.05;
  }
  .slot.present[data-terrain="grass"] rect,
  .slot.present[data-terrain="grass"] polygon,
  .swatch[data-terrain="grass"] {
    fill: var(--terrain-grass);
    background: var(--terrain-grass);
  }
  .slot.present[data-terrain="stone"] rect,
  .slot.present[data-terrain="stone"] polygon,
  .swatch[data-terrain="stone"] {
    fill: var(--terrain-stone);
    background: var(--terrain-stone);
  }
  .slot.present[data-terrain="wood"] rect,
  .slot.present[data-terrain="wood"] polygon,
  .swatch[data-terrain="wood"] {
    fill: var(--terrain-wood);
    background: var(--terrain-wood);
  }
  .slot.present[data-terrain="water"] rect,
  .slot.present[data-terrain="water"] polygon,
  .swatch[data-terrain="water"] {
    fill: var(--terrain-water);
    background: var(--terrain-water);
  }
  .slot.present[data-terrain="sand"] rect,
  .slot.present[data-terrain="sand"] polygon,
  .swatch[data-terrain="sand"] {
    fill: var(--terrain-sand);
    background: var(--terrain-sand);
  }
  .slot.present[data-terrain="mire"] rect,
  .slot.present[data-terrain="mire"] polygon,
  .swatch[data-terrain="mire"] {
    fill: var(--terrain-mire);
    background: var(--terrain-mire);
  }
  .slot.present[data-terrain="sinkhole"] rect,
  .slot.present[data-terrain="sinkhole"] polygon,
  .swatch[data-terrain="sinkhole"] {
    fill: var(--terrain-sinkhole);
    background: var(--terrain-sinkhole);
  }
  .red {
    fill: var(--red);
  }
  .blue {
    fill: var(--blue);
  }
  .master {
    stroke: var(--ink);
    stroke-width: 0.06;
  }
  .spirit {
    fill: var(--spirit);
  }
  input[type="text"],
  input[type="number"] {
    font: inherit;
    padding: 0.25rem 0.4rem;
    border: 2px solid var(--line);
    border-radius: 0.4rem;
    background: var(--paper-light);
    width: 10rem;
  }
  input[type="number"] {
    width: 4rem;
  }
</style>
