<script lang="ts">
  import {
    applyAction,
    chooseBotAction,
    createInitialState,
    legalActions,
    newRecord,
    recordAction,
    takeChoices,
    viewFor,
  } from "@game/rules";
  import type { Action, CardId, CellId, GameRecord, GameState, MatchConfig, Seat } from "@game/rules";
  import SceneBoard from "./scene/SceneBoard.svelte";
  import { captureCards, playCards } from "./scene/card-flip";
  import { motionAllowed, sceneSettings } from "./scene/settings.svelte";
  import Card from "./Card.svelte";
  import { cardName, t } from "./i18n/index.svelte";
  import { cuesForEvents, moodFor, sound } from "./sound";
  import { saveGame } from "./storage";
  import { describe, seatName } from "./words";

  interface Props {
    config: MatchConfig;
    opponent: "local" | "computer";
    computerSeat: Seat;
    onexit: () => void;
  }

  let { config, opponent, computerSeat, onexit }: Props = $props();

  type MoveAction = Extract<Action, { type: "move" }>;

  // Each game is saved as its config, its seed and the actions taken, so it can be replayed exactly.
  const seed = crypto.getRandomValues(new Uint32Array(2)).join("-");
  const gameId = `game-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  // svelte-ignore state_referenced_locally
  const opening = createInitialState(config, seed);
  // svelte-ignore state_referenced_locally
  let record: GameRecord = newRecord(config, seed);
  let game = $state<GameState>(opening);
  let log = $state<string[]>(describe(opening.lastEvents, opening));
  let selectedCard = $state<CardId | null>(null);
  let selectedFrom = $state<CellId | null>(null);
  let pendingSpirit = $state<MoveAction[] | null>(null);
  let pendingCards = $state<MoveAction[] | null>(null);
  let takeCard = $state<CardId | null>(null);
  let revealMode = $state(false);
  let message = $state<string>("");
  let table = $state<HTMLElement | null>(null);

  sound.playAll(cuesForEvents(opening.lastEvents, opening, null));

  function persist() {
    saveGame({ id: gameId, record, opponent, computerSeat });
  }
  persist();

  function clearSelection() {
    selectedCard = null;
    selectedFrom = null;
    pendingSpirit = null;
    pendingCards = null;
    takeCard = null;
    revealMode = false;
  }

  function isComputer(seat: Seat): boolean {
    return opponent === "computer" && seat === computerSeat;
  }

  /** Who acts now: the player to move, or the first seat a setup step waits on. */
  const actor = $derived.by((): Seat | null => {
    const s = game.status;
    if (s.kind === "playing") return s.toMove;
    if (s.kind === "setup") return s.waitingFor.find((seat) => !isComputer(seat)) ?? s.waitingFor[0] ?? null;
    return null;
  });

  /** Whose eyes the screen shows: the human, or in pass-and-play the seat acting now. */
  const viewer = $derived<Seat>(opponent === "computer" ? (computerSeat === "red" ? "blue" : "red") : (actor ?? "red"));
  const view = $derived(viewFor(game, viewer));
  const humanTurn = $derived(!!actor && !isComputer(actor));
  const legal = $derived(actor && humanTurn ? legalActions(game, actor) : []);
  const moves = $derived(legal.filter((a): a is MoveAction => a.type === "move"));
  const choices = $derived(actor ? takeChoices(game, actor) : []);
  const ninja = $derived(view.modules.onikage?.ninja[viewer] ?? null);
  const canReveal = $derived(moves.some((m) => m.reveal));

  const movesForSelection = $derived(
    moves.filter((m) => (!selectedCard || m.card === selectedCard) && (!canReveal || !!m.reveal === revealMode)),
  );
  const clickable = $derived(new Set(movesForSelection.map((m) => m.from)));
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
    const moved = game.lastEvents.find((e) => e.type === "piece-moved" || e.type === "spirit-swapped");
    if (moved?.type === "piece-moved") return { from: moved.from, to: moved.to };
    if (moved?.type === "spirit-swapped") return { from: moved.studentTo, to: moved.spiritTo };
    return null;
  });

  function act(seat: Seat, action: Action) {
    const result = applyAction(game, seat, action);
    if (!result.ok) {
      // The engine's reasons are for developers; show a translated message instead.
      console.warn(result.reason);
      message = t("game.refused");
      return;
    }
    record = recordAction(record, seat, action, result.state);
    // Note where every card is, so the exchange can slide them to their new places.
    const cardsBefore = sceneSettings.enabled && motionAllowed() ? captureCards(table) : null;
    game = result.state;
    void playCards(table, cardsBefore);
    log = [...log, ...describe(result.events, result.state)];
    message = "";
    clearSelection();
    persist();
    sound.playAll(cuesForEvents(result.events, result.state, opponent === "computer" ? viewer : null));
  }

  // Music follows the board: calm, tense when a Master or temple is under threat, a finale at the end.
  $effect(() => {
    sound.setMood(moodFor(game));
  });

  function withTake<T extends Action>(action: T): T {
    if (takeCard && choices.length > 1 && (action.type === "move" || action.type === "pass")) return { ...action, take: takeCard };
    return action;
  }

  function onCell(cell: CellId) {
    if (!actor || !humanTurn) return;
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
        message = t("game.bothCards");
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
      message = t("game.chooseSpirit");
      return;
    }
    if (options[0]) act(actor, withTake(options[0]));
  }

  function onCard(card: CardId, owner: Seat | "spare" | "draft" | "reserve") {
    if (!actor || !humanTurn) return;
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

  // The computer opponent takes its turn after a short pause.
  $effect(() => {
    if (opponent !== "computer") return;
    const s = game.status;
    const waiting = s.kind === "playing" ? s.toMove === computerSeat : s.kind === "setup" ? s.waitingFor.includes(computerSeat) : false;
    if (!waiting) return;
    const current = game;
    const timer = setTimeout(() => {
      if (game !== current) return;
      const action = chooseBotAction(current, computerSeat, Math.random());
      if (action) act(computerSeat, action);
    }, 650);
    return () => clearTimeout(timer);
  });

  const statusLine = $derived.by(() => {
    const s = game.status;
    if (s.kind === "finished") return s.winner ? t("game.wins", { seat: seatName(s.winner) }) : t("game.over");
    if (s.kind === "setup") {
      const order = game.modules.draft?.order ?? [];
      if (order.length) return t("game.draftPick", { seat: seatName(order[0] as Seat) });
      const who = s.waitingFor.filter((x) => !isComputer(x));
      return who.length ? t("game.chooseNinja", { seat: seatName(who[0] as Seat) }) : t("game.waitingComputer");
    }
    return t(isComputer(s.toMove) ? "game.toMoveComputer" : "game.toMove", { seat: seatName(s.toMove) });
  });

  const spare = $derived(view.spare ? view.cards[view.spare] : undefined);
  const passes = $derived(legal.filter((a) => a.type === "pass"));
</script>

<section class="table" bind:this={table}>
  <div class="status" aria-live="polite">
    <strong>{statusLine}</strong>
    {#if message}<span class="message">{message}</span>{/if}
  </div>

  <div class="hand">
    <span class="seat-label blue">{seatName("blue")}</span>
    {#each view.hands.blue as id (id)}
      {@const card = view.cards[id]}
      {#if card}
        <Card {card} flipped selected={selectedCard === id} highlighted={!!pendingCards?.some((m) => m.card === id)} onclick={() => onCard(id, "blue")} />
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
        {#if canReveal && humanTurn}
          <label class="toggle"><input type="checkbox" bind:checked={revealMode} onchange={() => (selectedFrom = null)} /> {t("game.revealNinja")}</label>
        {/if}
        {#each passes as p, i (i)}
          {#if p.type === "pass"}
            <button type="button" onclick={() => actor && act(actor, withTake(p))}>{t("game.passWith", { card: cardName(view.cards[p.card]) })}</button>
          {/if}
        {/each}
        {#if pendingSpirit || pendingCards || selectedFrom}
          <button type="button" onclick={clearSelection}>{t("game.cancel")}</button>
        {/if}
        {#if game.status.kind !== "finished" && actor && humanTurn}
          <button type="button" class="quiet" onclick={() => actor && act(actor, { type: "resign" })}>{t("game.resign")}</button>
        {/if}
        <button type="button" class="quiet" onclick={onexit}>{t("game.newGame")}</button>
      </div>
      <ol class="log" aria-label={t("game.log")}>
        {#each log.slice(-12) as line, i (i)}<li>{line}</li>{/each}
      </ol>
      <p class="small">{t("game.cardsLeft", { count: view.deckSize })}</p>
      <p class="small legend">{t("game.legend")}</p>
    </aside>
  </div>

  <div class="hand">
    <span class="seat-label red">{seatName("red")}</span>
    {#each view.hands.red as id (id)}
      {@const card = view.cards[id]}
      {#if card}
        <Card {card} selected={selectedCard === id} highlighted={!!pendingCards?.some((m) => m.card === id)} onclick={() => onCard(id, "red")} />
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
