<script lang="ts">
  /**
   * The Rules guide: every rule in short chapters, each with a live example
   * that the real rules engine plays. "Watch" steps through the chapter's
   * example with a caption per step; "Try it" hands the same position to the
   * player, who plays both sides (and, in some chapters, has to win in one move).
   */
  import { hillsOf, legalActions, applyAction, viewFor } from "@game/rules";
  import type { Action, CardDefinition, CardId, CellId, GameState, Seat } from "@game/rules";
  import Card from "../Card.svelte";
  import Dropdown from "../ui/Dropdown.svelte";
  import Panel from "../ui/Panel.svelte";
  import SceneBoard from "../scene/SceneBoard.svelte";
  import { cardName, t, tDynamic, type MessageKey } from "../i18n/index.svelte";
  import { terrainMarks } from "../terrain-marks";
  import { cuesForEvents, sound } from "../sound";
  import { seatName } from "../words";
  import { LESSONS, playExample, type Lesson } from "./lessons";

  type MoveAction = Extract<Action, { type: "move" }>;

  /** Cards drawn with two grids (Students and Master, or a piece then the Wind Spirit) need the rail's full width. */
  /** Worn-out cards: plays left on a card, for the marks drawn on it. */
  function wearOf(id: CardId): { left: number; limit: number } | undefined {
    const wear = view?.modules.wear;
    if (!wear) return undefined;
    return { left: Math.max(0, wear.limit - (wear.uses[id] ?? 0)), limit: wear.limit };
  }

  function isWide(card: CardDefinition): boolean {
    return !!card.spiritMoves?.length || card.moves.some((m) => m.piece !== undefined);
  }

  let index = $state(0);
  const lesson = $derived(LESSONS[index] as Lesson);
  const played = $derived(playExample(lesson));
  const total = $derived(Math.max(0, played.states.length - 1));

  let mode = $state<"watch" | "try">("watch");
  let step = $state(0);
  let playing = $state(false);
  /** True when the last change went one step forward, so the scene acts it out. */
  let forward = $state(false);

  // "Try it": the position the player is playing, and what they have picked so far.
  let tryState = $state.raw<GameState | null>(null);
  let selectedCell = $state<CellId | null>(null);
  let selectedCard = $state<CardId | null>(null);
  let takeCard = $state<CardId | null>(null);
  let spiritChoices = $state.raw<MoveAction[] | null>(null);
  let notice = $state("");
  let tried = $state(false);

  function clearSelection() {
    selectedCell = null;
    selectedCard = null;
    takeCard = null;
    spiritChoices = null;
  }

  function openLesson(next: number) {
    index = Math.max(0, Math.min(LESSONS.length - 1, next));
    mode = "watch";
    playing = false;
    forward = false;
    step = 0;
    resetTry();
  }

  function resetTry() {
    tryState = null;
    clearSelection();
    notice = "";
    tried = false;
    forward = false;
  }

  function setMode(next: "watch" | "try") {
    mode = next;
    playing = false;
    forward = false;
    if (next === "try") resetTry();
  }

  /** The position on the board. */
  const shown = $derived(mode === "try" ? (tryState ?? played.states[0] ?? null) : (played.states[step] ?? null));
  // Everything shows, as in a replay: both hands and both Ninjas.
  const view = $derived(shown ? viewFor(shown, "spectator") : null);
  const ninjas = $derived(Object.values(shown?.modules.onikage?.ninja ?? {}).filter((id): id is string => !!id));

  /** The names the words use: both players, then the chapter's cards. */
  const words = $derived.by(() => {
    const out: Record<string, string> = { red: seatName("red"), blue: seatName("blue") };
    const cards = played.states[0]?.cards ?? {};
    for (const [name, id] of Object.entries(lesson.cards ?? {})) out[name] = cardName(cards[id] ?? { id, name: id });
    return out;
  });
  const say = (key: MessageKey) => t(key, words);

  const caption = $derived(step === 0 ? say(lesson.intro) : say(lesson.steps[step - 1]?.caption ?? lesson.intro));
  const spotlight = $derived.by(() => {
    if (mode === "try") return null;
    const cells = step === 0 ? lesson.spotlight : lesson.steps[step - 1]?.spotlight;
    return cells?.length ? new Set(cells) : null;
  });

  const lastMove = $derived.by(() => {
    const moved = shown?.lastEvents.find((e) => e.type === "piece-moved" || e.type === "spirit-swapped");
    if (moved?.type === "piece-moved") return { from: moved.from, to: moved.to };
    if (moved?.type === "spirit-swapped") return { from: moved.studentTo, to: moved.spiritTo };
    return null;
  });

  // Watching.
  function goTo(next: number) {
    const target = Math.max(0, Math.min(total, next));
    forward = target === step + 1;
    step = target;
    const s = played.states[step];
    if (forward && s) sound.playAll(cuesForEvents(s.lastEvents, s, null));
  }

  $effect(() => {
    if (!playing || mode !== "watch") return;
    if (step >= total) {
      playing = false;
      return;
    }
    const timer = setTimeout(() => goTo(step + 1), step === 0 ? 700 : 2600);
    return () => clearTimeout(timer);
  });

  function togglePlay() {
    if (step >= total) goTo(0);
    playing = !playing;
  }

  // Trying.
  /** Who acts now: the player to move, or the first seat a setup step waits on. */
  const actor = $derived.by((): Seat | null => {
    const s = shown?.status;
    if (!s || s.kind === "finished") return null;
    return s.kind === "playing" ? s.toMove : (s.waitingFor[0] ?? null);
  });
  const legal = $derived(mode === "try" && shown && actor ? legalActions(shown, actor) : []);
  const moves = $derived(legal.filter((a): a is MoveAction => a.type === "move" && (!selectedCard || a.card === selectedCard)));
  const passes = $derived(legal.filter((a): a is Extract<Action, { type: "pass" }> => a.type === "pass"));
  const ninjaPicks = $derived(legal.filter((a): a is Extract<Action, { type: "choose-ninja" }> => a.type === "choose-ninja"));
  const draftPicks = $derived(legal.filter((a): a is Extract<Action, { type: "draft-pick" }> => a.type === "draft-pick"));

  const NONE = new Set<CellId>();
  const clickable = $derived.by(() => {
    if (mode !== "try" || !shown) return NONE;
    if (spiritChoices) return new Set(spiritChoices.map((m) => m.spiritTo).filter((c): c is CellId => !!c));
    if (ninjaPicks.length) {
      const ids = new Set(ninjaPicks.map((a) => a.piece));
      return new Set(shown.pieces.filter((p) => ids.has(p.id)).map((p) => p.cell));
    }
    return new Set(moves.map((m) => m.from));
  });
  const targets = $derived(selectedCell && !spiritChoices ? new Set(moves.filter((m) => m.from === selectedCell && !m.reveal).map((m) => m.to)) : NONE);
  const revealTargets = $derived(selectedCell && !spiritChoices ? new Set(moves.filter((m) => m.from === selectedCell && m.reveal).map((m) => m.to)) : NONE);
  const spiritTargets = $derived(spiritChoices ? new Set(spiritChoices.map((m) => m.spiritTo).filter((c): c is CellId => !!c)) : NONE);
  const takeChoicesNow = $derived(actor ? (shown?.modules.knowledge?.reserve[actor] ?? []) : []);

  function act(action: Action) {
    const seat = actor;
    if (!shown || !seat) return;
    const result = applyAction(shown, seat, action);
    if (!result.ok) {
      notice = t("guide.tryRefused");
      return;
    }
    const playedMove = action.type === "move" || action.type === "pass";
    forward = true;
    tryState = result.state;
    clearSelection();
    sound.playAll(cuesForEvents(result.events, result.state, null));
    notice = "";
    if (!playedMove) return;
    if (lesson.goal === "win" && !tried) {
      tried = true;
      const status = result.state.status;
      notice = status.kind === "finished" && status.winner === seat ? t("guide.wellDone") : t("guide.notYet");
    } else if (result.state.status.kind === "finished" && result.state.status.winner) {
      notice = t("guide.over", { seat: seatName(result.state.status.winner) });
    }
  }

  function withTake(action: MoveAction): MoveAction {
    return takeCard ? { ...action, take: takeCard } : action;
  }

  function oncell(cell: CellId) {
    if (mode !== "try" || !shown || !actor) return;
    if (lesson.goal === "win" && tried) return;
    if (spiritChoices) {
      const chosen = spiritChoices.find((m) => m.spiritTo === cell);
      if (chosen) act(withTake(chosen));
      else spiritChoices = null;
      return;
    }
    if (ninjaPicks.length) {
      const piece = shown.pieces.find((p) => p.cell === cell);
      const pick = ninjaPicks.find((a) => a.piece === piece?.id);
      if (pick) act(pick);
      return;
    }
    if (selectedCell && (targets.has(cell) || revealTargets.has(cell))) {
      const found = moves.filter((m) => m.from === selectedCell && m.to === cell);
      // A plain move wins over revealing the Ninja when both land on the same square.
      const plain = found.filter((m) => !m.reveal);
      const options = plain.length ? plain : found;
      if (new Set(options.map((m) => m.card)).size > 1) {
        notice = t("guide.tryPickCard");
        return;
      }
      if (options.some((m) => m.spiritTo)) {
        spiritChoices = options;
        notice = t("guide.trySpirit");
        return;
      }
      if (options[0]) act(withTake(options[0]));
      return;
    }
    selectedCell = clickable.has(cell) && selectedCell !== cell ? cell : null;
    notice = "";
  }

  function oncard(id: CardId, place: Seat | "reserve" | "draft") {
    if (mode !== "try" || !actor) return;
    if (lesson.goal === "win" && tried) return;
    if (place === "draft") {
      const pick = draftPicks.find((a) => a.card === id);
      if (pick) act(pick);
      return;
    }
    if (place === "reserve") {
      if (!takeChoicesNow.includes(id)) return;
      takeCard = takeCard === id ? null : id;
      notice = takeCard ? t("guide.tryTake", { card: cardName(shown?.cards[id]) }) : "";
      return;
    }
    if (place !== actor) return;
    selectedCard = selectedCard === id ? null : id;
    spiritChoices = null;
    if (selectedCell && !moves.some((m) => m.from === selectedCell)) selectedCell = null;
  }

  const prompt = $derived.by(() => {
    if (!shown) return "";
    const s = shown.status;
    if (s.kind === "finished") return s.winner ? t("guide.over", { seat: seatName(s.winner) }) : "";
    if (!actor) return "";
    if (ninjaPicks.length) return t("guide.trySetupNinja", { seat: seatName(actor) });
    if (draftPicks.length) return t("guide.trySetupDraft", { seat: seatName(actor) });
    return t("guide.tryToMove", { seat: seatName(actor) });
  });

  const chapterItems = $derived(
    LESSONS.map((l, i) => ({ value: String(i), label: `${i + 1}. ${t(l.title)}` })),
  );
  let chapterValue = $state("0");
  $effect(() => {
    chapterValue = String(index);
  });

  // Room for the board: what is left of the window below the example's top.
  let stage = $state<HTMLDivElement | null>(null);
  let room = $state(0);
  function measure() {
    if (!stage) return;
    // The room ends where the screen area ends, less the panel's own padding and frame around the guide.
    const gap = parseFloat(getComputedStyle(stage).getPropertyValue("--guide-bottom")) || 0;
    const screen = stage.closest(".screen");
    const panel = stage.closest(".panel");
    let bottom = (screen ? screen.getBoundingClientRect().bottom : window.innerHeight) - gap;
    if (panel) {
      const frame = getComputedStyle(panel);
      bottom -= parseFloat(frame.paddingBottom) + parseFloat(frame.borderBottomWidth);
    }
    room = Math.max(240, Math.floor(bottom - stage.getBoundingClientRect().top));
  }
  $effect(() => {
    void stage;
    measure();
  });

  function onkey(e: KeyboardEvent) {
    const target = e.target;
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return;
    if (mode !== "watch") return;
    if (e.key === "ArrowRight") goTo(step + 1);
    else if (e.key === "ArrowLeft") goTo(step - 1);
    else return;
    e.preventDefault();
  }
