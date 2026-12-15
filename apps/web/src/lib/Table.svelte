<script lang="ts">
  /**
   * The table: board, hands, the waiting card and the controls, with the
   * player's selection (card, piece, target, Wind Spirit square).
   *
   * It doesn't decide what happens to a move. The driver around it does: Game
   * plays it on this device, OnlineGame sends it to the match server.
   */
  import { hillsOf, legalActions, takeChoices } from "@game/rules";
  import type { Action, CardId, CellId, GameState, Seat } from "@game/rules";
  import { Tabs } from "bits-ui";
  import { fly } from "svelte/transition";
  import { untrack, type Snippet } from "svelte";
  import type { Flip } from "gsap/Flip";
  import Card from "./Card.svelte";
  import { cardName, t } from "./i18n/index.svelte";
  import { session } from "./session.svelte";
  import { sound } from "./sound";
  import { captureCards, playCards } from "./scene/card-flip";
  import SceneBoard from "./scene/SceneBoard.svelte";
  import { motionAllowed, sceneSettings } from "./scene/settings.svelte";
  import { seatName } from "./words";

  // Log lines arrive in order; newest at the bottom, scrolled into view.
  let logList = $state<HTMLOListElement | null>(null);
  $effect(() => {
    void log.length;
    if (logList) logList.scrollTop = logList.scrollHeight;
  });

  interface Props {
    /** What legal moves are worked out from: the full state on this device, the player's own view online. */
    game: GameState;
    /** What is drawn, with hidden pieces removed. */
    view: GameState;
    /** Whose eyes the table shows. */
    viewer: Seat;
    /** Who acts now: the player to move, or the seat a setup step waits on. */
    actor: Seat | null;
    /** Whether the person at this screen may act for `actor` now. */
    canAct: boolean;
    /** The seat that may resign now, if any. */
    resignAs: Seat | null;
    statusLine: string;
    /** A message from the driver, such as a refused move. */
    notice?: string;
    log: string[];
    /** Plays an action. Returns false when it wasn't taken, so the selection stays. */
    onact: (seat: Seat, action: Action) => boolean;
    /** Extra buttons beside the table's own. */
    controls?: Snippet;
    /** Extra content above the game log. */
    aside?: Snippet;
  }

  let { game, view, viewer, actor, canAct, resignAs, statusLine, notice = "", log, onact, controls, aside }: Props = $props();

  type MoveAction = Extract<Action, { type: "move" }>;

  let selectedCard = $state<CardId | null>(null);
  let selectedFrom = $state<CellId | null>(null);
  let pendingSpirit = $state<MoveAction[] | null>(null);
  let pendingCards = $state<MoveAction[] | null>(null);
  let takeCard = $state<CardId | null>(null);
  let revealMode = $state(false);
  let hint = $state("");

  function clearSelection() {
    selectedCard = null;
    selectedFrom = null;
    pendingSpirit = null;
    pendingCards = null;
    takeCard = null;
    revealMode = false;
    hint = "";
  }

  // A new position (a move from the other side, a resync) starts a fresh selection.
  $effect(() => {
    void game;
    clearSelection();
  });

  const legal = $derived(actor && canAct ? legalActions(game, actor) : []);
  const moves = $derived(legal.filter((a): a is MoveAction => a.type === "move"));
  const choices = $derived(actor && canAct ? takeChoices(game, actor) : []);
  const ninja = $derived(view.modules.onikage?.ninja[viewer] ?? null);
  const canReveal = $derived(moves.some((m) => m.reveal));

  const movesForSelection = $derived(
    moves.filter((m) => (!selectedCard || m.card === selectedCard) && (!canReveal || !!m.reveal === revealMode)),
  );
  const clickable = $derived(new Set(movesForSelection.map((m) => m.from)));
  /** The cards that can move the piece the player picked, lit up so they can see which card does what. */
  const cardsForPiece = $derived(
    new Set(
      selectedFrom ? moves.filter((m) => m.from === selectedFrom && (!canReveal || !!m.reveal === revealMode)).map((m) => m.card) : [],
    ),
  );
  const hills = $derived(view.modules.hill ? hillsOf(view.board) : []);
  const targets = $derived(new Set(selectedFrom ? movesForSelection.filter((m) => m.from === selectedFrom).map((m) => m.to) : []));
  const revealTargets = $derived(
    new Set(revealMode && selectedFrom ? movesForSelection.filter((m) => m.from === selectedFrom && m.reveal).map((m) => m.to) : []),
  );
  const spiritTargets = $derived(new Set((pendingSpirit ?? []).map((m) => m.spiritTo as string)));
  const ninjaChoices = $derived(
    new Set(
      legal.flatMap((a) => {
        if (a.type !== "choose-ninja") return [];
        const cell = game.pieces.find((p) => p.id === a.piece)?.cell;
        return cell ? [cell] : [];
      }),
    ),
  );

  const lastMove = $derived.by(() => {
    const moved = view.lastEvents.find((e) => e.type === "piece-moved" || e.type === "spirit-swapped");
    if (moved?.type === "piece-moved") return { from: moved.from, to: moved.to };
    if (moved?.type === "spirit-swapped") return { from: moved.studentTo, to: moved.spiritTo };
    return null;
  });

  function act(seat: Seat, action: Action) {
    if (onact(seat, action)) clearSelection();
  }

  // Offer "Concede" in the settings menu while this player may resign.
  $effect(() => {
    const seat = resignAs;
    if (!seat || game.status.kind === "finished") return;
    session.concede = () => act(seat, { type: "resign" });
    return () => {
      session.concede = null;
    };
  });

  function withTake<T extends Action>(action: T): T {
    if (takeCard && choices.length > 1 && (action.type === "move" || action.type === "pass")) return { ...action, take: takeCard };
    return action;
  }

  function onCell(cell: CellId) {
    if (!actor || !canAct) return;
    if (game.status.kind === "setup") {
      const piece = game.pieces.find((p) => p.cell === cell);
      if (piece && ninjaChoices.has(cell)) act(actor, { type: "choose-ninja", piece: piece.id });
      return;
    }
    if (pendingSpirit) {
      const choice = pendingSpirit.find((m) => m.spiritTo === cell);
      if (choice) act(actor, withTake(choice));
      return;
    }
    if (selectedFrom && targets.has(cell)) {
      const options = movesForSelection.filter((m) => m.from === selectedFrom && m.to === cell);
      const cards = new Set(options.map((m) => m.card));
      if (cards.size > 1) {
        pendingCards = options;
        hint = t("game.bothCards");
        return;
      }
      finishMove(options);
      return;
    }
    if (clickable.has(cell)) {
      selectedFrom = selectedFrom === cell ? null : cell;
      if (selectedFrom) sound.play("select");
      return;
    }
    selectedFrom = null;
  }

  function finishMove(options: MoveAction[]) {
    if (!actor) return;
    if (options.length > 1 && options.some((m) => m.spiritTo)) {
      pendingSpirit = options;
      hint = t("game.chooseSpirit");
      return;
    }
    if (options[0]) act(actor, withTake(options[0]));
  }

  function onCard(card: CardId, owner: Seat | "spare" | "draft" | "reserve") {
    if (!actor || !canAct) return;
    if (owner === "draft") {
      act(actor, { type: "draft-pick", card });
      return;
    }
    if (owner === "reserve" || owner === "spare") {
      if (choices.includes(card)) takeCard = takeCard === card ? null : card;
      return;
    }
    if (pendingCards) {
      const options = pendingCards.filter((m) => m.card === card);
      pendingCards = null;
      if (options.length) finishMove(options);
      return;
    }
    if (owner !== actor) return;
    selectedCard = selectedCard === card ? null : card;
  }

  // Cards glide to their new places after each move, wherever the move came
  // from (this device, the computer, or the match server): note where every
  // card is before the page updates, then animate from there once it has.
  let table = $state<HTMLElement | null>(null);
  let cardsBefore: Flip.FlipState | null = null;
  $effect.pre(() => {
    void game;
    cardsBefore = untrack(() => (sceneSettings.enabled && motionAllowed() ? captureCards(table) : null));
  });
  $effect(() => {
    void game;
    const before = cardsBefore;
    cardsBefore = null;
    untrack(() => void playCards(table, before));
  });

  const spare = $derived(view.spare ? view.cards[view.spare] : undefined);
  /** The waiting card goes to whoever moves now, once they have played. */
  const spareNote = $derived(
    choices.length > 1 ? t("game.takeReserveHint") : game.status.kind === "playing" ? t("game.takesNext", { seat: seatName(game.status.toMove) }) : undefined,
  );

  let tab = $state("history");

  /** When a game starts, the cards and the panel slide in from the right beside the board. */
  const slideIn = (node: Element, delay = 0) => fly(node, { x: 120, delay, duration: motionAllowed() ? 420 : 0 });

  // Size the board to the screen: as tall as the window allows below the
  // table's top edge, and no wider than the space left by the card rail and panel.
  let boardMaxHeight = $state(0);
  function measure() {
    if (!table) return;
    const top = table.getBoundingClientRect().top + window.scrollY;
    boardMaxHeight = Math.max(240, window.innerHeight - top - 24);
  }
  $effect(() => {
    if (!table) return;
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    return () => observer.disconnect();
  });
  const passes = $derived(legal.filter((a) => a.type === "pass"));
