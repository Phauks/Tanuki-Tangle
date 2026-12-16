<script lang="ts">
  /**
   * A game against someone else over the internet. The match server holds the
   * real game and sends this screen the player's own view of it after every
   * move; moves picked on the table are sent to the server, which checks them
   * with the same rules engine.
   */
  import { paths, type ChatLine, type ChatPhrase, type PlayersInfo, type Seat as OnlineSeat, type ServerMessage } from "@game/protocol";
  import { myGames } from "./my-games.svelte";
  import { profile } from "./profile.svelte";
  import { opponentColor, playerColors } from "./seat-colors.svelte";
  import { MatchConnection, getMatch, getMatchRecord, type ConnectionStatus } from "@game/protocol/client";
  import { RULES_VERSION } from "@game/rules";
  import type { Action, GameRecord, GameState, MatchConfig, Seat } from "@game/rules";
  import { onMount } from "svelte";
  import ChatPanel from "./ChatPanel.svelte";
  import ShareGame from "./ShareGame.svelte";
  import type { SharedGame } from "./share";
  import { t } from "./i18n/index.svelte";
  import { cuesForEvents, moodFor, sound } from "./sound";
  import Table from "./Table.svelte";
  import { loadChatHidden, saveChatHidden } from "./storage";
  import { describe, seatName } from "./words";

  interface Props {
    code: string;
    /** Shown to the other player. */
    name: string;
    /** Watch without taking a free seat. */
    spectate: boolean;
    onexit: () => void;
  }

  let { code, name, spectate, onexit }: Props = $props();

  type Message = ServerMessage<GameState, GameState["status"], Action>;
  type Latest = Extract<Message, { type: "state" }>;

  let stage = $state<"looking" | "missing" | "unreachable" | "live">("looking");
  let connection: MatchConnection<GameState, GameState["status"], Action> | null = null;
  let status = $state<ConnectionStatus>("connecting");
  /** Set once the server has said which seat this screen plays; null for a spectator. */
  let welcomed = $state(false);
  let seat = $state<Seat | null>(null);
  let latest = $state.raw<Latest | null>(null);
  let players = $state<PlayersInfo | null>(null);
  let log = $state<string[]>([]);
  let notice = $state("");
  /** A move is on its way and the server hasn't answered yet. */
  let sending = $state(false);
  let copyNote = $state("");
  /** How long the log was after each move number, so a move taken back can take its lines with it. */
  let logAt = new Map<number, number>();
  /** The move number of each view shown, so a position picked in the history can be asked for. */
  const moveOfView = new WeakMap<GameState, number>();
  /** An answer to the other player's request is on its way. */
  let answeringUndo = $state(false);

  /** The players' chat. Spectators get none: the server sends it only to the seats. */
  let chatLines = $state.raw<ChatLine[]>([]);
  let chatNotice = $state("");
  let chatShown = $state(false);
  let chatUnread = $state(0);
  let chatHidden = $state(loadChatHidden());

  const inviteLink = $derived(new URL(paths.page(code), location.origin).href);

  async function begin() {
    stage = "looking";
    try {
      // A socket to a room that doesn't exist would retry for ever, so look first.
      const summary = await getMatch(code);
      if (!summary) {
        stage = "missing";
        return;
      }
    } catch {
      stage = "unreachable";
      return;
    }
    stage = "live";
    connection = new MatchConnection<GameState, GameState["status"], Action>({
      code,
      ...(name.trim() ? { name: name.trim() } : {}),
      ...(profile.picture ? { picture: profile.picture } : {}),
      color: playerColors.mine,
      spectate,
      onMessage: receive,
      onStatus: (next) => (status = next),
    });
  }

  onMount(() => {
    void begin();
    return () => connection?.close();
  });

  function receive(message: Message) {
    switch (message.type) {
      case "welcome":
        welcomed = true;
        seat = message.seat;
        // Remember the room, so it can be picked up again from the menu or after a refresh.
        if (seat) myGames.remember(code, seat, latest?.moveNumber ?? 0);
        break;
      case "presence":
        players = message.players;
        break;
      case "chat":
        receiveChat(message.lines, message.history ?? false);
        break;
      case "rejected":
        if (message.code === "chat-too-fast") {
          chatNotice = t(`online.rejected.${message.code}`);
          break;
        }
        sending = false;
        notice = t(`online.rejected.${message.code}`);
        break;
      case "state": {
        if (seat) myGames.seen(code, message.moveNumber);
        const view = message.view;
        const previous = latest;
        const undo = message.undo;
        answeringUndo = false;
        if (undo && undo.answer !== "asked") notice = undoNotice(undo.seat, undo.answer, undo.moveNumber - undo.to);
        if (undo?.answer === "accepted" && previous) {
          // The game went back: drop the lines of the moves taken back from the log,
          // and jump to the position instead of acting out the move before it again.
          const keep = logAt.get(message.moveNumber);
          log = keep === undefined ? describe(view.lastEvents, view) : log.slice(0, keep);
          for (const at of logAt.keys()) if (at > message.moveNumber) logAt.delete(at);
          logAt.set(message.moveNumber, log.length);
          sending = false;
          latest = { ...message, view: { ...view, lastEvents: [] } };
          moveOfView.set(latest.view, message.moveNumber);
          players = message.players;
          break;
        }
        if (!previous || message.moveNumber < previous.moveNumber) {
          logAt = new Map();
          // First look at the game, or the server started over: the log begins here.
          log = describe(view.lastEvents, view);
          if (message.moveNumber === 0 && !previous) sound.playAll(cuesForEvents(view.lastEvents, view, seat));
        } else if (message.moveNumber > previous.moveNumber) {
          log = [...log, ...describe(view.lastEvents, view)];
          sound.playAll(cuesForEvents(view.lastEvents, view, seat));
          notice = "";
        }
        logAt.set(message.moveNumber, log.length);
        moveOfView.set(view, message.moveNumber);
        sending = false;
        latest = message;
        players = message.players;
        break;
      }
    }
  }

  function receiveChat(lines: ChatLine[], history: boolean) {
    if (history) {
      // The whole kept chat, after joining or reconnecting: it replaces what was shown.
      chatLines = lines;
      return;
    }
    const known = new Set(chatLines.map((line) => line.id));
    const fresh = lines.filter((line) => !known.has(line.id));
    if (!fresh.length) return;
    chatLines = [...chatLines, ...fresh];
    const theirs = fresh.filter((line) => line.seat !== seat);
    if (theirs.length && !chatShown && !chatHidden) chatUnread += theirs.length;
    if (fresh.some((line) => line.seat === seat)) chatNotice = "";
  }

  function sendChat(line: { text: string } | { phrase: ChatPhrase }): boolean {
    if (!connection?.sendChat(line)) {
      chatNotice = t("online.reconnecting");
      return false;
    }
    return true;
  }

  function showChat(shown: boolean) {
    chatShown = shown;
    if (shown) chatUnread = 0;
  }

  function hideChat(hidden: boolean) {
    chatHidden = hidden;
    saveChatHidden(hidden);
    if (hidden) chatUnread = 0;
  }

  const game = $derived(latest?.view ?? null);
  const viewer = $derived<Seat>(seat ?? "red");
  const opponentSeat = $derived<OnlineSeat | null>(seat ? (seat === "red" ? "blue" : "red") : null);
  /**
   * The colour the player across the table picked on their own screen. If it
   * clashes with mine, they show in the next free colour here; the server
   * never changes anyone's pick.
   */
  const theirColor = $derived(opponentColor(players?.[opponentSeat ?? "blue"].color ?? null));

  function playerName(of: Seat): string {
    // Online games are for two players, so every seat here is Red or Blue.
    return players?.[of as OnlineSeat].name || t("online.anonymous", { seat: seatName(of) });
  }

  /** Who acts now: the player to move, or this screen's seat when a setup step waits on it. */
  const actor = $derived.by((): Seat | null => {
    const s = game?.status;
    if (!s) return null;
    if (s.kind === "playing") return s.toMove;
    if (s.kind === "setup") return seat && s.waitingFor.includes(seat) ? seat : (s.waitingFor[0] ?? null);
    return null;
  });

  const bothSeated = $derived(latest?.phase === "playing" || latest?.phase === "finished");
  const canAct = $derived(!!seat && actor === seat && latest?.phase === "playing" && status === "open" && !sending);
  const canResign = $derived(!!seat && latest?.phase === "playing" && status === "open");

  /** The other player's request to go back, waiting for this player's answer. */
  const undoToAnswer = $derived(
    latest?.undo?.answer === "asked" && !!seat && latest.undo.seat !== seat ? latest.undo : null,
  );
  /** This player's own request, waiting for the other player. */
  const undoWaiting = $derived(latest?.undo?.answer === "asked" && !!seat && latest.undo.seat === seat);
  /** Either player may ask to go back to a position picked in the history, one request at a time. */
  const canAskUndo = $derived(
    !!seat && !!latest && latest.phase !== "waiting" && status === "open" && latest.undo?.answer !== "asked",
  );

  function askUndo(target: GameState) {
    const to = moveOfView.get(target);
    if (!connection || !latest || to === undefined || to >= latest.moveNumber) return;
    if (!connection.requestUndo(latest.moveNumber, to)) {
      notice = t("online.reconnecting");
      return;
    }
    notice = "";
  }

  function answerUndo(accept: boolean) {
    if (!connection || !undoToAnswer) return;
    if (!connection.answerUndo(accept, undoToAnswer.moveNumber)) {
      notice = t("online.reconnecting");
      return;
    }
    answeringUndo = true;
  }

  /** What each person is told when a request to go back is answered. */
  function undoNotice(asker: Seat, answer: "accepted" | "declined", count: number): string {
    const other = asker === "red" ? "blue" : "red";
    if (seat === asker) return t(answer === "accepted" ? "undo.allowed" : "undo.refused", { name: playerName(other) });
    if (seat) return answer === "accepted" ? t("undo.youAllowed", { name: playerName(asker) }) : "";
    return answer === "accepted" ? t("undo.tookBack", { seat: seatName(asker), count }) : "";
  }

  // The table names the acting seat; the server already knows which seat this connection holds.
  function act(_seat: Seat, action: Action): boolean {
    if (!connection || !latest) return false;
    if (!connection.sendAction(action, latest.moveNumber)) {
      notice = t("online.reconnecting");
      return false;
    }
    sending = true;
    notice = "";
    return true;
  }

  $effect(() => {
    sound.setMood(game && bothSeated ? moodFor(game) : "silent");
  });

  const statusLine = $derived.by(() => {
    if (!game || !latest) return t("online.connecting");
    const s = game.status;
    if (s.kind === "finished") {
      if (!s.winner) return t("game.over");
      if (!seat) return t("game.wins", { seat: seatName(s.winner) });
      return s.winner === seat ? t("online.youWin") : t("online.youLose", { name: playerName(s.winner) });
    }
    if (latest.phase === "waiting") return seat ? t("online.waitingForOpponent") : t("online.waitingForPlayers");
    if (s.kind === "setup") {
      if (seat && s.waitingFor.includes(seat)) {
        const order = game.modules.draft?.order ?? [];
        return order.length ? t("game.draftPick", { seat: seatName(seat) }) : t("game.chooseNinja", { seat: seatName(seat) });
      }
      const other = s.waitingFor[0];
      return other ? t("online.theirSetup", { name: playerName(other) }) : t("online.connecting");
    }
    if (!seat) return t("game.toMove", { seat: seatName(s.toMove) });
    return s.toMove === seat ? t("online.yourTurn") : t("online.theirTurn", { name: playerName(s.toMove) });
  });

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(inviteLink);
      copyNote = t("online.copied");
    } catch {
      copyNote = t("online.copyFailed", { link: inviteLink });
    }
  }

  /** Once the game is over the server gives out its seed and moves, so it can be shared as a replay. */
  let finishedGame: SharedGame | null = null;
  async function loadFinished(): Promise<SharedGame | null> {
    if (finishedGame) return finishedGame;
    const found = await getMatchRecord<MatchConfig, Action, GameState["status"]>(code);
    if (!found) return null;
    const record: GameRecord = {
      rulesVersion: RULES_VERSION,
      config: found.config,
      seed: found.seed,
      actions: found.actions,
      status: found.status,
      startedAt: new Date(found.startedAt).toISOString(),
      updatedAt: new Date(found.updatedAt).toISOString(),
    };
    const names: SharedGame["names"] = {};
    for (const each of ["red", "blue"] as const) {
      const given = found.names[each];
      if (given) names[each] = given;
    }
    finishedGame = { record, names };
    return finishedGame;
  }

  function leave() {
    connection?.close();
    onexit();
  }
