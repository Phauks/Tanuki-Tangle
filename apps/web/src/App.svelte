<script lang="ts">
  import {
    CARD_SETS,
    RULE_MODULES,
    MODULE_ORDER,
    applyAction,
    chooseBotAction,
    createInitialState,
    legalActions,
    takeChoices,
    validateConfig,
    viewFor,
  } from "@game/rules";
  import type { Action, CardId, CardSetId, CellId, GameEvent, GameState, MatchConfig, ModuleId, Seat } from "@game/rules";
  import { appConfig } from "./app-config";
  import Board from "./lib/Board.svelte";
  import Card from "./lib/Card.svelte";

  type MoveAction = Extract<Action, { type: "move" }>;

  // ---------- Match options ----------
  let boardChoice = $state<"classic" | "hexitama">("classic");
  let cardSets = $state<CardSetId[]>(["base"]);
  let modules = $state<ModuleId[]>([]);
  let opponent = $state<"local" | "computer">("computer");
  let computerSeat = $state<Seat>("blue");

  const setsForBoard = $derived(
    (Object.keys(CARD_SETS) as CardSetId[]).filter((id) => CARD_SETS[id].cards.some((c) => c.topology === (boardChoice === "hexitama" ? "hex" : "square"))),
  );
  const config = $derived<MatchConfig>({ board: boardChoice, cardSets: cardSets.filter((s) => setsForBoard.includes(s)), modules });
  const configProblems = $derived(validateConfig(config));

  function toggle<T>(list: T[], item: T): T[] {
    return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
  }

  function chooseBoard(choice: "classic" | "hexitama") {
    boardChoice = choice;
    cardSets = choice === "hexitama" ? ["hexitama"] : ["base"];
    modules = modules.filter((m) => m !== "onikage");
  }

  // ---------- The game ----------
  let game = $state<GameState | null>(null);
  let log = $state<string[]>([]);
  let selectedCard = $state<CardId | null>(null);
  let selectedFrom = $state<CellId | null>(null);
  let pendingSpirit = $state<MoveAction[] | null>(null);
  let pendingCards = $state<MoveAction[] | null>(null);
  let takeCard = $state<CardId | null>(null);
  let revealMode = $state(false);
  let message = $state<string>("");

  function start() {
    const seed = crypto.getRandomValues(new Uint32Array(2)).join("-");
    game = createInitialState($state.snapshot(config) as MatchConfig, seed);
    log = describe(game.lastEvents, game);
    clearSelection();
    message = "";
  }

  function clearSelection() {
    selectedCard = null;
    selectedFrom = null;
    pendingSpirit = null;
    pendingCards = null;
    takeCard = null;
    revealMode = false;
  }

  /** Who acts now: the player to move, or the first seat a setup step waits on. */
  const actor = $derived.by((): Seat | null => {
    if (!game) return null;
    const s = game.status;
    if (s.kind === "playing") return s.toMove;
    if (s.kind === "setup") return s.waitingFor.find((seat) => !isComputer(seat)) ?? s.waitingFor[0] ?? null;
    return null;
  });

  function isComputer(seat: Seat): boolean {
    return opponent === "computer" && seat === computerSeat;
  }

  /** Whose eyes the screen shows: the human, or in pass-and-play the seat acting now. */
  const viewer = $derived<Seat>(opponent === "computer" ? (computerSeat === "red" ? "blue" : "red") : (actor ?? "red"));
  const view = $derived(game ? viewFor(game, viewer) : null);
  const humanTurn = $derived(!!game && !!actor && !isComputer(actor));
  const legal = $derived(game && actor && humanTurn ? legalActions(game, actor) : []);
  const moves = $derived(legal.filter((a): a is MoveAction => a.type === "move"));
  const choices = $derived(game && actor ? takeChoices(game, actor) : []);
  const ninja = $derived(view?.modules.onikage?.ninja[viewer] ?? null);
  const canReveal = $derived(moves.some((m) => m.reveal));

  const movesForSelection = $derived(
    moves.filter((m) => (!selectedCard || m.card === selectedCard) && (!canReveal || !!m.reveal === revealMode)),
  );
  const clickable = $derived(new Set(movesForSelection.map((m) => m.from)));
  const targets = $derived(new Set(selectedFrom ? movesForSelection.filter((m) => m.from === selectedFrom).map((m) => m.to) : []));
  const revealTargets = $derived(new Set(revealMode && selectedFrom ? movesForSelection.filter((m) => m.from === selectedFrom && m.reveal).map((m) => m.to) : []));
  const spiritTargets = $derived(new Set((pendingSpirit ?? []).map((m) => m.spiritTo as string)));
  const ninjaChoices = $derived(new Set(legal.filter((a) => a.type === "choose-ninja").map((a) => (a.type === "choose-ninja" ? game?.pieces.find((p) => p.id === a.piece)?.cell : "") ?? "")));

  const lastMove = $derived.by(() => {
    const moved = game?.lastEvents.find((e) => e.type === "piece-moved" || e.type === "spirit-swapped");
    if (!moved) return null;
    if (moved.type === "piece-moved") return { from: moved.from, to: moved.to };
    if (moved.type === "spirit-swapped") return { from: moved.studentTo, to: moved.spiritTo };
    return null;
  });

  function act(seat: Seat, action: Action) {
    if (!game) return;
    const result = applyAction(game, seat, action);
    if (!result.ok) {
      message = result.reason;
      return;
    }
    game = result.state;
    log = [...log, ...describe(result.events, result.state)];
    message = "";
    clearSelection();
  }

  function withTake<T extends Action>(action: T): T {
    if (takeCard && choices.length > 1 && (action.type === "move" || action.type === "pass")) return { ...action, take: takeCard };
    return action;
  }

  function onCell(cell: CellId) {
    if (!game || !actor || !humanTurn) return;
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
        message = "Both cards reach that square. Choose which card to play.";
        return;
      }
      finishMove(options);
      return;
    }
    if (clickable.has(cell)) {
      selectedFrom = selectedFrom === cell ? null : cell;
      return;
    }
    selectedFrom = null;
  }

  function finishMove(options: MoveAction[]) {
    if (!actor) return;
    if (options.length > 1 && options.some((m) => m.spiritTo)) {
      pendingSpirit = options;
      message = "Now choose where the Wind Spirit goes.";
      return;
    }
    if (options[0]) act(actor, withTake(options[0]));
  }

  function onCard(card: CardId, owner: Seat | "spare" | "draft" | "reserve") {
    if (!game || !actor || !humanTurn) return;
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
    if (!game || opponent !== "computer") return;
    const s = game.status;
    const waiting = s.kind === "playing" ? (s.toMove === computerSeat) : s.kind === "setup" ? s.waitingFor.includes(computerSeat) : false;
    if (!waiting) return;
    const current = game;
    const timer = setTimeout(() => {
      if (game !== current) return;
      const action = chooseBotAction(current, computerSeat, Math.random());
      if (action) act(computerSeat, action);
    }, 650);
    return () => clearTimeout(timer);
  });

  // ---------- Words ----------
  const seatName = (s: Seat) => (s === "red" ? "Red" : "Blue");

  function pieceName(id: string, s: GameState): string {
    if (id === "spirit") return "the Wind Spirit";
    const p = [...s.pieces, ...s.captured].find((x) => x.id === id);
    if (!p || !p.owner) return id;
    return `${seatName(p.owner)}'s ${p.role === "master" ? "Master" : "Student"}`;
  }

  function cardName(id: string, s: GameState): string {
    return s.cards[id]?.name ?? "a card";
  }

  function describe(events: GameEvent[], s: GameState): string[] {
    const out: string[] = [];
    for (const e of events) {
      switch (e.type) {
        case "coin-flip":
          out.push(`Coin flip: ${seatName(e.winner)} goes first.`);
          break;
        case "piece-moved":
          out.push(`${pieceName(e.piece, s)} moves.`);
          break;
        case "piece-captured":
          out.push(`${pieceName(e.piece, s)} is captured.`);
          break;
        case "spirit-swapped":
          out.push(`The Wind Spirit swaps places with ${pieceName(e.student, s)}.`);
          break;
        case "card-used":
          out.push(`${seatName(e.seat)} plays ${cardName(e.card, s)}.`);
          break;
        case "card-taken":
          if (e.fromReserve) out.push(`${seatName(e.seat)} takes ${cardName(e.card, s)} from the reserve.`);
          break;
        case "passed":
          out.push(`${seatName(e.seat)} has no move and passes.`);
          break;
        case "ninja-chosen":
          out.push(`${seatName(e.seat)} hides a Ninja.`);
          break;
        case "ninja-revealed":
          out.push(`${seatName(e.seat)} reveals a Ninja!`);
          break;
        case "reserve-drawn":
          out.push(`${seatName(e.seat)} draws ${cardName(e.card, s)} into the reserve.`);
          break;
        case "draft-picked":
          out.push(`${seatName(e.seat)} drafts ${cardName(e.card, s)}.`);
          break;
        case "setup-finished":
          out.push("Setup is done. Play begins.");
          break;
        case "game-over":
          out.push(
            e.winner
              ? `${seatName(e.winner)} wins ${e.reason === "captured-master" ? "by capturing the Master" : e.reason === "reached-temple" ? "by reaching the temple" : "because the other player resigned"}.`
              : "The game is over.",
          );
          break;
      }
    }
    return out;
  }

  const statusLine = $derived.by(() => {
    if (!game) return "";
    const s = game.status;
    if (s.kind === "finished") return s.winner ? `${seatName(s.winner)} wins.` : "Game over.";
    if (s.kind === "setup") {
      if (game.modules.draft && game.modules.draft.order.length) return `${seatName(game.modules.draft.order[0] as Seat)}: pick a card for your hand.`;
      const who = s.waitingFor.filter((x) => !isComputer(x));
      return who.length ? `${seatName(who[0] as Seat)}: click one of your Students to secretly make it your Ninja.` : "Waiting for the computer.";
    }
    return `${seatName(s.toMove)} to move${isComputer(s.toMove) ? " (computer)" : ""}.`;
  });

  const spare = $derived(view?.spare ? view.cards[view.spare] : undefined);
  const passes = $derived(legal.filter((a) => a.type === "pass"));