</script>

<section class="table" bind:this={table} style:--table-room="{boardMaxHeight}px">
  <div class="board-area">
    <SceneBoard
      board={view.board}
      pieces={view.pieces}
      events={view.lastEvents}
      stamp={game}
      masked={Object.values(view.modules.onikage?.ninja ?? {}).filter((id): id is string => !!id)}
      selected={selectedFrom}
      {targets}
      {revealTargets}
      {spiritTargets}
      clickable={game.status.kind === "setup" ? ninjaChoices : clickable}
      {ninja}
      {lastMove}
      hills={hills}
      oncell={onCell}
    />
  </div>

  <div class="rail" aria-label={t("game.cardsInPlay")} in:slideIn|global={60}>
    <div class="hand blue" aria-label={t("game.handOf", { seat: seatName("blue") })}>
      {#each view.hands.blue as id (id)}
        {@const card = view.cards[id]}
        {#if card}
          <Card {card} seat="blue" flipped selected={selectedCard === id} highlighted={pendingCards ? pendingCards.some((m) => m.card === id) : cardsForPiece.has(id)} onclick={() => onCard(id, "blue")} />
        {/if}
      {/each}
      {#each view.modules.knowledge?.reserve.blue ?? [] as id (id)}
        {@const card = view.cards[id]}
        {#if card}<Card {card} seat="blue" compact flipped dimmed={takeCard !== id} selected={takeCard === id} note={t("game.reserve")} onclick={() => onCard(id, "reserve")} />{/if}
      {/each}
    </div>

    {#if spare}
      <div class="waiting">
        <Card
          card={spare}
          seat="waiting"
          flipped={actor === "blue"}
          selected={choices.length > 1 && (takeCard ?? view.spare) === view.spare}
          note={spareNote}
          onclick={() => onCard(view.spare as string, "spare")}
        />
      </div>
    {/if}

    <div class="hand red" aria-label={t("game.handOf", { seat: seatName("red") })}>
      {#each view.hands.red as id (id)}
        {@const card = view.cards[id]}
        {#if card}
          <Card {card} seat="red" selected={selectedCard === id} highlighted={pendingCards ? pendingCards.some((m) => m.card === id) : cardsForPiece.has(id)} onclick={() => onCard(id, "red")} />
        {/if}
      {/each}
      {#each view.modules.knowledge?.reserve.red ?? [] as id (id)}
        {@const card = view.cards[id]}
        {#if card}<Card {card} seat="red" compact dimmed={takeCard !== id} selected={takeCard === id} note={t("game.reserve")} onclick={() => onCard(id, "reserve")} />{/if}
      {/each}
    </div>
  </div>

  <div class="panel" in:slideIn|global={160}>
    <div class="status" aria-live="polite">
      <strong>{statusLine}</strong>
      {#if hint || notice}<span class="message">{hint || notice}</span>{/if}
    </div>

    {#if view.modules.draft?.pool.length && game.status.kind === "setup"}
      <div class="draft">
        <span class="label">{t("game.draft")}</span>
        <div class="draft-cards">
          {#each view.modules.draft.pool as id (id)}
            {@const card = view.cards[id]}
            {#if card}<Card {card} seat="waiting" compact onclick={() => onCard(id, "draft")} />{/if}
          {/each}
        </div>
      </div>
    {/if}

    <div class="controls">
      {#if canReveal && canAct}
        <label class="toggle"><input type="checkbox" bind:checked={revealMode} onchange={() => (selectedFrom = null)} /> {t("game.revealNinja")}</label>
      {/if}
      {#each passes as p, i (i)}
        {#if p.type === "pass"}
          <button type="button" disabled={!canAct} onclick={() => actor && act(actor, withTake(p))}>{t("game.passWith", { card: cardName(view.cards[p.card]) })}</button>
        {/if}
      {/each}
      {#if pendingSpirit || pendingCards || selectedFrom}
        <button type="button" onclick={clearSelection}>{t("game.cancel")}</button>
      {/if}
      {#if resignAs && game.status.kind !== "finished"}
        <button type="button" class="quiet" onclick={() => resignAs && act(resignAs, { type: "resign" })}>{t("game.resign")}</button>
      {/if}
      {@render controls?.()}
    </div>

    <Tabs.Root bind:value={tab} class="tabs">
      <Tabs.List class="tab-list" aria-label={t("game.panels")}>
        <Tabs.Trigger value="history" class="tab">{t("game.tabHistory")}</Tabs.Trigger>
        <Tabs.Trigger value="rules" class="tab">{t("game.tabRules")}</Tabs.Trigger>
        <Tabs.Trigger value="game" class="tab">{t("game.tabGame")}</Tabs.Trigger>
      </Tabs.List>
      <Tabs.Content value="history" class="tab-content">
        <ol class="log" aria-label={t("game.log")} bind:this={logList}>
          {#each log as line, i (i)}<li>{line}</li>{/each}
        </ol>
      </Tabs.Content>
      <Tabs.Content value="rules" class="tab-content">
        <p class="small legend">{t("game.legend")}</p>
      </Tabs.Content>
      <Tabs.Content value="game" class="tab-content">
        {@render aside?.()}
        {#if view.modules.hill}
          <p class="small">
            {t("game.hillCount", {
              red: seatName("red"),
              blue: seatName("blue"),
              redCount: view.modules.hill.held.red,
              blueCount: view.modules.hill.held.blue,
              needed: view.modules.hill.needed,
            })}
          </p>
        {/if}
        <p class="small">{t("game.cardsLeft", { count: view.deckSize })}</p>
      </Tabs.Content>
    </Tabs.Root>
  </div>
</section>

<svelte:window onresize={measure} />

<style>
  /*
   * Card rail layout. On a wide screen: board on the left, then a column with
   * every card in play (Blue's hand at the top, the waiting card in the middle,
   * Red's hand at the bottom, the way they sit around a real table), then the
   * panel with the status, the buttons and the History, Rules and Game tabs.
   * On a narrow screen the same pieces stack: Blue's cards and the waiting card
   * above the board, Red's cards below it, then the panel.
   */
  .table {
    /* Narrow screens: rows of cards above and below the board, sized so all of it fits the window. */
    --card-grid-size: var(--card-grid-size-compact);
    --hand-row: calc(var(--card-grid-size) + 3.4rem);
    /* In viewport units, not %, so the scene's shrink-to-fit frame can size itself around the board. */
    --board-max-w: calc(100vw - 2 * var(--space-4));
    --board-max-h: calc(var(--table-room) - 2 * var(--hand-row) - 2 * var(--space-3));
    display: grid;
    gap: var(--space-3);
    grid-template-columns: repeat(3, minmax(0, 1fr));
    grid-template-areas:
      "blue blue waiting"
      "board board board"
      "red red ."
      "panel panel panel";
    align-items: start;
  }
  .board-area {
    grid-area: board;
    display: flex;
    justify-content: center;
    min-width: 0;
  }
  .rail {
    display: contents;
  }
  .hand {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-2);
  }
  .hand.blue {
    grid-area: blue;
  }
  .hand.red {
    grid-area: red;
  }
  .waiting {
    grid-area: waiting;
    display: grid;
  }
  .table :global(.card) {
    min-width: 0;
  }
  .panel {
    grid-area: panel;
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    min-width: 0;
  }

  @media (min-width: 60rem) and (min-aspect-ratio: 5/4) {
    .table {
      grid-template-columns: auto var(--rail-width) minmax(var(--panel-min-width), 1fr);
      grid-template-areas: "board rail panel";
      column-gap: var(--space-5);
      --card-grid-size: var(--card-grid-size-wide);
      --board-max-h: var(--table-room);
      --board-max-w: calc(100vw - var(--rail-width) - var(--panel-min-width) - 4 * var(--space-5));
    }
    .board-area {
      justify-content: flex-start;
    }
    .rail {
      grid-area: rail;
      display: flex;
      flex-direction: column;
      gap: var(--space-4);
      max-height: var(--board-max-h);
      overflow-y: auto;
      padding: 0 var(--space-2) var(--space-2) 0;
    }
    .hand {
      display: flex;
      flex-direction: column;
    }
    .rail :global(.card) {
      width: 100%;
    }

    .panel {
      align-self: stretch;
      max-height: var(--board-max-h);
    }
  }

  .status {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    padding: var(--space-3) var(--space-4);
    background: var(--surface);
    border: var(--keyline) solid var(--ink);
    border-radius: var(--radius);
    box-shadow: var(--shadow-print);
  }
  .status strong {
    font-size: var(--text-status);
  }
  .message {
    color: var(--red);
  }
  .draft {
    display: grid;
    gap: var(--space-2);
  }
  .draft-cards {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .label {
    font-size: var(--text-label);
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }
  .controls {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
  }

  /* Tabs (Bits UI Tabs): a tab strip over a paper panel. */
  .panel :global(.tabs) {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: calc(5 * var(--tap-size));
    background: var(--surface);
    border: var(--keyline) solid var(--ink);
    border-radius: var(--radius);
    box-shadow: var(--shadow-print);
    overflow: hidden;
  }
  .panel :global(.tab-list) {
    display: flex;
    gap: var(--space-1);
    padding: var(--space-2) var(--space-2) 0;
    background: var(--surface-sunken);
    border-bottom: var(--keyline) solid var(--ink);
  }
  .panel :global(.tab) {
    border: var(--keyline) solid transparent;
    border-bottom: none;
    border-radius: var(--radius) var(--radius) 0 0;
    background: transparent;
    font-weight: 700;
    padding: var(--space-2) var(--space-3);
    margin-bottom: calc(-1 * var(--keyline));
    min-height: var(--tap-size);
  }
  .panel :global(.tab[data-state="active"]) {
    background: var(--tab-active-bg);
    color: var(--tab-active-fg);
    border-color: var(--ink);
  }
  .panel :global(.tab-content) {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: var(--space-2) var(--space-3);
  }
  .panel :global(.tab-content:focus-visible) {
    outline: var(--keyline) solid var(--accent);
    outline-offset: calc(-1 * var(--keyline));
  }
  .log {
    margin: 0;
    padding-left: var(--space-5);
    font-size: var(--text-small);
    display: grid;
    gap: var(--space-1);
    max-height: 100%;
    overflow: auto;
  }
  .log li:last-child {
    background: var(--highlight);
    border-radius: var(--radius);
  }
  .small {
    margin: 0 0 var(--space-2);
    font-size: var(--text-small);
    color: var(--muted);
  }
  .legend {
    line-height: 1.45;
  }
</style>
