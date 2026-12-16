<script lang="ts">
  import IconButton from "./ui/IconButton.svelte";
  import ListTable from "./ui/ListTable.svelte";
  import { CUSTOM_CARD_GLYPH_LENGTH, CUSTOM_CARD_REACH, validateCustomCard } from "@game/rules";
  import type { CardDefinition, CardMove, Topology } from "@game/rules";
  import Card from "./Card.svelte";
  import { cardName, t } from "./i18n/index.svelte";

  interface Props {
    cards: CardDefinition[];
    onsave: (cards: CardDefinition[]) => void;
  }

  let { cards, onsave }: Props = $props();

  type Brush = "any" | "move-only" | "capture-only" | "shuriken" | "erase";
  /** Which move set a grid edits: the one every piece uses, or the Master's or the Students' own. */
  type MoveSet = "all" | "master" | "student";

  let editingId = $state<string | null>(null);
  let name = $state("");
  let flavorText = $state("");
  let glyph = $state("");
  let topology = $state<Topology>("square");
  /** On: the card has two move sets, one for the Master and one for the Students. */
  let split = $state(false);
  let sets = $state<Record<MoveSet, CardMove[]>>({ all: [], master: [], student: [] });
  let shuriken = $state<[number, number] | null>(null);
  let brush = $state<Brush>("any");
  let problem = $state("");

  const R = CUSTOM_CARD_REACH;
  const SQRT3 = Math.sqrt(3);

  const cells = $derived.by(() => {
    const out: { a: number; b: number; x: number; y: number }[] = [];
    for (let a = -R; a <= R; a++)
      for (let b = -R; b <= R; b++) {
        if (topology === "hex") {
          if (Math.abs(a + b) > R) continue;
          out.push({ a, b, x: 1.5 * a, y: SQRT3 * (b + a / 2) });
        } else out.push({ a, b, x: a, y: -b });
      }
    return out;
  });

  const editedSets = $derived<MoveSet[]>(split ? ["student", "master"] : ["all"]);

  const sameSquare = (m: CardMove, n: CardMove) => m.offset[0] === n.offset[0] && m.offset[1] === n.offset[1];

  /**
   * The card's squares. With two move sets, a square both sets share the same
   * way is one square for every piece; the rest are limited to their piece.
   */
  const moves = $derived.by<CardMove[]>(() => {
    if (!split) return sets.all;
    const shared = (m: CardMove, other: CardMove[]) => other.some((n) => sameSquare(m, n) && n.when === m.when);
    return [
      ...sets.master.map((m): CardMove => (shared(m, sets.student) ? { ...m } : { ...m, piece: "master" })),
      ...sets.student.filter((m) => !shared(m, sets.master)).map((m): CardMove => ({ ...m, piece: "student" })),
    ];
  });

  const draft = $derived<CardDefinition>({
    id: editingId ?? "custom/preview",
    name: name.trim() || t("card.untitled"),
    ...(flavorText.trim() ? { flavorText: flavorText.trim() } : {}),
    ...(glyph.trim() ? { glyph: glyph.trim() } : {}),
    set: "custom",
    topology,
    moves,
    ...(shuriken ? { shuriken } : {}),
  });

  function at(set: MoveSet, a: number, b: number): CardMove | undefined {
    return sets[set].find((m) => m.offset[0] === a && m.offset[1] === b);
  }

  function paint(set: MoveSet, a: number, b: number) {
    if (a === 0 && b === 0) return;
    problem = "";
    if (brush === "shuriken") {
      shuriken = shuriken && shuriken[0] === a && shuriken[1] === b ? null : [a, b];
      return;
    }
    const rest = sets[set].filter((m) => !(m.offset[0] === a && m.offset[1] === b));
    if (brush === "erase") {
      sets[set] = rest;
      return;
    }
    const move: CardMove = { offset: [a, b] };
    if (brush !== "any") move.when = brush;
    sets[set] = [...rest, move];
  }

  function cellFill(set: MoveSet, a: number, b: number): string {
    if (a === 0 && b === 0) return "var(--ink)";
    if (at(set, a, b)) return "var(--move)";
    if (shuriken && shuriken[0] === a && shuriken[1] === b) return "var(--shuriken)";
    return "var(--paper-light)";
  }

  function hexPoints(cx: number, cy: number): string {
    return Array.from({ length: 6 }, (_, i) => {
      const angle = (Math.PI / 3) * i;
      return `${cx + 0.95 * Math.cos(angle)},${cy + 0.95 * Math.sin(angle)}`;
    }).join(" ");
  }

  function slug(text: string): string {
    return (
      text
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 28) || "card"
    );
  }

  function save() {
    const id = editingId ?? `custom/${slug(name)}-${Math.random().toString(36).slice(2, 8)}`;
    const card: CardDefinition = { ...$state.snapshot(draft), id, name: name.trim() } as CardDefinition;
    if (!card.name) {
      problem = t("cardMaker.needName");
      return;
    }
    if (card.moves.length === 0) {
      problem = t("cardMaker.needMove");
      return;
    }
    if (Array.from(glyph.trim()).length > CUSTOM_CARD_GLYPH_LENGTH) {
      problem = t("cardMaker.glyphTooLong", { count: CUSTOM_CARD_GLYPH_LENGTH });
      return;
    }
    // The engine's reasons are for developers; the player sees a translated one.
    if (validateCustomCard(card)) {
      problem = t("cardMaker.invalid");
      return;
    }
    onsave([...cards.filter((c) => c.id !== id), card]);
    reset();
  }

  /** A move set without its piece limit, one square per offset. */
  function plain(list: CardMove[]): CardMove[] {
    const out: CardMove[] = [];
    for (const { piece: _piece, ...m } of list) if (!out.some((n) => sameSquare(m, n))) out.push(m);
    return out;
  }

  function edit(card: CardDefinition) {
    const list = structuredClone($state.snapshot(card.moves) as CardMove[]);
    editingId = card.id;
    name = card.name;
    flavorText = card.flavorText ?? "";
    glyph = card.glyph ?? "";
    topology = card.topology;
    split = list.some((m) => m.piece !== undefined);
    sets = split
      ? {
          all: [],
          // A square limited to one piece wins over an unlimited one at the same offset.
          master: plain([...list.filter((m) => m.piece === "master"), ...list.filter((m) => m.piece === undefined)]),
          student: plain([...list.filter((m) => m.piece === "student"), ...list.filter((m) => m.piece === undefined)]),
        }
      : { all: plain(list), master: [], student: [] };
    shuriken = card.shuriken ?? null;
    problem = "";
  }

  function remove(card: CardDefinition) {
    onsave(cards.filter((c) => c.id !== card.id));
    if (editingId === card.id) reset();
  }

  function reset() {
    editingId = null;
    name = "";
    flavorText = "";
    glyph = "";
    split = false;
    sets = { all: [], master: [], student: [] };
    shuriken = null;
    problem = "";
  }

  /** Splitting copies the shared squares into both sets; joining keeps every square either set had. */
  function setSplit(next: boolean) {
    if (next === split) return;
    sets = next
      ? { all: [], master: structuredClone($state.snapshot(sets.all)), student: structuredClone($state.snapshot(sets.all)) }
      : { all: plain([...sets.master, ...sets.student]), master: [], student: [] };
    split = next;
  }

  function switchTopology(next: Topology) {
    topology = next;
    sets = { all: [], master: [], student: [] };
    shuriken = null;
  }

  function setLabel(set: MoveSet): string {
    return set === "master" ? t("card.master") : set === "student" ? t("card.students") : t("cardMaker.grid");
  }
