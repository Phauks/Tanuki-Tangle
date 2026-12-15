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
  const passes = $derived(legal.filter((a) => a.type === "pass"));
</script>

<section class="table" bind:this={table}>
  <div class="status" aria-live="polite">
    <strong>{statusLine}</strong>
    {#if hint || notice}<span class="message">{hint || notice}</span>{/if}
  </div>

  <div class="hand">
    <span class="seat-label blue">{seatName("blue")}</span>
    {#each view.hands.blue as id (id)}
      {@const card = view.cards[id]}
      {#if card}
        <Card {card} flipped selected={selectedCard === id} highlighted={pendingCards ? pendingCards.some((m) => m.card === id) : cardsForPiece.has(id)} onclick={() => onCard(id, "blue")} />
      {/if}
    {/each}
    {#each view.modules.knowledge?.reserve.blue ?? [] as id (id)}
      {@const card = view.cards[id]}
      {#if card}<Card {card} flipped dimmed={takeCard !== id} selected={takeCard === id} note={t("game.reserve")} onclick={() => onCard(id, "reserve")} />{/if}
    {/each}
  </div>

  <div class="middle">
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
    <aside class="side">
      {#if spare}
        <div class="spare">
          <span class="label">{t("game.waitingCard")}</span>
          <Card
            card={spare}
            flipped={actor === "blue"}
            selected={choices.length > 1 && (takeCard ?? view.spare) === view.spare}
            note={choices.length > 1 ? t("game.takeReserveHint") : undefined}
            onclick={() => onCard(view.spare as string, "spare")}
          />
        </div>
      {/if}
      {#if view.modules.draft?.pool.length && game.status.kind === "setup"}
        <div class="draft">
          <span class="label">{t("game.draft")}</span>
          {#each view.modules.draft.pool as id (id)}
            {@const card = view.cards[id]}
            {#if card}<Card {card} onclick={() => onCard(id, "draft")} />{/if}
          {/each}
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
      {@render aside?.()}
      <ol class="log" aria-label={t("game.log")}>
        {#each log.slice(-12) as line, i (i)}<li>{line}</li>{/each}
      </ol>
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
      <p class="small legend">{t("game.legend")}</p>
    </aside>
  </div>

  <div class="hand">
    <span class="seat-label red">{seatName("red")}</span>
    {#each view.hands.red as id (id)}
      {@const card = view.cards[id]}
      {#if card}
        <Card {card} selected={selectedCard === id} highlighted={pendingCards ? pendingCards.some((m) => m.card === id) : cardsForPiece.has(id)} onclick={() => onCard(id, "red")} />
      {/if}
    {/each}
    {#each view.modules.knowledge?.reserve.red ?? [] as id (id)}
      {@const card = view.cards[id]}
      {#if card}<Card {card} dimmed={takeCard !== id} selected={takeCard === id} note={t("game.reserve")} onclick={() => onCard(id, "reserve")} />{/if}
    {/each}
  </div>
</section>

<style>
  .table {
    display: grid;
    gap: 0.8rem;
  }
  .status {
    display: flex;
    gap: 1rem;
    flex-wrap: wrap;
    align-items: baseline;
  }
  .message {
    color: var(--red);
  }
  .hand {
    display: flex;
    gap: 0.6rem;
    align-items: center;
    flex-wrap: wrap;
  }
  .seat-label {
    font-weight: 700;
    width: 3rem;
  }
  .seat-label.red {
    color: var(--red);
  }
  .seat-label.blue {
    color: var(--blue);
  }
  .middle {
    display: flex;
    gap: 1.2rem;
    flex-wrap: wrap;
    align-items: flex-start;
  }
  .side {
    display: grid;
    gap: 0.8rem;
    min-width: 14rem;
    flex: 1;
  }
  .spare,
  .draft {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    align-items: center;
  }
  .label {
    width: 100%;
    font-size: 0.8rem;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }
  .controls {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .log {
    margin: 0;
    padding-left: 1.2rem;
    font-size: 0.9rem;
    color: var(--muted);
    max-height: 14rem;
    overflow: auto;
  }
  .small {
    margin: 0;
    font-size: 0.8rem;
    color: var(--muted);
  }
  .legend {
    max-width: 22rem;
  }
</style>