</script>

<main>
  <header>
    <h1>{appConfig.displayName}</h1>
    <p class="subtitle">Placeholder board for testing the rules. Art and animation come later.</p>
  </header>

  {#if !game}
    <section class="setup" aria-label="Match options">
      <fieldset>
        <legend>Board</legend>
        <label><input type="radio" name="board" checked={boardChoice === "classic"} onchange={() => chooseBoard("classic")} /> Classic 5 by 5</label>
        <label><input type="radio" name="board" checked={boardChoice === "hexitama"} onchange={() => chooseBoard("hexitama")} /> Hexitama hex board</label>
      </fieldset>

      <fieldset>
        <legend>Cards</legend>
        {#each setsForBoard as id (id)}
          <label><input type="checkbox" checked={cardSets.includes(id)} onchange={() => (cardSets = toggle(cardSets, id))} /> {CARD_SETS[id].name} ({CARD_SETS[id].cards.length})</label>
        {/each}
      </fieldset>

      <fieldset>
        <legend>Rules</legend>
        {#each MODULE_ORDER as id (id)}
          <label title={RULE_MODULES[id].description}>
            <input type="checkbox" checked={modules.includes(id)} onchange={() => (modules = toggle(modules, id))} />
            {RULE_MODULES[id].name}
            <span class="hint">{RULE_MODULES[id].description}</span>
          </label>
        {/each}
      </fieldset>

      <fieldset>
        <legend>Players</legend>
        <label><input type="radio" name="opponent" checked={opponent === "computer"} onchange={() => (opponent = "computer")} /> Against the computer</label>
        <label><input type="radio" name="opponent" checked={opponent === "local"} onchange={() => (opponent = "local")} /> Two players on this device</label>
        {#if opponent === "computer"}
          <label>
            Computer plays
            <select bind:value={computerSeat}>
              <option value="blue">Blue (top)</option>
              <option value="red">Red (bottom)</option>
            </select>
          </label>
        {/if}
      </fieldset>

      {#if configProblems.length}
        <p class="problem">{configProblems[0]}</p>
      {/if}
      <button class="primary" type="button" disabled={configProblems.length > 0} onclick={start}>Flip the coin and start</button>
    </section>
  {:else if view}
    <section class="table">
      <div class="status" aria-live="polite">
        <strong>{statusLine}</strong>
        {#if message}<span class="message">{message}</span>{/if}
      </div>

      <div class="hand blue-side">
        <span class="seat-label blue">Blue</span>
        {#each view.hands.blue as id (id)}
          {@const card = view.cards[id]}
          {#if card}
            <Card {card} flipped selected={selectedCard === id} highlighted={!!pendingCards?.some((m) => m.card === id)} onclick={() => onCard(id, "blue")} />
          {/if}
        {/each}
        {#each view.modules.knowledge?.reserve.blue ?? [] as id (id)}
          {@const card = view.cards[id]}
          {#if card}<Card {card} flipped dimmed={takeCard !== id} selected={takeCard === id} note="Reserve" onclick={() => onCard(id, "reserve")} />{/if}
        {/each}
      </div>

      <div class="middle">
        <Board
          state={view}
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
              <span class="label">Waiting card</span>
              <Card card={spare} flipped={actor === "blue"} selected={choices.length > 1 && (takeCard ?? view.spare) === view.spare} note={choices.length > 1 ? "Click a reserve card to take it instead" : undefined} onclick={() => onCard(view.spare as string, "spare")} />
            </div>
          {/if}
          {#if view.modules.draft?.pool.length && game.status.kind === "setup"}
            <div class="draft">
              <span class="label">Draft</span>
              {#each view.modules.draft.pool as id (id)}
                {@const card = view.cards[id]}
                {#if card}<Card {card} onclick={() => onCard(id, "draft")} />{/if}
              {/each}
            </div>
          {/if}
          <div class="controls">
            {#if canReveal && humanTurn}
              <label class="toggle"><input type="checkbox" bind:checked={revealMode} onchange={() => (selectedFrom = null)} /> Reveal my Ninja (shuriken move)</label>
            {/if}
            {#each passes as p, i (i)}
              {#if p.type === "pass"}
                <button type="button" onclick={() => actor && act(actor, withTake(p))}>No move: pass with {view.cards[p.card]?.name}</button>
              {/if}
            {/each}
            {#if pendingSpirit || pendingCards || selectedFrom}
              <button type="button" onclick={clearSelection}>Cancel</button>
            {/if}
            {#if game.status.kind !== "finished" && actor && humanTurn}
              <button type="button" class="quiet" onclick={() => actor && act(actor, { type: "resign" })}>Resign</button>
            {/if}
            <button type="button" class="quiet" onclick={() => (game = null)}>New game</button>
          </div>
          <ol class="log" aria-label="Game log">
            {#each log.slice(-12) as line, i (i)}<li>{line}</li>{/each}
          </ol>
          <p class="cards-left">Cards left in the deck: {view.deckSize}</p>
          <p class="legend">
            On cards: a dot means only onto an empty square, a cross means only to capture, a star is the Ninja's shuriken
            square, and teal squares move the Wind Spirit.
          </p>
        </aside>
      </div>

      <div class="hand red-side">
        <span class="seat-label red">Red</span>
        {#each view.hands.red as id (id)}
          {@const card = view.cards[id]}
          {#if card}
            <Card {card} selected={selectedCard === id} highlighted={!!pendingCards?.some((m) => m.card === id)} onclick={() => onCard(id, "red")} />
          {/if}
        {/each}
        {#each view.modules.knowledge?.reserve.red ?? [] as id (id)}
          {@const card = view.cards[id]}
          {#if card}<Card {card} dimmed={takeCard !== id} selected={takeCard === id} note="Reserve" onclick={() => onCard(id, "reserve")} />{/if}
        {/each}
      </div>
    </section>
  {/if}
</main>

<style>
  main {
    max-width: 68rem;
    margin: 0 auto;
    padding: 1.25rem;
  }
  header h1 {
    margin: 0;
    font-size: 2rem;
    letter-spacing: 0.03em;
  }
  .subtitle {
    margin: 0.2rem 0 1rem;
    color: var(--muted);
  }
  .setup {
    display: grid;
    gap: 1rem;
    max-width: 40rem;
  }
  fieldset {
    border: 2px solid var(--line);
    border-radius: 0.6rem;
    padding: 0.6rem 0.9rem;
    display: grid;
    gap: 0.35rem;
    background: var(--paper);
  }
  legend {
    font-weight: 600;
    padding: 0 0.3rem;
  }
  .hint {
    display: block;
    margin-left: 1.6rem;
    font-size: 0.8rem;
    color: var(--muted);
  }
  .problem,
  .message {
    color: var(--red);
  }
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
  .legend {
    margin: 0;
    font-size: 0.8rem;
    color: var(--muted);
    max-width: 22rem;
  }
  .cards-left {
    margin: 0;
    font-size: 0.8rem;
    color: var(--muted);
  }
</style>
