<script lang="ts">
  import { CUSTOM_CARD_REACH, validateCustomCard } from "@game/rules";
  import type { CardDefinition, CardMove, Topology } from "@game/rules";
  import Card from "./Card.svelte";
  import { cardName, t } from "./i18n/index.svelte";

  interface Props {
    cards: CardDefinition[];
    onsave: (cards: CardDefinition[]) => void;
  }

  let { cards, onsave }: Props = $props();

  type Brush = "any" | "move-only" | "capture-only" | "shuriken" | "erase";
  type PieceLimit = "all" | "master" | "student";

  let editingId = $state<string | null>(null);
  let name = $state("");
  let description = $state("");
  let topology = $state<Topology>("square");
  let moves = $state<CardMove[]>([]);
  let shuriken = $state<[number, number] | null>(null);
  let brush = $state<Brush>("any");
  let pieceLimit = $state<PieceLimit>("all");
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

  const draft = $derived<CardDefinition>({
    id: editingId ?? "custom/preview",
    name: name.trim() || t("card.untitled"),
    ...(description.trim() ? { description: description.trim() } : {}),
    set: "custom",
    topology,
    moves,
    ...(shuriken ? { shuriken } : {}),
  });

  function at(a: number, b: number): CardMove | undefined {
    return moves.find((m) => m.offset[0] === a && m.offset[1] === b);
  }

  function paint(a: number, b: number) {
    if (a === 0 && b === 0) return;
    problem = "";
    if (brush === "shuriken") {
      shuriken = shuriken && shuriken[0] === a && shuriken[1] === b ? null : [a, b];
      return;
    }
    const rest = moves.filter((m) => !(m.offset[0] === a && m.offset[1] === b));
    if (brush === "erase") {
      moves = rest;
      return;
    }
    const move: CardMove = { offset: [a, b] };
    if (brush !== "any") move.when = brush;
    if (pieceLimit !== "all") move.piece = pieceLimit;
    moves = [...rest, move];
  }

  function cellFill(a: number, b: number): string {
    if (a === 0 && b === 0) return "var(--ink)";
    const m = at(a, b);
    if (m) return m.piece === "master" ? "var(--master-only)" : "var(--move)";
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
    // The engine's reasons are for developers; the player sees a translated one.
    if (validateCustomCard(card)) {
      problem = t("cardMaker.invalid");
      return;
    }
    onsave([...cards.filter((c) => c.id !== id), card]);
    reset();
  }

  function edit(card: CardDefinition) {
    editingId = card.id;
    name = card.name;
    description = card.description ?? "";
    topology = card.topology;
    moves = structuredClone($state.snapshot(card.moves) as CardMove[]);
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
    description = "";
    moves = [];
    shuriken = null;
    problem = "";
  }

  function switchTopology(next: Topology) {
    topology = next;
    moves = [];
    shuriken = null;
  }
</script>

