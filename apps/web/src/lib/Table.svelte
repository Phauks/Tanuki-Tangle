<script lang="ts">
  /**
   * The table: board, hands, the waiting card and the controls, with the
   * player's selection (card, piece, target, Wind Spirit square).
   *
   * It doesn't decide what happens to a move. The driver around it does: Game
   * plays it on this device, OnlineGame sends it to the match server.
   */
  import Toggle from "./ui/Toggle.svelte";
  import IconButton from "./ui/IconButton.svelte";
  import { terrainMarks } from "./terrain-marks";
  import { assistMoves, hillsOf, legalActions, takeChoices, templesOf, viewFor } from "@game/rules";
  import type { Action, AssistOutcome, CardId, CellId, GameState, Seat } from "@game/rules";
  import { assist } from "./assist.svelte";
  import { Tabs } from "bits-ui";
  import { SvelteSet } from "svelte/reactivity";
  import { fly } from "svelte/transition";
  import { untrack, type Snippet } from "svelte";
  import type { Flip } from "gsap/Flip";
  import Card from "./Card.svelte";
  import CardKey from "./CardKey.svelte";
  import { cardName, formatClock, languageCode, t, tDynamic } from "./i18n/index.svelte";
  import PlayerBar from "./review/PlayerBar.svelte";
  import { session } from "./session.svelte";
  import { sound } from "./sound";
  import { captureCards, playCards } from "./scene/card-flip";
  import SceneBoard from "./scene/SceneBoard.svelte";
  import { motionAllowed, sceneSettings } from "./scene/settings.svelte";
  import { showSeats, type PlayerColor } from "./seat-colors.svelte";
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
    /** The seat drawn at the bottom of the screen: the player's own side. */
    bottomSeat?: Seat;
    /** The colour of the player across the table (never the player's own). */
    opponentColor?: PlayerColor;
    /** A Chat tab's content (online games); no Chat tab without it. */
    chat?: Snippet;
    /** Chat lines not seen yet, counted on the Chat tab. */
    chatUnread?: number;
    /** Told whether the Chat tab is the one showing. */
    onchatshown?: (shown: boolean) => void;
    /**
     * Goes back to a position the player is looking back at (one of the `game`
     * states this table was given). Leave out when going back isn't allowed now.
     */
    onrewind?: (game: GameState) => void;
  }

  let { game: liveGame, view: liveView, viewer, actor, canAct: liveCanAct, resignAs, statusLine, notice = "", log, onact, controls, aside, bottomSeat = "red", opponentColor, chat, chatUnread = 0, onchatshown, onrewind }: Props = $props();
  const topSeat = $derived<Seat>(bottomSeat === "red" ? "blue" : "red");
  // Each player's picked colour: "mine" at the bottom, "theirs" across the table.
  $effect.pre(() => showSeats(bottomSeat, opponentColor));

  /*
   * Looking back: every state the table has shown is kept with how many log
   * lines it had, so clicking a log line shows the board as it was then.
   * Nothing can be played while looking back.
   */
  interface Snapshot {
    game: GameState;
    view: GameState;
    logEnd: number;
    /** When this state arrived (ms). Null for the first one, which may be a game joined part way. */
    at: number | null;
  }
  let snapshots = $state.raw<Snapshot[]>([]);
  let reviewing = $state<number | null>(null);
  $effect.pre(() => {
    const g = liveGame;
    const v = liveView;
    const end = log.length;
    untrack(() => {
      if (end < (snapshots[snapshots.length - 1]?.logEnd ?? 0)) {
        // The log got shorter: a move was taken back, so forget the states after it.
        snapshots = snapshots.filter((snap) => snap.logEnd < end);
        reviewing = null;
      }
      const last = snapshots[snapshots.length - 1];
      if (last && last.game === g) snapshots = [...snapshots.slice(0, -1), { ...last, view: v, logEnd: end }];
      else snapshots = [...snapshots, { game: g, view: v, logEnd: end, at: last ? Date.now() : null }];
    });
  });
  const shown = $derived(reviewing === null ? null : (snapshots[reviewing] ?? null));
  const game = $derived(shown ? shown.game : liveGame);
  const view = $derived(shown ? shown.view : liveView);
  const canAct = $derived(liveCanAct && !shown);
  /** The snapshot a log line belongs to: the first state that had that line. */
  function snapshotOfLine(line: number): number {
    const i = snapshots.findIndex((s) => s.logEnd > line);
    return i < 0 ? snapshots.length - 1 : i;
  }
  function lookBack(line: number) {
    const i = snapshotOfLine(line);
    clearSelection();
    reviewing = i >= snapshots.length - 1 ? null : i;
  }
  function backToGame() {
    reviewing = null;
  }
  function rewind() {
    const target = shown?.game;
    reviewing = null;
    if (target) onrewind?.(target);
  }
  /** The log lines of the state being looked at, to mark them in the log. */
  const shownLogEnd = $derived(shown ? shown.logEnd : log.length);

  // The History tab's player: the same controls as the replay, stepping through the states seen so far.
  const historyTotal = $derived(Math.max(0, snapshots.length - 1));
  const historyStep = $derived(reviewing ?? historyTotal);
  let historyPlaying = $state(false);
  const HISTORY_SPEEDS = [0.5, 1, 2, 4];
  let historySpeed = $state(1);
  function historySeek(step: number) {
    const target = Math.max(0, Math.min(historyTotal, step));
    clearSelection();
    reviewing = target >= historyTotal ? null : target;
  }
  function historyToggle() {
    if (historyPlaying) {
      historyPlaying = false;
      return;
    }
    if (reviewing === null) historySeek(0);
    historyPlaying = true;
  }
  $effect(() => {
    if (!historyPlaying) return;
    if (reviewing === null) {
      historyPlaying = false;
      return;
    }
    const timer = setTimeout(() => historySeek(historyStep + 1), 1100 / historySpeed);
    return () => clearTimeout(timer);
  });
  /** A log line's time, on the first line of each move only. */
  function lineTime(line: number): number | null {
    const i = snapshotOfLine(line);
    const snap = snapshots[i];
    if (!snap || snap.at === null) return null;
    const start = snapshots[i - 1]?.logEnd ?? 0;
    return line === start ? snap.at : null;
  }

  type MoveAction = Extract<Action, { type: "move" }>;

  let selectedCard = $state<CardId | null>(null);
  let selectedFrom = $state<CellId | null>(null);
  let pendingSpirit = $state<MoveAction[] | null>(null);
  let pendingCards = $state<MoveAction[] | null>(null);
  /** A card was picked and then a square several pieces can reach with it: which piece moves. */
  let pendingPieces = $state<MoveAction[] | null>(null);
  let takeCard = $state<CardId | null>(null);
  let revealMode = $state(false);
  let hint = $state("");
  let chooser = $state<HTMLElement | null>(null);
  // Put keyboard focus on the first card to pick when the "Which card?" question opens.
  $effect(() => {
    if (pendingCards && chooser) untrack(() => table?.querySelector<HTMLElement>(".hand .card.choosing")?.focus());
  });

  /** The History, Rules and Game drawer on the right: open or closed, remembered between games. */
  const DRAWER_KEY = "game:drawer:v1";
  let drawerOpen = $state(readDrawer());
  function readDrawer(): boolean {
    try {
      return localStorage.getItem(DRAWER_KEY) !== "closed";
    } catch {
      return true;
    }
  }
  function setDrawer(open: boolean) {
    drawerOpen = open;
    try {
      localStorage.setItem(DRAWER_KEY, open ? "open" : "closed");
    } catch {
      // Storage blocked: the choice lasts until the page closes.
    }
  }

  function clearSelection() {
    selectedCard = null;
    previewCard = null;
    selectedFrom = null;
    pendingSpirit = null;
    pendingCards = null;
    pendingPieces = null;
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
  const clickable = $derived(new Set((pendingPieces ?? movesForSelection).map((m) => m.from)));
  /** The cards that can move the piece the player picked, lit up so they can see which card does what. */
  const cardsForPiece = $derived(
    new Set(
      selectedFrom ? moves.filter((m) => m.from === selectedFrom && (!canReveal || !!m.reveal === revealMode)).map((m) => m.card) : [],
    ),
  );
  const hills = $derived(view.modules.hill ? hillsOf(view.board) : []);

  /**
   * Everything on the board, for the Rules tab: each piece kind, temples, hills
   * and every kind of ground. Hovering or focusing one spotlights its cells.
   */
  type BoardThing = {
    id: string;
    label: string;
    cells: Set<CellId>;
    icon: "master" | "student" | "spirit" | "temple" | "hill" | "terrain";
    seat?: Seat;
    terrain?: string;
  };
  const onBoard = $derived.by((): BoardThing[] => {
    const things: BoardThing[] = [];
    // The bottom of the screen is always yours; the other side is the opponent's.
    for (const seat of [bottomSeat, topSeat]) {
      const mine = seat === bottomSeat;
      const of = (role: string) => new Set(view.pieces.filter((p) => p.owner === seat && p.role === role).map((p) => p.cell));
      things.push({ id: `master-${seat}`, label: t(mine ? "onBoard.yourMaster" : "onBoard.theirMaster"), cells: of("master"), icon: "master", seat });
      things.push({ id: `students-${seat}`, label: t(mine ? "onBoard.yourStudents" : "onBoard.theirStudents"), cells: of("student"), icon: "student", seat });
    }
    const spirit = view.pieces.filter((p) => p.role === "spirit").map((p) => p.cell);
    if (spirit.length > 0) things.push({ id: "spirit", label: t("pieces.spiritTitle"), cells: new Set(spirit), icon: "spirit" });
    for (const seat of [bottomSeat, topSeat]) {
      const cells = templesOf(view.board, seat);
      things.push({ id: `temple-${seat}`, label: t(seat === bottomSeat ? "onBoard.yourTemples" : "onBoard.theirTemples", { count: cells.length }), cells: new Set(cells), icon: "temple", seat });
    }
    if (hills.length > 0) things.push({ id: "hills", label: t("onBoard.hills", { count: hills.length }), cells: new Set(hills), icon: "hill" });
    const ground = new Map<string, CellId[]>();
    for (const cell of view.board.cells) if (cell.terrain) ground.set(cell.terrain, [...(ground.get(cell.terrain) ?? []), cell.id]);
    for (const [terrain, cells] of ground)
      things.push({ id: `terrain-${terrain}`, label: tDynamic(`terrain.${terrain}`), cells: new Set(cells), icon: "terrain", terrain });
    return things.filter((thing) => thing.cells.size > 0);
  });
  let spotlight = $state<Set<CellId> | null>(null);
  const marks = $derived(terrainMarks(view));
  /*
   * Looking at a card: clicking any card in a hand shows every square its
   * owner could reach with it now. For the player to move this is the normal
   * selection (and a target can be clicked to play); for anyone else it is
   * only a look, worked out as if it were their turn.
   */
  let previewCard = $state<{ card: CardId; seat: Seat } | null>(null);
  const previewTargets = $derived.by(() => {
    if (!previewCard || game.status.kind !== "playing") return [];
    const { card, seat } = previewCard;
    const asIfTheirTurn = { ...game, status: { kind: "playing" as const, toMove: seat } };
    return legalActions(asIfTheirTurn, seat)
      .filter((a): a is MoveAction => a.type === "move" && a.card === card && !a.reveal)
      .map((m) => m.to);
  });
  const targets = $derived(
    new Set(
      pendingPieces
        ? pendingPieces.map((m) => m.to)
        : selectedFrom
        ? movesForSelection.filter((m) => m.from === selectedFrom).map((m) => m.to)
        : selectedCard
          ? movesForSelection.map((m) => m.to)
          : previewTargets,
    ),
  );
  /** The square under the pointer, while a card is picked: the pieces that could move there light up. */
  let hoverCell = $state<CellId | null>(null);
  const hoverFrom = $derived(
    selectedCard && !selectedFrom && !pendingPieces && hoverCell && targets.has(hoverCell)
      ? new Set(movesForSelection.filter((m) => m.to === hoverCell).map((m) => m.from))
      : null,
  );
  /*
   * Assist: with it on, every move the player could make now is tried, with
   * every reply, on what the player may see. Target squares are marked where
   * the move wins at once, or where every way of getting there lets the other
   * side win next turn; with nothing picked, pieces that can win are marked.
   */
  const assistMarks = $derived(
    assist.on && actor && canAct && game.status.kind === "playing" ? assistMoves(viewFor(game, actor), actor) : [],
  );
  function moveKey(m: Action): string {
    return m.type === "move" ? `${m.card}|${m.from}|${m.to}|${m.spiritTo ?? ""}|${m.take ?? ""}|${m.reveal ? 1 : 0}` : "";
  }
  const outcomeOf = $derived(new Map(assistMarks.map((mark) => [moveKey(mark.action), mark.outcome])));
  function warningWords(outcome: AssistOutcome): string {
    if (outcome.kind === "wins") {
      const seat = seatName(actor === bottomSeat ? topSeat : bottomSeat);
      switch (outcome.reason) {
        case "captured-master":
          return t("assist.wins.captured-master", { seat });
        case "reached-temple":
          return t("assist.wins.reached-temple", { seat });
        case "held-hill":
          return t("assist.wins.held-hill");
        default:
          return t("assist.wins.any");
      }
    }
    const seat = seatName(outcome.by);
    switch (outcome.reason) {
      case "captured-master":
        return t("assist.loses.captured-master", { seat });
      case "reached-temple":
        return t("assist.loses.reached-temple", { seat });
      case "held-hill":
        return t("assist.loses.held-hill", { seat });
      default:
        return t("assist.loses.any", { seat });
    }
  }
  const warnings = $derived.by(() => {
    const map = new Map<CellId, { kind: "wins" | "loses"; label: string }>();
    if (outcomeOf.size === 0) return map;
    const picked = pendingPieces ?? (selectedFrom ? movesForSelection.filter((m) => m.from === selectedFrom) : selectedCard ? movesForSelection : null);
    if (!picked) {
      // Nothing picked yet: mark each piece that has a winning move.
      for (const m of movesForSelection)
        if (outcomeOf.get(moveKey(m))?.kind === "wins") map.set(m.from, { kind: "wins", label: t("assist.pieceWins") });
      return map;
    }
    const byCell = new Map<CellId, MoveAction[]>();
    for (const m of picked) byCell.set(m.to, [...(byCell.get(m.to) ?? []), m]);
    for (const [cell, ways] of byCell) {
      const outcomes = ways.map((m) => outcomeOf.get(moveKey(m)));
      const win = outcomes.find((o) => o?.kind === "wins");
      if (win) map.set(cell, { kind: "wins", label: warningWords(win) });
      else if (outcomes.every((o) => o?.kind === "loses")) map.set(cell, { kind: "loses", label: warningWords(outcomes[0]!) });
    }
    return map;
  });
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
    if (pendingPieces) {
      const options = pendingPieces.filter((m) => m.from === cell);
      if (options.length) {
        pendingPieces = null;
        finishMove(options);
      }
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
        return;
      }
      finishMove(options);
      return;
    }
    if (selectedCard && !selectedFrom && targets.has(cell)) {
      const options = movesForSelection.filter((m) => m.to === cell);
      const froms = new Set(options.map((m) => m.from));
      if (froms.size > 1) {
        pendingPieces = options;
        return;
      }
      finishMove(options);
      return;
    }
    // A card is picked and the player clicks one of their own pieces instead: pick the piece, drop the card.
    if (selectedCard && moves.some((m) => m.from === cell)) {
      selectedCard = null;
      selectedFrom = cell;
      sound.play("select");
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
    const isSeat = owner === "red" || owner === "blue";
    if (isSeat && !pendingCards && (owner !== actor || !canAct)) {
      // Not this player's move with this card: just show where it reaches.
      previewCard = previewCard?.card === card ? null : { card, seat: owner };
      // One card at a time, whichever side it is on.
      if (previewCard) {
        selectedCard = null;
        selectedFrom = null;
      }
      return;
    }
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
    previewCard = null;
    // Keep the picked piece only if the new card can move it.
    if (selectedCard && selectedFrom && !moves.some((m) => m.from === selectedFrom && m.card === selectedCard)) selectedFrom = null;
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
  /** Worn-out cards: plays left on a card in play, for the marks drawn on it. */
  function wearOf(id: CardId): { left: number; limit: number } | undefined {
    const wear = view.modules.wear;
    if (!wear) return undefined;
    return { left: Math.max(0, wear.limit - (wear.uses[id] ?? 0)), limit: wear.limit };
  }
  /** The waiting card goes to whoever moves now, once they have played. */
  const spareNote = $derived(choices.length > 1 ? t("game.takeReserveHint") : undefined);
  /** Who takes the waiting card next: shown by an arrow in their colour pointing at their hand. */
  const nextTaker = $derived(game.status.kind === "playing" ? game.status.toMove : null);

  let tab = $state("history");
  $effect(() => onchatshown?.(tab === "chat"));

  /** Cards the player has turned around, to see them the way the other side sees them. */
  const turned = new SvelteSet<CardId>();
  function toggleTurn(id: CardId) {
    if (turned.has(id)) turned.delete(id);
    else turned.add(id);
  }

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

{#snippet hand(seat: Seat, place: "top" | "bottom")}
  <div class="hand {place}" aria-label={t("game.handOf", { seat: seatName(seat) })}>
    {#each view.hands[seat] as id (id)}
      {@const card = view.cards[id]}
      {#if card}
        <div class="card-slot" class:turn-low={place === "top"}>
          <Card {card} {seat} wear={wearOf(id)} looking={turned.has(id)} flipped={(place === "top") !== turned.has(id)} selected={selectedCard === id || previewCard?.card === id} highlighted={!pendingCards && cardsForPiece.has(id)} choosing={!!pendingCards?.some((m) => m.card === id)} dimmed={!!pendingCards && !pendingCards.some((m) => m.card === id)} onclick={() => onCard(id, seat)} />
          <button type="button" class="turn" aria-pressed={turned.has(id)} aria-label={t("game.turnCard", { card: cardName(card) })} title={t("game.turnCard", { card: cardName(card) })} onclick={() => toggleTurn(id)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.3-5.7" /><path d="M20 4v4h-4" /></svg>
          </button>
        </div>
      {/if}
    {/each}
    {#each view.modules.knowledge?.reserve[seat] ?? [] as id (id)}
      {@const card = view.cards[id]}
      {#if card}
        <div class="card-slot" class:turn-low={place === "top"}>
          <Card {card} {seat} wear={wearOf(id)} compact looking={turned.has(id)} flipped={(place === "top") !== turned.has(id)} dimmed={takeCard !== id} selected={takeCard === id} note={t("game.reserve")} onclick={() => onCard(id, "reserve")} />
          <button type="button" class="turn" aria-pressed={turned.has(id)} aria-label={t("game.turnCard", { card: cardName(card) })} title={t("game.turnCard", { card: cardName(card) })} onclick={() => toggleTurn(id)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.3-5.7" /><path d="M20 4v4h-4" /></svg>
          </button>
        </div>
      {/if}
    {/each}
  </div>
{/snippet}

{#snippet status()}
  {#if shown}
    <div class="status reviewing" class:two={!!onrewind} aria-live="polite" title={t("game.lookingBackHint")}>
      <strong class="status-line">{t("game.lookingBack")}</strong>
      {#if onrewind}
        <button type="button" class="status-action" onclick={rewind}>{t("undo.rewind")}</button>
      {/if}
      <button type="button" class="status-action" onclick={backToGame}>{t("game.backToGame")}</button>
    </div>
  {:else}
    <!-- One line, always: a hint or notice takes the line's place for a moment, then the status returns. -->
    {@const line = notice || hint || statusLine}
    <div class="status" aria-live="polite" title={line}>
      <strong class="status-line" class:message={!!(notice || hint)}>{line}</strong>
    </div>
  {/if}
{/snippet}

{#snippet info()}
{#if view.modules.hill}
    {@const hill = view.modules.hill}
    <div class="hill-meter" role="group" aria-label={t("game.hillTitle")}>
      <span class="label">
        <svg class="hill-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 19 9 8l4 6 3-4 6 9Z" /></svg>
        {t("game.hillTitle")}
      </span>
      {#each [topSeat, bottomSeat] as seat (seat)}
        {@const held = hill.held[seat] ?? 0}
        <div class="hill-row {seat}">
          <span class="hill-seat">{seatName(seat)}</span>
          <span class="pips" aria-hidden="true">
            {#each Array.from({ length: hill.needed }, (_, i) => i) as i (i)}<span class="pip" class:held={i < held}></span>{/each}
          </span>
          <span class="hill-left">
            {held >= hill.needed ? t("game.hillWon") : held > 0 ? t("game.hillToGo", { count: hill.needed - held, held, needed: hill.needed }) : t("game.hillNone", { needed: hill.needed })}
          </span>
        </div>
      {/each}
    </div>
  {/if}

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
      <div class="toggle"><Toggle label={t("game.revealNinja")} bind:checked={revealMode} onchange={() => (selectedFrom = null)} /></div>
    {/if}
    {#each passes as p, i (i)}
      {#if p.type === "pass"}
        <button type="button" disabled={!canAct} onclick={() => actor && act(actor, withTake(p))}>{t("game.passWith", { card: cardName(view.cards[p.card]) })}</button>
      {/if}
    {/each}
    {#if pendingSpirit || pendingCards || pendingPieces || selectedFrom || selectedCard}
      <button type="button" onclick={clearSelection}>{t("game.cancel")}</button>
    {/if}
    {@render controls?.()}
  </div>
{/snippet}

<section class="table" class:drawer-open={drawerOpen} bind:this={table} style:--table-room="{boardMaxHeight}px">
  <div class="board-area">
    <SceneBoard
      board={view.board}
      upsideDown={bottomSeat === "blue"}
      choices={pendingPieces ? new Set(pendingPieces.map((m) => m.from)) : (hoverFrom ?? undefined)}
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
      {marks}
      {spotlight}
      {warnings}
      oncell={onCell}
      onhover={(cell) => (hoverCell = cell)}
      inBackdrop
    />
  </div>

  <div class="rail" aria-label={t("game.cardsInPlay")} in:slideIn|global={60}>
    {@render hand(topSeat, "top")}

    <div class="middle">
      {@render status()}
      <div class="middle-row">
    {#if spare && view.spare}
          {@const spareId = view.spare}
          <div class="waiting" data-next={nextTaker} data-toward={nextTaker ? (nextTaker === bottomSeat ? "bottom" : "top") : undefined}>
            <div class="card-slot" class:turn-low={actor === topSeat}>
              {#if nextTaker}<span class="visually-hidden">{t("game.takesNext", { seat: seatName(nextTaker) })}</span>{/if}
              <Card
                card={spare}
                seat={nextTaker ?? "waiting"}
                wear={wearOf(spareId)}
                pointer={nextTaker ? (nextTaker === bottomSeat ? "down" : "up") : undefined}
                looking={turned.has(spareId)}
                flipped={(actor === topSeat) !== turned.has(spareId)}
                selected={choices.length > 1 && (takeCard ?? spareId) === spareId}
                note={spareNote}
                onclick={() => onCard(spareId, "spare")}
              />
              <button type="button" class="turn" aria-pressed={turned.has(spareId)} aria-label={t("game.turnCard", { card: cardName(spare) })} title={t("game.turnCard", { card: cardName(spare) })} onclick={() => toggleTurn(spareId)}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.3-5.7" /><path d="M20 4v4h-4" /></svg>
              </button>
            </div>
          </div>
        {/if}
        <div class="side-info">
          {#if pendingCards || pendingPieces}
            <div class="chooser" bind:this={chooser} role="group" aria-labelledby="chooser-title">
              <strong id="chooser-title">{pendingCards ? t("game.chooseCardTitle") : t("game.choosePieceTitle")}</strong>
              <span class="chooser-hint">{pendingCards ? t("game.chooseCardHint") : t("game.choosePieceHint")}</span>
            </div>
          {/if}
          {@render info()}
        </div>
      </div>
    </div>

    {@render hand(bottomSeat, "bottom")}
  </div>

  {#if drawerOpen}
  <div class="panel drawer" in:slideIn|global={160}>
    <div class="drawer-head">
      <IconButton icon="close" label={t("game.hidePanel")} onclick={() => setDrawer(false)} />
    </div>
    <Tabs.Root bind:value={tab} class="tabs">
      <Tabs.List class="tab-list" aria-label={t("game.panels")}>
        <Tabs.Trigger value="history" class="tab">{t("game.tabHistory")}</Tabs.Trigger>
        {#if chat}
          <Tabs.Trigger value="chat" class="tab">
            {t("online.chat.tab")}
            {#if chatUnread > 0}
              <span class="unread" aria-hidden="true">{chatUnread}</span>
              <span class="visually-hidden">{t("online.chat.unread", { count: chatUnread })}</span>
            {/if}
          </Tabs.Trigger>
        {/if}
        <Tabs.Trigger value="rules" class="tab">{t("game.tabRules")}</Tabs.Trigger>
        <Tabs.Trigger value="game" class="tab">{t("game.tabGame")}</Tabs.Trigger>
      </Tabs.List>
      <Tabs.Content value="history" class="tab-content">
        <div class="history-player">
          <PlayerBar
            compact
            step={historyStep}
            total={historyTotal}
            playing={historyPlaying}
            speed={historySpeed}
            onseek={historySeek}
            ontoggle={historyToggle}
            onspeed={() => (historySpeed = HISTORY_SPEEDS[(HISTORY_SPEEDS.indexOf(historySpeed) + 1) % HISTORY_SPEEDS.length] as number)}
          />
        </div>
        <ol class="log" aria-label={t("game.log")} bind:this={logList}>
          {#each log as line, i (i)}
            {@const at = lineTime(i)}
            <li class:later={i >= shownLogEnd} class:current={i === shownLogEnd - 1}>
              <button type="button" class="log-line" aria-current={i === shownLogEnd - 1 ? "step" : undefined} onclick={() => lookBack(i)}>
                <span>{line}</span>
                {#if at !== null}<time class="log-time" datetime={new Date(at).toISOString()}>{formatClock(at)}</time>{/if}
              </button>
            </li>
          {/each}
        </ol>
      </Tabs.Content>
      {#if chat}
        <Tabs.Content value="chat" class="tab-content">
          {@render chat()}
        </Tabs.Content>
      {/if}
      <Tabs.Content value="rules" class="tab-content">
        <h3 class="rules-heading">{t("win.title")}</h3>
        <ul class="win-list">
          <li>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 18h16l-2-10-4 4-2-6-2 6-4-4Z" /><path d="M5 5l14 14" /></svg>
            <span><strong>{t("win.captureMaster")}</strong> {t("win.captureMasterHint")}</span>
          </li>
          <li>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8h18M5 5h14M7 8v12M17 8v12" /></svg>
            <span><strong>{t("win.reachTemple")}</strong> {templesOf(view.board, topSeat).length > 1 ? t("win.reachTemplesHint") : t("win.reachTempleHint")}</span>
          </li>
          {#if view.modules.hill}
            <li>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 19 9 8l4 6 3-4 6 9Z" /></svg>
              <span><strong>{t("win.holdHill")}</strong> {t("win.holdHillHint", { count: view.modules.hill.needed })}</span>
            </li>
          {/if}
          <li>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 21V4M6 4h11l-3 4 3 4H6" /></svg>
            <span><strong>{t("win.resign")}</strong> {t("win.resignHint")}</span>
          </li>
        </ul>
        <h3 class="rules-heading">{t("onBoard.title")}</h3>
        <p class="small on-board-hint">{t("onBoard.hint")}</p>
        <ul class="on-board">
          {#each onBoard as thing (thing.id)}
            <li>
              <button
                type="button"
                class="thing"
                aria-pressed={spotlight === thing.cells}
                onpointerenter={() => (spotlight = thing.cells)}
                onpointerleave={() => spotlight === thing.cells && (spotlight = null)}
                onfocus={() => (spotlight = thing.cells)}
                onblur={() => spotlight === thing.cells && (spotlight = null)}
                onclick={() => (spotlight = spotlight === thing.cells ? null : thing.cells)}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true" class="thing-icon {thing.icon}" style:--thing-color={thing.seat ? `var(--${thing.seat})` : thing.terrain ? `var(--terrain-${thing.terrain})` : undefined}>
                  {#if thing.icon === "master"}
                    <circle cx="12" cy="12" r="10" class="fill" /><path d="M6 15V9l3 3 3-5 3 5 3-3v6Z" class="mark" />
                  {:else if thing.icon === "student"}
                    <circle cx="12" cy="12" r="7" class="fill" />
                  {:else if thing.icon === "spirit"}
                    <circle cx="12" cy="12" r="9" class="fill spirit" /><path d="M12 12m-1 0a2 2 0 1 1 3 2a4.5 4.5 0 1 1-7-4.5" class="mark" />
                  {:else if thing.icon === "temple"}
                    <path d="M3 8h18M5 5h14M7 8v12M17 8v12" class="line" />
                  {:else if thing.icon === "hill"}
                    <path d="M2 19 9 8l4 6 3-4 6 9Z" class="fill hill" />
                  {:else}
                    <rect x="3" y="3" width="18" height="18" rx="3" class="fill" />
                  {/if}
                </svg>
                <span>{thing.label}</span>
                <span class="count">{thing.cells.size}</span>
              </button>
            </li>
          {/each}
        </ul>
        <h3 class="rules-heading">{t("key.title")}</h3>
        <CardKey cards={Object.values(view.cards).filter((c) => c !== undefined)} seat={bottomSeat === "blue" ? "blue" : "red"} />
      </Tabs.Content>
      <Tabs.Content value="game" class="tab-content">
        {@render aside?.()}
        {#if view.modules.wear}
          <p class="small">{t("game.wearSummary", { count: view.modules.wear.limit })}</p>
          {#if view.modules.wear.worn.length}
            <p class="small">
              {t("game.wornPile", {
                cards: new Intl.ListFormat(languageCode()).format(view.modules.wear.worn.map((id) => cardName(view.cards[id]))),
              })}
            </p>
          {/if}
          <p class="small">{t("game.wearPileLeft", { count: view.deckSize })}</p>
        {/if}
      </Tabs.Content>
    </Tabs.Root>
  </div>
  {:else}
    <button type="button" class="drawer-tab" aria-label={t("game.showPanel")} title={t("game.showPanel")} onclick={() => setDrawer(true)}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
      <span class="drawer-tab-words">{t("game.panelWords")}</span>
      {#if chatUnread > 0}<span class="unread">{chatUnread}</span>{/if}
    </button>
  {/if}
</section>

<svelte:window onresize={measure} onkeydown={(e) => e.key === "Escape" && shown && backToGame()} />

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
      "status status status"
      "top top waiting"
      "board board board"
      "bottom bottom side"
      "panel panel panel";
    align-items: start;
  }
  /* Narrow screens place the middle of the card area straight into the table's grid. */
  .middle,
  .middle-row {
    display: contents;
  }
  .table > .rail .status {
    grid-area: status;
  }
  .side-info {
    grid-area: side;
    display: grid;
    align-content: start;
    gap: var(--space-2);
    min-width: 0;
  }
  .board-area {
    grid-area: board;
    position: relative;
    display: flex;
    justify-content: center;
    min-width: 0;
  }
  /* "Which card?" / "Which piece?": asked beside the cards, never over the board. */
  .chooser {
    display: grid;
    gap: var(--space-1);
    padding: var(--space-2) var(--space-3);
    border: var(--keyline) solid var(--accent);
    border-radius: var(--radius);
    background: var(--highlight);
  }
  .chooser strong {
    font-size: var(--text-status);
  }
  .chooser-hint {
    font-size: var(--text-small);
    color: var(--muted);
  }
  .rail {
    display: contents;
  }
  .hand {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-2);
  }
  .hand.top {
    grid-area: top;
  }
  .hand.bottom {
    grid-area: bottom;
  }
  .waiting {
    grid-area: waiting;
    display: grid;
  }
  .table :global(.card) {
    min-width: 0;
  }
  .card-slot {
    position: relative;
    display: flex;
    min-width: 0;
  }
  .card-slot :global(.card) {
    flex: 1 1 auto;
  }
  /*
   * Who takes the waiting card next: the name band in their colour with an
   * arrow pointing at their hand, and the card's border on that side
   * in the same colour.
   */
  .waiting[data-toward="bottom"] :global(.card) {
    border-bottom-width: calc(3 * var(--keyline));
  }
  .waiting[data-toward="top"] :global(.card) {
    border-top-width: calc(3 * var(--keyline));
  }
  .waiting[data-next="red"] :global(.card) {
    border-color: var(--red);
  }
  .waiting[data-next="blue"] :global(.card) {
    border-color: var(--blue);
  }
  .rules-heading {
    margin: 0 0 var(--space-2);
    font-size: var(--text-small);
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--muted);
  }
  .win-list {
    display: grid;
    gap: var(--space-2);
    margin: 0 0 var(--space-4);
    padding: 0;
    list-style: none;
    font-size: var(--text-small);
    line-height: 1.35;
  }
  .win-list li {
    display: grid;
    grid-template-columns: calc(0.7 * var(--tap-size)) 1fr;
    gap: var(--space-2);
    align-items: start;
  }
  .win-list svg {
    width: 100%;
    fill: none;
    stroke: var(--ink);
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .on-board-hint {
    margin: 0 0 var(--space-2);
  }
  .on-board {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(calc(0.6 * var(--measure-narrow)), 1fr));
    gap: var(--space-1);
    margin: 0 0 var(--space-4);
    padding: 0;
    list-style: none;
    font-size: var(--text-small);
  }
  .thing {
    width: 100%;
    display: grid;
    grid-template-columns: calc(0.7 * var(--tap-size)) 1fr auto;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-1) var(--space-2);
    border: var(--keyline) solid var(--line);
    border-radius: var(--radius);
    background: var(--surface);
    text-align: left;
    font: inherit;
    cursor: default;
  }
  .thing:hover,
  .thing:focus-visible,
  .thing[aria-pressed="true"] {
    border-color: var(--accent);
    background: var(--highlight);
  }
  .thing .count {
    color: var(--muted);
  }
  .thing-icon {
    width: 100%;
  }
  .thing-icon .fill {
    fill: var(--thing-color, var(--muted));
    stroke: var(--ink);
    stroke-width: 1.5;
  }
  .thing-icon .fill.spirit {
    fill: var(--terrain-water);
  }
  .thing-icon .fill.hill {
    fill: var(--terrain-grass);
    stroke-linejoin: round;
  }
  .thing-icon .mark {
    fill: none;
    stroke: var(--paper-light);
    stroke-width: 1.6;
    stroke-linejoin: round;
  }
  .thing-icon .spirit + .mark {
    stroke: var(--ink);
  }
  .thing-icon .line {
    fill: none;
    stroke: var(--thing-color, var(--ink));
    stroke-width: 2.2;
    stroke-linecap: round;
  }
  .hill-meter {
    display: grid;
    gap: var(--space-1);
    padding: var(--space-2) var(--space-3);
    border: var(--keyline) solid var(--ink);
    border-radius: var(--radius);
    background: var(--surface);
    font-size: var(--text-small);
  }
  .hill-meter .label {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    font-weight: 700;
  }
  .hill-icon {
    width: 1.2em;
    height: 1.2em;
    fill: var(--terrain-grass, var(--muted));
    stroke: var(--ink);
    stroke-width: 1.5;
    stroke-linejoin: round;
  }
  .hill-row {
    display: grid;
    grid-template-columns: minmax(3.5rem, auto) auto 1fr;
    align-items: center;
    gap: var(--space-2);
  }
  .hill-seat {
    font-weight: 600;
  }
  .pips {
    display: flex;
    gap: var(--space-1);
  }
  .pip {
    width: calc(0.4 * var(--tap-size));
    height: calc(0.4 * var(--tap-size));
    border: var(--keyline) solid var(--ink);
    border-radius: 50%;
    background: var(--surface-sunken);
  }
  .hill-row.red .pip.held {
    background: var(--red);
  }
  .hill-row.blue .pip.held {
    background: var(--blue);
  }
  .hill-left {
    color: var(--muted);
  }
  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  /* The small round button on a card's name band that turns the card around. */
  /* The turn button sits at the end of the card's name band as dealt, top or bottom; the name keeps clear of it. */
  .card-slot :global(.card .name) {
    padding-left: var(--space-1);
    padding-right: calc(0.6 * var(--tap-size) + var(--space-1));
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .turn {
    position: absolute;
    top: calc(0.5 * var(--space-1));
    right: var(--space-1);
    width: calc(0.6 * var(--tap-size));
    height: calc(0.6 * var(--tap-size));
    padding: 0;
    display: grid;
    place-items: center;
    border-radius: 50%;
    border: var(--keyline) solid var(--ink);
    background: var(--surface);
  }
  /* The button stays put when the card turns, so it is in the same place to turn it back. */
  .turn-low .turn {
    top: auto;
    bottom: calc(0.5 * var(--space-1));
  }
  .turn svg {
    width: 70%;
    height: 70%;
    fill: none;
    stroke: var(--ink);
    stroke-width: 2.4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .turn[aria-pressed="true"] {
    background: var(--tab-active-bg);
  }
  .turn[aria-pressed="true"] svg {
    stroke: var(--tab-active-fg);
  }
  .panel {
    grid-area: panel;
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    min-width: 0;
  }

  /* The drawer's handle while it is closed: a tall tab on the right edge. */
  .drawer-tab {
    grid-area: panel;
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-2);
    min-height: var(--tap-size);
    border: var(--keyline) solid var(--ink);
    border-radius: var(--radius);
    background: var(--surface);
    box-shadow: var(--shadow-print);
    font-weight: 700;
  }
  .drawer-tab svg {
    width: 1.2em;
    height: 1.2em;
    fill: none;
    stroke: var(--ink);
    stroke-width: 2.4;
    stroke-linecap: round;
    stroke-linejoin: round;
    rotate: 90deg;
  }
  .drawer-tab .unread {
    position: absolute;
    top: calc(-1 * var(--space-2));
    right: calc(-1 * var(--space-2));
  }
  .drawer-head {
    display: none;
  }

  @media (min-width: 60rem) and (min-aspect-ratio: 5/4) {
    /*
     * Board | cards | drawer. Each player's cards sit side by side in their own
     * band (theirs on top, yours below) with the waiting card, the status and
     * any question between them. The drawer (History, Rules, Game) opens and
     * closes; closed, the board takes its room.
     */
    .table {
      grid-template-columns: auto var(--hands-width) minmax(var(--drawer-tab-width), 1fr);
      grid-template-areas: "board rail panel";
      column-gap: var(--space-5);
      --card-grid-size: var(--card-grid-size-wide);
      --board-max-h: var(--table-room);
      --board-max-w: calc(100vw - var(--hands-width) - var(--drawer-tab-width) - 4 * var(--space-5));
    }
    .table.drawer-open {
      grid-template-columns: auto var(--hands-width) minmax(var(--drawer-width), 1fr);
      --board-max-w: calc(100vw - var(--hands-width) - var(--drawer-width) - 4 * var(--space-5));
    }
    .board-area {
      justify-content: flex-start;
    }
    /* The card area is exactly as tall as the board's room; the cards' move grids shrink to fit. */
    .rail {
      grid-area: rail;
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
      height: var(--board-max-h);
      min-height: 0;
    }
    .hand {
      display: flex;
      flex-direction: row;
      gap: var(--space-2);
      flex: 2 1 0;
      min-height: 0;
    }
    .middle {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      flex: 2 1 0;
      min-height: 0;
    }
    .middle-row {
      display: flex;
      gap: var(--space-2);
      flex: 1 1 0;
      min-height: 0;
    }
    .waiting {
      display: flex;
      flex: 1 1 0;
      min-width: 0;
      min-height: 0;
    }
    .side-info {
      display: flex;
      flex-direction: column;
      flex: 1 1 0;
      min-height: 0;
      overflow: hidden;
    }
    .rail .card-slot {
      flex: 1 1 0;
      min-width: 0;
      min-height: 0;
      display: flex;
    }
    .rail :global(.card) {
      width: 100%;
      min-height: 0;
      flex: 1 1 0;
    }
    .rail :global(.card .grids) {
      flex: 1 1 0;
      align-self: stretch;
      justify-content: center;
      min-height: 0;
    }
    .rail :global(.card .grid) {
      flex: 1 1 0;
      min-width: 0;
      min-height: 0;
    }
    .rail :global(.card .grid svg) {
      flex: 1 1 0;
      min-height: 0;
      width: 100%;
      height: 100%;
    }
    .rail :global(.card .flavor) {
      display: none;
    }

    .panel {
      align-self: stretch;
      max-height: var(--board-max-h);
    }
    .panel.drawer {
      position: relative;
    }
    /* The close button sits at the right end of the tab strip. */
    .drawer-head {
      display: flex;
      position: absolute;
      top: var(--space-2);
      right: var(--space-2);
      z-index: 1;
    }
    .drawer-tab {
      justify-self: end;
      width: var(--drawer-tab-width);
      align-self: stretch;
      flex-direction: column;
      justify-content: flex-start;
      padding: var(--space-3) 0;
      max-height: var(--board-max-h);
    }
    .drawer-tab svg {
      rotate: none;
    }
    .drawer-tab-words {
      writing-mode: vertical-rl;
    }
  }

  .status {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--tap-size);
    padding: var(--space-2) var(--space-4);
    background: var(--surface);
    border: var(--keyline) solid var(--ink);
    border-radius: var(--radius);
    box-shadow: var(--shadow-print);
  }
  .status-line {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    font-size: var(--text-status);
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .status-action {
    flex: none;
    padding-block: var(--space-1);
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
  .unread {
    display: inline-block;
    min-width: var(--space-4);
    margin-left: var(--space-1);
    padding: 0 var(--space-1);
    border-radius: var(--radius);
    background: var(--accent);
    color: var(--ink);
    font-size: var(--text-label);
    text-align: center;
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
  .log li.current {
    background: var(--highlight);
    border-radius: var(--radius);
  }
  .log li.later {
    opacity: 0.5;
  }
  /* The player stays at the top of the tab while the log scrolls under it. */
  .history-player {
    position: sticky;
    top: calc(-1 * var(--space-2));
    z-index: 1;
    margin: calc(-1 * var(--space-2)) 0 var(--space-2);
    padding-top: var(--space-2);
    background: var(--surface);
  }
  .log-time {
    flex: none;
    color: var(--muted);
    font-size: var(--text-label);
    font-variant-numeric: tabular-nums;
  }
  .log-line {
    all: unset;
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: var(--space-2);
    width: 100%;
    cursor: pointer;
    border-radius: var(--radius);
  }
  .log-line:hover {
    text-decoration: underline;
  }
  .log-line:focus-visible {
    outline: var(--keyline) solid var(--accent);
  }
  .status.reviewing {
    flex-wrap: wrap;
    border-color: var(--accent);
  }
  /* With two buttons, the label takes its own line so it never gets squeezed out. */
  .status.reviewing.two .status-line {
    flex-basis: 100%;
  }
  .small {
    margin: 0 0 var(--space-2);
    font-size: var(--text-small);
    color: var(--muted);
  }
</style>
