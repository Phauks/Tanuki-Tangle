<script lang="ts">
  /** A game on this device: two players taking turns, or one against the computer. */
  import { untrack } from "svelte";
  import type { LevelId } from "@game/opponent";
  import { applyAction, createInitialState, newRecord, recordAction, viewFor } from "@game/rules";
  import type { Action, GameRecord, GameState, MatchConfig, Seat } from "@game/rules";
  import { t } from "./i18n/index.svelte";
  import { think } from "./opponent";
  import { computerPace } from "./opponent/pace.svelte";
  import { sceneQuiet } from "./scene/activity";
  import { cuesForEvents, moodFor, sound } from "./sound";
  import ShareGame from "./ShareGame.svelte";
  import { saveGame } from "./storage";
  import type { SavedGame } from "./storage";
  import type { PlayerColor } from "./seat-colors.svelte";
  import Table from "./Table.svelte";
  import { describe, seatName } from "./words";

  interface Props {
    config: MatchConfig;
    opponent: "local" | "computer";
    computerSeat: Seat;
    level: LevelId;
    onexit: () => void;
    /** The opponent's colour, settled when the game started. */
    opponentColor: PlayerColor;
    /** Opens the finished game in the replay, with its review. */
    onreview?: (game: SavedGame) => void;
  }

  let { config, opponent, computerSeat, level, onexit, opponentColor, onreview }: Props = $props();

  // Each game is saved as its config, its seed and the actions taken, so it can be replayed exactly.
  const seed = crypto.getRandomValues(new Uint32Array(2)).join("-");
  const gameId = `game-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  // svelte-ignore state_referenced_locally
  const opening = createInitialState(config, seed);
  // svelte-ignore state_referenced_locally
  let record: GameRecord = newRecord(config, seed);
  let game = $state<GameState>(opening);
  let log = $state<string[]>(describe(opening.lastEvents, opening));
  let notice = $state("");

  sound.playAll(cuesForEvents(opening.lastEvents, opening, null));

  function saved(): SavedGame {
    return { id: gameId, record, opponent, computerSeat, ...(opponent === "computer" ? { level } : {}) };
  }

  function persist() {
    saveGame(saved());
  }
  persist();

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

  /*
   * Taking back a move against the computer needs no one's say-so: each move
   * the player makes in turn notes the position before it, and taking back
   * returns there, along with the computer's answer if it has played one.
   */
  interface Before {
    game: GameState;
    record: GameRecord;
    logLength: number;
  }
  let takeBacks = $state.raw<Before[]>([]);

  function takeBack() {
    const before = takeBacks[takeBacks.length - 1];
    if (!before) return;
    takeBacks = takeBacks.slice(0, -1);
    record = before.record;
    // Jump to the position instead of acting out the move that led to it again.
    game = { ...before.game, lastEvents: [] };
    log = log.slice(0, before.logLength);
    notice = t("undo.takenBack");
    persist();
  }

  function act(seat: Seat, action: Action): boolean {
    const before: Before = { game, record, logLength: log.length };
    const result = applyAction(game, seat, action);
    if (!result.ok) {
      // The engine's reasons are for developers; show a translated message instead.
      console.warn(result.reason);
      notice = t("game.refused");
      return false;
    }
    if (opponent === "computer" && !isComputer(seat) && game.status.kind === "playing" && action.type !== "resign") {
      takeBacks = [...takeBacks, before];
    }
    record = recordAction(record, seat, action, result.state);
    game = result.state;
    log = [...log, ...describe(result.events, result.state)];
    notice = "";
    persist();
    sound.playAll(cuesForEvents(result.events, result.state, opponent === "computer" ? viewer : null));
    return true;
  }

  // Music follows the board: calm, tense when a Master or temple is under threat, a finale at the end.
  $effect(() => {
    sound.setMood(moodFor(game));
  });

  // The computer opponent thinks in a Web Worker, seeing only its own view. It
  // moves only once the last move has finished playing out on the board and a
  // pause the player can set in the settings menu has passed, so each move can be followed.
  $effect(() => {
    if (opponent !== "computer") return;
    const s = game.status;
    const waiting = s.kind === "playing" ? s.toMove === computerSeat : s.kind === "setup" ? s.waitingFor.includes(computerSeat) : false;
    if (!waiting) return;
    const current = game;
    // Setup choices (a draft pick, a hidden Ninja) need no pause to follow.
    const pauseMs = s.kind === "playing" ? untrack(() => computerPace.seconds) * 1000 : 0;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let quietAt = 0;
    const quiet = sceneQuiet().then(() => {
      quietAt = performance.now();
    });
    void Promise.all([think(viewFor(current, computerSeat), computerSeat, level), quiet]).then(([action]) => {
      if (cancelled) return;
      timer = setTimeout(
        () => {
          if (cancelled || game !== current || !action) return;
          act(computerSeat, action);
        },
        Math.max(0, quietAt + pauseMs - performance.now()),
      );
    });
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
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
</script>

<Table
  {game}
  {view}
  {viewer}
  {actor}
  canAct={humanTurn}
  resignAs={opponent === "computer" ? viewer : actor && humanTurn ? actor : null}
  {statusLine}
  {notice}
  {log}
  bottomSeat={opponent === "computer" ? viewer : "red"}
  {opponentColor}
  onact={act}
>
  {#snippet controls()}
    {#if game.status.kind === "finished" && onreview}
      <button type="button" class="primary" onclick={() => onreview(saved())}>{t("review.open")}</button>
    {/if}
    {#if game.status.kind === "finished"}<ShareGame variant="primary" load={() => ({ record })} />{/if}
    {#if opponent === "computer" && takeBacks.length}
      <button type="button" class="quiet" onclick={takeBack}>{t("undo.takeBack")}</button>
    {/if}
    <button type="button" class="quiet" onclick={onexit}>{t("game.newGame")}</button>
  {/snippet}
</Table>