<section class="maker">
  <div class="editor">
    <h2>{editingId ? t("cardMaker.editCard") : t("cardMaker.newCard")}</h2>
    <label>{t("cardMaker.name")} <input type="text" maxlength="40" bind:value={name} placeholder={t("cardMaker.namePlaceholder")} /></label>
    <label class="description">
      {t("cardMaker.description")}
      <textarea maxlength="200" rows="2" bind:value={description} placeholder={t("cardMaker.descriptionPlaceholder")}></textarea>
    </label>
    <div class="row" role="radiogroup" aria-label={t("cardMaker.boardType")}>
      <label><input type="radio" checked={topology === "square"} onchange={() => switchTopology("square")} /> {t("cardMaker.square")}</label>
      <label><input type="radio" checked={topology === "hex"} onchange={() => switchTopology("hex")} /> {t("cardMaker.hex")}</label>
    </div>
    <div class="row" role="radiogroup" aria-label={t("cardMaker.paint")}>
      <span class="label">{t("cardMaker.paint")}</span>
      <label><input type="radio" bind:group={brush} value="any" /> {t("cardMaker.brushAny")}</label>
      <label><input type="radio" bind:group={brush} value="move-only" /> {t("cardMaker.brushMoveOnly")}</label>
      <label><input type="radio" bind:group={brush} value="capture-only" /> {t("cardMaker.brushCaptureOnly")}</label>
      <label><input type="radio" bind:group={brush} value="shuriken" /> {t("cardMaker.brushShuriken")}</label>
      <label><input type="radio" bind:group={brush} value="erase" /> {t("cardMaker.brushErase")}</label>
    </div>
    <div class="row" role="radiogroup" aria-label={t("cardMaker.forPieces")}>
      <span class="label">{t("cardMaker.forPieces")}</span>
      <label><input type="radio" bind:group={pieceLimit} value="all" /> {t("cardMaker.everyPiece")}</label>
      <label><input type="radio" bind:group={pieceLimit} value="master" /> {t("cardMaker.masterOnly")}</label>
      <label><input type="radio" bind:group={pieceLimit} value="student" /> {t("cardMaker.studentsOnly")}</label>
    </div>
    <p class="hint">{t("cardMaker.hint")}</p>
    {#if topology === "square"}
      <svg class="grid" viewBox="{-R - 0.5} {-R - 0.5} {2 * R + 1} {2 * R + 1}" role="grid" aria-label={t("cardMaker.grid")}>
        {#each cells as c (`${c.a},${c.b}`)}
          {@const m = at(c.a, c.b)}
          <g role="gridcell" tabindex="0" aria-label={t("cardMaker.squareCell", { right: c.a, forward: c.b })} onclick={() => paint(c.a, c.b)} onkeydown={(e) => e.key === "Enter" && paint(c.a, c.b)}>
            <rect x={c.x - 0.46} y={c.y - 0.46} width="0.92" height="0.92" rx="0.1" fill={cellFill(c.a, c.b)} stroke="var(--line)" stroke-width="0.04" />
            {#if m?.when === "move-only"}<circle cx={c.x} cy={c.y} r="0.2" fill="var(--paper-light)" />{/if}
            {#if m?.when === "capture-only"}<path d="M{c.x - 0.2} {c.y - 0.2} L{c.x + 0.2} {c.y + 0.2} M{c.x + 0.2} {c.y - 0.2} L{c.x - 0.2} {c.y + 0.2}" stroke="var(--paper-light)" stroke-width="0.1" />{/if}
          </g>
        {/each}
      </svg>
    {:else}
      <svg class="grid" viewBox="{-1.5 * R - 1.1} {-SQRT3 * R - 1.1} {3 * R + 2.2} {2 * SQRT3 * R + 2.2}" role="grid" aria-label={t("cardMaker.grid")}>
        {#each cells as c (`${c.a},${c.b}`)}
          {@const m = at(c.a, c.b)}
          <g role="gridcell" tabindex="0" aria-label={t("cardMaker.hexCell", { q: c.a, r: c.b })} onclick={() => paint(c.a, c.b)} onkeydown={(e) => e.key === "Enter" && paint(c.a, c.b)}>
            <polygon points={hexPoints(c.x, c.y)} fill={cellFill(c.a, c.b)} stroke="var(--line)" stroke-width="0.05" />
            {#if m?.when === "move-only"}<circle cx={c.x} cy={c.y} r="0.25" fill="var(--paper-light)" />{/if}
            {#if m?.when === "capture-only"}<path d="M{c.x - 0.25} {c.y - 0.25} L{c.x + 0.25} {c.y + 0.25} M{c.x + 0.25} {c.y - 0.25} L{c.x - 0.25} {c.y + 0.25}" stroke="var(--paper-light)" stroke-width="0.12" />{/if}
          </g>
        {/each}
      </svg>
    {/if}
    {#if problem}<p class="problem">{problem}</p>{/if}
    <div class="row">
      <button type="button" class="primary" onclick={save}>{editingId ? t("cardMaker.saveChanges") : t("cardMaker.save")}</button>
      <button type="button" class="quiet" onclick={reset}>{t("cardMaker.clear")}</button>
    </div>
  </div>

  <div class="preview">
    <h2>{t("cardMaker.preview")}</h2>
    <Card card={draft} />
    <h2>{t("cardMaker.yours")}</h2>
    {#if cards.length === 0}
      <p class="hint">{t("cardMaker.none")}</p>
    {/if}
    <ul class="mine">
      {#each cards as card (card.id)}
        <li>
          <Card {card} compact onclick={() => edit(card)} note={t("cardMaker.clickToEdit")} />
          <button type="button" class="quiet" onclick={() => remove(card)}>{t("cardMaker.delete", { name: cardName(card) })}</button>
        </li>
      {/each}
    </ul>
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
  .maker {
    display: flex;
    flex-wrap: wrap;
    gap: 2rem;
  }
  .editor {
    display: grid;
    gap: 0.5rem;
    max-width: 32rem;
  }
  h2 {
    margin: 0.2rem 0;
    font-size: 1.15rem;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 0.9rem;
    align-items: center;
  }
  .label {
    color: var(--muted);
  }
  .hint {
    margin: 0;
    color: var(--muted);
    font-size: 0.85rem;
  }
  .problem {
    color: var(--red);
    margin: 0;
  }
  .grid {
    width: min(90vw, 22rem);
    cursor: pointer;
  }
  .preview {
    display: grid;
    align-content: start;
    gap: 0.5rem;
  }
  .mine {
    list-style: none;
    padding: 0;
    margin: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 0.6rem;
  }
  .mine li {
    display: grid;
    justify-items: center;
  }
  label.description {
    display: grid;
    gap: 0.2rem;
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