</script>

{#snippet editGrid(set: MoveSet)}
  <figure class="grid-box">
    {#if topology === "square"}
      <svg class="grid" viewBox="{-R - 0.5} {-R - 0.5} {2 * R + 1} {2 * R + 1}" role="grid" aria-label={setLabel(set)}>
        {#each cells as c (`${c.a},${c.b}`)}
          {@const m = at(set, c.a, c.b)}
          <g role="gridcell" tabindex="0" aria-label={t("cardMaker.squareCell", { right: c.a, forward: c.b })} onclick={() => paint(set, c.a, c.b)} onkeydown={(e) => e.key === "Enter" && paint(set, c.a, c.b)}>
            <rect x={c.x - 0.46} y={c.y - 0.46} width="0.92" height="0.92" rx="0.1" fill={cellFill(set, c.a, c.b)} stroke="var(--line)" stroke-width="0.04" />
            {#if m?.when === "move-only"}<circle cx={c.x} cy={c.y} r="0.2" fill="var(--paper-light)" />{/if}
            {#if m?.when === "capture-only"}<path d="M{c.x - 0.2} {c.y - 0.2} L{c.x + 0.2} {c.y + 0.2} M{c.x + 0.2} {c.y - 0.2} L{c.x - 0.2} {c.y + 0.2}" stroke="var(--paper-light)" stroke-width="0.1" />{/if}
          </g>
        {/each}
      </svg>
    {:else}
      <svg class="grid" viewBox="{-1.5 * R - 1.1} {-SQRT3 * R - 1.1} {3 * R + 2.2} {2 * SQRT3 * R + 2.2}" role="grid" aria-label={setLabel(set)}>
        {#each cells as c (`${c.a},${c.b}`)}
          {@const m = at(set, c.a, c.b)}
          <g role="gridcell" tabindex="0" aria-label={t("cardMaker.hexCell", { q: c.a, r: c.b })} onclick={() => paint(set, c.a, c.b)} onkeydown={(e) => e.key === "Enter" && paint(set, c.a, c.b)}>
            <polygon points={hexPoints(c.x, c.y)} fill={cellFill(set, c.a, c.b)} stroke="var(--line)" stroke-width="0.05" />
            {#if m?.when === "move-only"}<circle cx={c.x} cy={c.y} r="0.25" fill="var(--paper-light)" />{/if}
            {#if m?.when === "capture-only"}<path d="M{c.x - 0.25} {c.y - 0.25} L{c.x + 0.25} {c.y + 0.25} M{c.x + 0.25} {c.y - 0.25} L{c.x - 0.25} {c.y + 0.25}" stroke="var(--paper-light)" stroke-width="0.12" />{/if}
          </g>
        {/each}
      </svg>
    {/if}
    {#if set !== "all"}<figcaption>{setLabel(set)}</figcaption>{/if}
  </figure>
{/snippet}

<section class="maker">
  <div class="editor">
    <h2>{editingId ? t("cardMaker.editCard") : t("cardMaker.newCard")}</h2>
    <div class="row names">
      <label class="stacked name">{t("cardMaker.name")} <input type="text" maxlength="40" bind:value={name} placeholder={t("cardMaker.namePlaceholder")} /></label>
      <label class="stacked glyph">
        {t("cardMaker.glyph")}
        <input type="text" lang="ja" maxlength={2 * CUSTOM_CARD_GLYPH_LENGTH} bind:value={glyph} placeholder={t("cardMaker.glyphPlaceholder")} />
      </label>
    </div>
    <p class="hint">{t("cardMaker.glyphHint", { count: CUSTOM_CARD_GLYPH_LENGTH })}</p>
    <label class="stacked">
      {t("cardMaker.flavorText")}
      <textarea maxlength="200" rows="2" bind:value={flavorText} placeholder={t("cardMaker.flavorTextPlaceholder")}></textarea>
    </label>
    <p class="hint">{t("cardMaker.flavorTextHint")}</p>
    <div class="row" role="radiogroup" aria-label={t("cardMaker.boardType")}>
      <label><input type="radio" checked={topology === "square"} onchange={() => switchTopology("square")} /> {t("cardMaker.square")}</label>
      <label><input type="radio" checked={topology === "hex"} onchange={() => switchTopology("hex")} /> {t("cardMaker.hex")}</label>
    </div>
    <div class="row" role="radiogroup" aria-label={t("cardMaker.moveSets")}>
      <span class="label">{t("cardMaker.moveSets")}</span>
      <label><input type="radio" checked={!split} onchange={() => setSplit(false)} /> {t("cardMaker.oneSet")}</label>
      <label><input type="radio" checked={split} onchange={() => setSplit(true)} /> {t("cardMaker.twoSets")}</label>
    </div>
    <div class="row" role="radiogroup" aria-label={t("cardMaker.paint")}>
      <span class="label">{t("cardMaker.paint")}</span>
      <label><input type="radio" bind:group={brush} value="any" /> {t("cardMaker.brushAny")}</label>
      <label><input type="radio" bind:group={brush} value="move-only" /> {t("cardMaker.brushMoveOnly")}</label>
      <label><input type="radio" bind:group={brush} value="capture-only" /> {t("cardMaker.brushCaptureOnly")}</label>
      <label><input type="radio" bind:group={brush} value="shuriken" /> {t("cardMaker.brushShuriken")}</label>
      <label><input type="radio" bind:group={brush} value="erase" /> {t("cardMaker.brushErase")}</label>
    </div>
    {#if problem}<p class="problem">{problem}</p>{/if}
    <div class="row">
      <button type="button" class="primary" onclick={save}>{editingId ? t("cardMaker.saveChanges") : t("cardMaker.save")}</button>
      <button type="button" class="quiet" onclick={reset}>{t("cardMaker.clear")}</button>
    </div>
  </div>

  <div class="paint">
    <p class="hint">{split ? t("cardMaker.twoSetsHint") : t("cardMaker.hint")}</p>
    <div class="grids" class:split>
      {#each editedSets as set (set)}
        {@render editGrid(set)}
      {/each}
    </div>
  </div>

  <div class="preview">
    <h2>{t("cardMaker.preview")}</h2>
    <Card card={draft} />
    <h2>{t("cardMaker.yours")}</h2>
    <ListTable label={t("cardMaker.yours")} headings={[t("cardMaker.name"), t("cardMaker.board")]} rows={cards} key={(card) => card.id} empty={t("cardMaker.none")}>
      {#snippet cells(card)}
        <td><strong>{cardName(card)}</strong></td>
        <td>{card.topology === "hex" ? t("cardMaker.hex") : t("cardMaker.square")}</td>
      {/snippet}
      {#snippet actions(card)}
        <IconButton icon="edit" label={t("cardMaker.edit", { name: cardName(card) })} onclick={() => edit(card)} />
        <IconButton icon="delete" danger label={t("cardMaker.delete", { name: cardName(card) })} onclick={() => remove(card)} />
      {/snippet}
    </ListTable>
  </div>
</section>

<style>
  /* SVG cells take focus for the keyboard; the browser's own ring would be scaled by the viewBox. */
  .grid g {
    outline: none;
  }
  .grid g:focus-visible rect,
  .grid g:focus-visible polygon {
    stroke: var(--accent);
    stroke-width: 0.1;
  }
  /* Three columns on a laptop (form, grids, preview), so nothing scrolls; they stack on narrow screens. */
  .maker {
    height: 100%;
    display: grid;
    grid-template-columns: minmax(0, var(--measure-column)) minmax(0, 1fr) minmax(0, var(--measure-narrow));
    gap: var(--space-5);
  }
  @media (max-width: 60rem) {
    .maker {
      height: auto;
      grid-template-columns: 1fr;
    }
  }
  .editor {
    display: grid;
    align-content: start;
    gap: var(--space-2);
    min-height: 0;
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
    gap: var(--space-2) var(--space-3);
    align-items: center;
  }
  .label {
    color: var(--muted);
  }
  .hint {
    margin: 0;
    color: var(--muted);
    font-size: var(--text-label);
  }
  /* The grids take the middle column's full height, as large as fits. */
  .paint {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    min-height: 0;
  }
  .problem {
    color: var(--red);
    margin: 0;
  }
  .grids {
    flex: 1 1 0;
    min-height: 0;
    display: flex;
    gap: var(--space-3);
  }
  .grid-box {
    flex: 1 1 0;
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-1);
    margin: 0;
  }
  .grid-box figcaption {
    color: var(--muted);
    font-size: var(--text-small);
  }
  .grid {
    flex: 1 1 0;
    min-height: 0;
    width: 100%;
    cursor: pointer;
  }
  @media (max-width: 60rem) {
    .grids {
      flex: none;
    }
    .grid {
      flex: none;
      width: min(90vw, var(--measure-column));
    }
    .grids.split .grid {
      width: min(43vw, var(--measure-narrow));
    }
  }
  .preview {
    display: grid;
    align-content: start;
    gap: var(--space-2);
    min-height: 0;
    overflow: auto;
  }
  label.stacked {
    display: grid;
    gap: 0.2rem;
  }
  .names {
    align-items: end;
  }
  label.name {
    flex: 1 1 12rem;
  }
  label.glyph input {
    width: 5em;
    font-family: var(--font-glyph);
  }
  textarea {
    font: inherit;
    font-size: 0.9rem;
    padding: 0.3rem 0.4rem;
    border: 2px solid var(--line);
    border-radius: 0.4rem;
    background: var(--paper-light);
    resize: vertical;
  }
  input[type="text"] {
    font: inherit;
    padding: 0.3rem 0.5rem;
    border: 2px solid var(--line);
    border-radius: 0.4rem;
    background: var(--paper-light);
  }
</style>