</script>

<svelte:window onresize={measure} onkeydown={onkey} />

{#snippet hand(seat: Seat)}
  {#if view}
    <div class="hand">
      <span class="label {seat}">{t("guide.hand", { seat: seatName(seat) })}</span>
      <div class="cards">
        {#each view.hands[seat] as id (id)}
          {@const card = view.cards[id]}
          {#if card}
            <div class="slot" class:wide={isWide(card)}>
            <Card
              {card}
              {seat}
              compact
              wear={wearOf(id)}
              flipped={seat === "blue"}
              selected={mode === "try" && selectedCard === id}
              dimmed={mode === "try" && actor !== seat && actor !== null}
              onclick={mode === "try" ? () => oncard(id, seat) : undefined}
            />
            </div>
          {/if}
        {/each}
      </div>
    </div>
  {/if}
{/snippet}

{#snippet reserve(seat: Seat)}
  {#if view?.modules.knowledge && (view.modules.knowledge.reserve[seat] ?? []).length}
    <div class="hand">
      <span class="label {seat}">{t("guide.reserve", { seat: seatName(seat) })}</span>
      <div class="cards">
        {#each view.modules.knowledge.reserve[seat] ?? [] as id (id)}
          {@const card = view.cards[id]}
          {#if card}
            <Card {card} {seat} compact flipped={seat === "blue"} dimmed={takeCard !== id} selected={takeCard === id} onclick={mode === "try" ? () => oncard(id, "reserve") : undefined} />
          {/if}
        {/each}
      </div>
    </div>
  {/if}
{/snippet}

{#snippet chapterNav()}
  <Dropdown label={t("guide.chapters")} bind:value={chapterValue} items={chapterItems} onchange={(v) => openLesson(Number(v))} />
  <button type="button" class="icon" aria-label={t("guide.previous")} title={t("guide.previous")} disabled={index === 0} onclick={() => openLesson(index - 1)}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
  </button>
  <button type="button" class="icon" aria-label={t("guide.next")} title={t("guide.next")} disabled={index === LESSONS.length - 1} onclick={() => openLesson(index + 1)}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
  </button>
{/snippet}

<Panel title={t("guide.title")} actions={chapterNav}>
  <div class="body" bind:this={stage} style:--guide-room="{room}px">
    <article class="words">
      <div class="reading">
      <p class="group">{t(`guide.groups.${lesson.group}`)}</p>
      <h3>{t(lesson.title)}</h3>
      {#each lesson.text as paragraph (paragraph)}
        <p>{say(paragraph)}</p>
      {/each}
      {#if lesson.group === "variants"}<p class="note">{t("guide.variantNote")}</p>{/if}
      </div>

      <div class="modes" role="radiogroup" aria-label={t("guide.modes")}>
        <button type="button" role="radio" aria-checked={mode === "watch"} class="mode" onclick={() => setMode("watch")}>{t("guide.watch")}</button>
        <button type="button" role="radio" aria-checked={mode === "try"} class="mode" onclick={() => setMode("try")}>{t("guide.tryIt")}</button>
      </div>
      <div class="caption" aria-live="polite">
        {#if played.problem}
          <p class="problem">{t("guide.broken", { problem: played.problem })}</p>
        {:else if mode === "watch"}
          <span class="step-label">{step === 0 ? t("guide.start") : t("guide.stepOf", { step, total })}</span>
          <p>{caption}</p>
        {:else}
          {#if lesson.goal === "win"}<span class="step-label">{t("guide.tryGoalWin")}</span>{/if}
          <p>{notice || prompt}</p>
          <p class="hint">{t("guide.tryHint")}</p>
          {#if passes.length && !(lesson.goal === "win" && tried)}
            <div class="passes">
              {#each passes as pass (pass.card)}
                <button type="button" onclick={() => act(pass)}>{t("guide.tryPass", { seat: seatName(actor ?? "red"), card: cardName(shown?.cards[pass.card]) })}</button>
              {/each}
            </div>
          {/if}
        {/if}
        {#if mode === "try" || total > 0}
        <div class="transport">
        {#if mode === "watch"}
          <button type="button" class="icon" aria-label={t("guide.restart")} title={t("guide.restart")} disabled={step === 0} onclick={() => { playing = false; goTo(0); }}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5v14" /><path d="M18 5l-9 7 9 7z" /></svg>
          </button>
          <button type="button" class="icon" aria-label={t("guide.stepBack")} title={t("guide.stepBack")} disabled={step === 0} onclick={() => goTo(step - 1)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
          </button>
          <button type="button" class="icon play" aria-label={playing ? t("guide.pause") : t("guide.play")} title={playing ? t("guide.pause") : t("guide.play")} disabled={total === 0} onclick={togglePlay}>
            {#if playing}
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14" /></svg>
            {:else}
              <svg viewBox="0 0 24 24" aria-hidden="true"><path class="solid" d="M7 5l12 7-12 7z" /></svg>
            {/if}
          </button>
          <button type="button" class="icon" aria-label={t("guide.stepForward")} title={t("guide.stepForward")} disabled={step >= total} onclick={() => goTo(step + 1)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
          </button>
        {:else}
          <button type="button" onclick={resetTry}>{t("guide.restart")}</button>
        {/if}
        </div>
        {/if}
      </div>
    </article>

    <div class="example">

      {#if view && shown}
        <div class="table">
          <div class="board">
            {#key lesson.id}
              <SceneBoard
                board={view.board}
                pieces={view.pieces}
                events={view.lastEvents}
                stamp={shown}
                animate={forward}
                masked={ninjas}
                selected={mode === "try" ? selectedCell : null}
                {targets}
                {revealTargets}
                {spiritTargets}
                {clickable}
                {spotlight}
                ninja={ninjas[0] ?? null}
                {lastMove}
                hills={shown.modules.hill ? hillsOf(shown.board) : []}
                marks={terrainMarks(shown)}
                {oncell}
              />
            {/key}
          </div>
          <div class="rail" class:crowded={Object.values(view.modules.knowledge?.reserve ?? {}).some((cards) => !!cards?.length)}>
            {@render reserve("blue")}
            {@render hand("blue")}
            {#if view.modules.draft && view.modules.draft.pool.length}
              <div class="hand">
                <span class="label">{t("guide.draftPool")}</span>
                <div class="cards pool">
                  {#each view.modules.draft.pool as id (id)}
                    {@const card = view.cards[id]}
                    {#if card}<Card {card} seat="waiting" compact onclick={mode === "try" ? () => oncard(id, "draft") : undefined} />{/if}
                  {/each}
                </div>
              </div>
            {:else if view.spare && view.cards[view.spare]}
              <div class="hand waiting" class:wide={isWide(view.cards[view.spare]!)}>
                <span class="label">{t("guide.waiting")}</span>
                <div class="cards">
                  <div class="slot" class:wide={isWide(view.cards[view.spare]!)}><Card card={view.cards[view.spare]!} seat="waiting" compact wear={wearOf(view.spare)} /></div>
                </div>
              </div>
            {/if}
            {@render hand("red")}
            {@render reserve("red")}
          </div>
        </div>
      {/if}

    </div>
  </div>
</Panel>

<style>
  .icon {
    width: var(--tap-size);
    height: var(--tap-size);
    padding: 0;
    display: grid;
    place-items: center;
    border: var(--keyline) solid var(--ink);
    border-radius: 50%;
    background: var(--surface);
  }
  .icon svg {
    width: 55%;
    height: 55%;
    fill: none;
    stroke: var(--ink);
    stroke-width: 2.4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .icon svg .solid {
    fill: var(--ink);
  }
  .icon:disabled {
    opacity: 0.4;
  }
  .icon.play {
    background: var(--highlight);
    box-shadow: var(--shadow-print);
  }
  /* Words on the left, the live example on the right. */
  .body {
    /* Pixels kept free under the guide, for the frame's printed shadow. Read by measure(). */
    --guide-bottom: 8;
    /* Sizes below follow the guide's own width, so it fits a side panel as well as a page. */
    container-type: inline-size;
    display: grid;
    grid-template-columns: minmax(var(--guide-words-min), 1fr) auto;
    gap: var(--space-4);
    align-items: start;
    min-height: 0;
  }
  /* The chapter's words read from the top; the example's controls stay in view under them. */
  .words {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    min-width: 0;
    max-height: var(--guide-room);
  }
  .reading {
    display: grid;
    gap: var(--space-2);
    align-content: start;
    min-height: 0;
    overflow: auto;
  }
  /* Short windows: smaller words, so a long chapter still fits without scrolling. */
  @media (max-height: 760px) {
    .reading p {
      font-size: var(--text-small);
    }
  }
  .words p {
    margin: 0;
    line-height: 1.45;
  }
  .group {
    font-size: var(--text-label);
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--accent);
  }
  h3 {
    margin: 0;
    font-size: var(--text-status);
  }
  .note,
  .hint {
    font-size: var(--text-small);
    color: var(--muted);
  }
  .caption {
    display: grid;
    gap: var(--space-1);
    padding: var(--space-3);
    border: var(--keyline) solid var(--ink);
    border-radius: var(--radius);
    background: var(--surface-sunken);
    box-shadow: var(--shadow-print);
  }
  .step-label {
    font-size: var(--text-label);
    font-weight: 700;
    color: var(--muted);
  }
  .problem {
    color: var(--red);
  }
  .passes {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .example {
    display: grid;
    gap: var(--space-2);
    justify-items: center;
    min-width: 0;
  }
  .modes {
    display: flex;
    gap: var(--space-1);
    margin-top: var(--space-2);
  }
  .mode {
    min-height: var(--tap-size);
    border: var(--keyline) solid var(--ink);
    border-radius: var(--radius);
    background: var(--surface);
    font-weight: 700;
  }
  .mode[aria-checked="true"] {
    background: var(--tab-active-bg);
    color: var(--tab-active-fg);
  }
  /* Board with the cards in a rail beside it, as at the table. */
  .table {
    --card-grid-size: var(--card-grid-size-compact);
    display: flex;
    gap: var(--space-2);
    align-items: center;
  }
  .board {
    --board-max-w: min(var(--guide-board-share), calc(100cqi - var(--guide-words-min) - var(--guide-rail-width) - 2 * var(--space-4) - var(--space-2)));
    --board-max-h: var(--guide-room);
    min-width: 0;
  }
  .rail {
    display: grid;
    gap: var(--space-2);
    width: var(--guide-rail-width);
  }
  /* Reserve cards make the rail taller: draw every card a little smaller so it still fits beside the board. */
  .rail.crowded {
    --card-grid-size: calc(0.75 * var(--card-grid-size-compact));
    gap: var(--space-1);
  }
  .hand {
    display: grid;
    gap: var(--space-1);
  }
  .cards {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-1);
  }
  .slot.wide {
    grid-column: 1 / -1;
  }
  .waiting:not(.wide) .cards {
    grid-template-columns: minmax(0, 1fr);
    width: calc(50% - var(--space-1) / 2);
    justify-self: center;
  }
  .cards.pool {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .label {
    font-size: var(--text-label);
    font-weight: 700;
    color: var(--muted);
  }
  .label.red {
    color: var(--red);
  }
  .label.blue {
    color: var(--blue);
  }
  .transport {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    min-height: var(--tap-size);
  }
  /* Narrow screens: the words, then the example under them. */
  @media (max-width: 52rem) {
    .body {
      grid-template-columns: minmax(0, 1fr);
    }
    .words {
      max-height: none;
    }
    .board {
      --board-max-w: calc(100cqi - var(--guide-rail-width) - var(--space-2));
      --board-max-h: 60dvh;
    }
  }
</style>