</script>

<section class="online">
  <header class="room">
    <h2>{t("online.room", { code })}</h2>
    {#if stage === "live"}
      <button type="button" onclick={copyInvite}>{t("online.copyLink")}</button>
      {#if copyNote}<span class="note" role="status">{copyNote}</span>{/if}
    {/if}
    <button type="button" class="quiet" onclick={leave}>{t("online.leave")}</button>
  </header>

  {#snippet chatPanel()}
    {#if seat}
      <ChatPanel
        lines={chatLines}
        {seat}
        nameOf={playerName}
        canSend={status === "open"}
        hidden={chatHidden}
        notice={chatNotice}
        onsend={sendChat}
        onhide={hideChat}
      />
    {/if}
  {/snippet}

  {#if stage === "looking"}
    <p>{t("online.looking")}</p>
  {:else if stage === "missing"}
    <p class="problem">{t("online.missing", { code })}</p>
  {:else if stage === "unreachable"}
    <p class="problem">{t("online.unreachable")}</p>
    <button type="button" onclick={() => void begin()}>{t("online.retry")}</button>
  {:else}
    {#if status === "reconnecting"}
      <p class="banner" role="status">{t("online.reconnecting")}</p>
    {/if}
    {#if welcomed}
      <p class="who">
        {#if seat}{t("online.youPlay", { seat: seatName(seat) })}{:else if spectate}{t("online.watching")}{:else}{t("online.seatsTaken")}{/if}
      </p>
    {/if}

    {#if undoToAnswer}
      <div class="banner ask" role="group" aria-labelledby="undo-question">
        <span id="undo-question" role="alert"
          >{t("undo.question", { name: playerName(undoToAnswer.seat), count: undoToAnswer.moveNumber - undoToAnswer.to })}</span
        >
        <span class="answers">
          <button type="button" disabled={answeringUndo} onclick={() => answerUndo(true)}>{t("undo.allow")}</button>
          <button type="button" disabled={answeringUndo} onclick={() => answerUndo(false)}>{t("undo.refuse")}</button>
        </span>
      </div>
    {/if}

    {#if game}
      <Table
        {game}
        view={game}
        {viewer}
        {actor}
        {canAct}
        resignAs={canResign ? seat : null}
        {statusLine}
        notice={notice || (sending ? t("online.sending") : undoWaiting ? t("undo.waiting", { name: playerName(opponentSeat ?? "red") }) : "")}
        {log}
        bottomSeat={seat ?? "red"}
        opponentColor={theirColor}
        onact={act}
        chat={seat ? chatPanel : undefined}
        {chatUnread}
        onchatshown={showChat}
        onrewind={canAskUndo ? askUndo : undefined}
      >
        {#snippet controls()}
          {#if game?.status.kind === "finished"}<ShareGame variant="primary" load={loadFinished} />{/if}
        {/snippet}
        {#snippet aside()}
          {#if players}
            <ul class="players">
              {#each ["red", "blue"] as const as each (each)}
                {@const info = players[each]}
                <li class={each} class:mine={each === seat}>
                  <span class="dot" class:on={info.connected} aria-hidden="true"></span>
                  {#if info.picture}<img class="avatar" src={info.picture} alt="" />{/if}
                  <strong>{seatName(each)}</strong>
                  {#if info.claimed}
                    {playerName(each)}
                    <span class="presence">({info.connected ? t("online.connected") : t("online.away")})</span>
                  {:else}
                    <span class="presence">{t("online.open")}</span>
                  {/if}
                </li>
              {/each}
            </ul>
          {/if}
          {#if opponentSeat && !players?.[opponentSeat].claimed}
            <p class="invite">{inviteLink}</p>
          {/if}
        {/snippet}
      </Table>
    {:else}
      <p>{t("online.connecting")}</p>
    {/if}
  {/if}
</section>

<style>
  .online {
    display: grid;
    gap: 0.6rem;
  }
  .room {
    display: flex;
    flex-wrap: wrap;
    gap: 0.6rem;
    align-items: center;
  }
  .room h2 {
    margin: 0;
    font-size: 1.2rem;
    letter-spacing: 0.08em;
  }
  .note {
    font-size: 0.85rem;
    color: var(--muted);
  }
  .who {
    margin: 0;
  }
  .banner {
    margin: 0;
    padding: 0.4rem 0.7rem;
    border-radius: 0.4rem;
    background: var(--accent-soft);
  }
  .ask {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
    justify-content: space-between;
  }
  .answers {
    display: flex;
    gap: var(--space-2);
  }
  .problem {
    color: var(--red);
  }
  .players {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.25rem;
    font-size: 0.95rem;
  }
  .players .red strong {
    color: var(--red);
  }
  .players .blue strong {
    color: var(--blue);
  }
  .players .avatar {
    width: var(--avatar-size);
    height: var(--avatar-size);
    border-radius: 50%;
    object-fit: cover;
    vertical-align: middle;
    margin-right: var(--space-1);
  }
  .players .mine {
    font-weight: 600;
  }
  .dot {
    display: inline-block;
    width: 0.55rem;
    height: 0.55rem;
    border-radius: 50%;
    background: var(--line);
    margin-right: 0.2rem;
  }
  .dot.on {
    background: #5f9f5f;
  }
  .presence {
    color: var(--muted);
    font-size: 0.85rem;
  }
  .invite {
    margin: 0;
    font-size: 0.8rem;
    color: var(--muted);
    word-break: break-all;
  }
</style>
