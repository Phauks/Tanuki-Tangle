<script lang="ts">
  import { TERRAINS, cellId, validateBoard } from "@game/rules";
  import type { BoardCell, BoardDefinition, CellId, Terrain, Topology } from "@game/rules";
  import { t, tDynamic } from "./i18n/index.svelte";

  interface Props {
    maps: BoardDefinition[];
    onsave: (maps: BoardDefinition[]) => void;
  }

  let { maps, onsave }: Props = $props();

  type Tool = "cells" | "master" | "student" | "center" | Terrain | "plain";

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
      students = Array.from({ length: width }, (_, x) => x).filter((x) => x !== mid).map((x) => cellId(x, 0));
      center = cellId(mid, Math.floor((height - 1) / 2));
    } else {
      const bottom = (q: number) => Math.min(radius, radius - q);
      master = cellId(0, radius);
      students = [-2, -1, 1, 2].filter((q) => Math.abs(q) <= radius).map((q) => cellId(q, bottom(q)));
      center = cellId(0, 0);
    }
    problem = "";
  }

  // Start with a full board of the chosen size.
  fresh();

  function resize() {
    if (topology === "square") {
      width = Math.max(3, Math.min(9, width % 2 === 0 ? width + 1 : width));
      height = Math.max(3, Math.min(9, height));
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
          if (master === c) master = null;
          if (center === c) center = null;
        }
      });
      return;
    }
    if (!cells[id]) return;
    if (tool === "master") {
      master = id;
      students = students.filter((s) => s !== id);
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
    if (!center) return t("mapMaker.needCenter");
    const blueMaster = mirror(master);
    const blueStudents = students.map(mirror);
    if (!cells[blueMaster] || blueStudents.some((s) => !cells[s])) return t("mapMaker.blueOffBoard");
    if ([master, ...students].some((c) => c === blueMaster || blueStudents.includes(c))) return t("mapMaker.overlap");
    const id = editingId ?? `map-${Math.random().toString(36).slice(2, 10)}`;
    return {
      id,
      name: name.trim() || t("mapMaker.untitled"),
      topology,
      cells: Object.values(cells).map((c) => ({ ...c })),
      start: { red: { master, students: [...students] }, blue: { master: blueMaster, students: blueStudents } },
      temples: { red: master, blue: blueMaster },
      center,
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
    master = map.start.red.master;
    students = [...map.start.red.students];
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

  const blue = $derived({ master: master ? mirror(master) : null, students: students.map(mirror) });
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
        <label>{t("mapMaker.width")} <input type="number" min="3" max="9" step="2" bind:value={width} onchange={resize} /></label>
        <label>{t("mapMaker.height")} <input type="number" min="3" max="9" bind:value={height} onchange={resize} /></label>
      {:else}
        <label>{t("mapMaker.size")} <input type="number" min="2" max="5" bind:value={radius} onchange={resize} /></label>
      {/if}
    </div>
    <fieldset>
      <legend>{t("mapMaker.tool")}</legend>
      <label><input type="radio" bind:group={tool} value="cells" /> {t("mapMaker.toolCells")}</label>
      <label><input type="radio" bind:group={tool} value="master" /> {t("mapMaker.toolMaster")}</label>
      <label><input type="radio" bind:group={tool} value="student" /> {t("mapMaker.toolStudent")}</label>
      <label><input type="radio" bind:group={tool} value="center" /> {t("mapMaker.toolCenter")}</label>
      <span class="terrains">
        <label><input type="radio" bind:group={tool} value="plain" /> {t("terrain.plain")}</label>
        {#each TERRAINS as terrain (terrain)}
          <label><input type="radio" bind:group={tool} value={terrain} /> <span class="swatch" data-terrain={terrain}></span>{tDynamic(`terrain.${terrain}`, {}, terrain)}</label>
        {/each}
      </span>
    </fieldset>
    <label><input type="checkbox" bind:checked={symmetric} /> {t("mapMaker.mirror")}</label>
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
    {#if maps.length === 0}<p class="hint">{t("mapMaker.none")}</p>{/if}
    <ul>
      {#each maps as map (map.id)}
        <li>
          <button type="button" onclick={() => edit(map)}>{map.name}</button>
          <span class="hint">{t("mapMaker.cellCount", { count: map.cells.length })}</span>
          <button type="button" class="quiet" onclick={() => remove(map)}>{t("mapMaker.delete")}</button>
        </li>
      {/each}
    </ul>
  </div>
</section>

<style>
  .maker {
    display: flex;
    flex-wrap: wrap;
    gap: 1.5rem;
    align-items: flex-start;
  }
  .controls {
    display: grid;
    gap: 0.5rem;
    max-width: 24rem;
  }
  h2 {
    margin: 0.2rem 0;
    font-size: 1.15rem;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem 1rem;
  }
  fieldset {
    display: grid;
    gap: 0.25rem;
    border: 2px solid var(--line);
    border-radius: 0.5rem;
  }
  .terrains {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem 0.8rem;
    margin-top: 0.3rem;
  }
  .swatch {
    display: inline-block;
    width: 0.8rem;
    height: 0.8rem;
    border-radius: 0.2rem;
    margin-right: 0.25rem;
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
  .canvas {
    width: min(92vw, 30rem);
    cursor: pointer;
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
  [data-terrain="grass"] rect,
  [data-terrain="grass"] polygon,
  .swatch[data-terrain="grass"] {
    fill: var(--terrain-grass);
    background: var(--terrain-grass);
  }
  [data-terrain="stone"] rect,
  [data-terrain="stone"] polygon,
  .swatch[data-terrain="stone"] {
    fill: var(--terrain-stone);
    background: var(--terrain-stone);
  }
  [data-terrain="wood"] rect,
  [data-terrain="wood"] polygon,
  .swatch[data-terrain="wood"] {
    fill: var(--terrain-wood);
    background: var(--terrain-wood);
  }
  [data-terrain="water"] rect,
  [data-terrain="water"] polygon,
  .swatch[data-terrain="water"] {
    fill: var(--terrain-water);
    background: var(--terrain-water);
  }
  [data-terrain="sand"] rect,
  [data-terrain="sand"] polygon,
  .swatch[data-terrain="sand"] {
    fill: var(--terrain-sand);
    background: var(--terrain-sand);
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
  .saved ul {
    list-style: none;
    padding: 0;
    display: grid;
    gap: 0.3rem;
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
