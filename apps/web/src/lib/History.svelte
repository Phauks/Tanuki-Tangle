<script lang="ts">
  import { t, formatDate } from "./i18n/index.svelte";
  import { deleteGame, loadHistory } from "./storage";
  import type { SavedGame } from "./storage";
  import { seatName } from "./words";

  interface Props {
    onwatch: (game: SavedGame) => void;
  }

  let { onwatch }: Props = $props();

  let games = $state<SavedGame[]>(loadHistory());
  let confirmClear = $state(false);

  function boardName(game: SavedGame): string {
    const board = game.record.config.board;
    if (typeof board !== "string") return board.name;
    return board === "hexitama" ? t("boards.hexitama") : t("boards.classic");
  }

  function result(game: SavedGame): string {
    const s = game.record.status;
    if (s.kind === "finished") return s.winner ? t("history.won", { seat: seatName(s.winner) }) : t("game.over");
    return t("history.inProgress");
  }

  function remove(id: string) {
    deleteGame(id);
    games = loadHistory();
  }

  function clearAll() {
    if (!confirmClear) {
      confirmClear = true;
      return;
    }
    for (const g of games) deleteGame(g.id);
    games = [];
    confirmClear = false;
  }
</script>

<section class="history">
  <h2>{t("history.title")}</h2>
  {#if games.length === 0}
    <p class="hint">{t("history.none")}</p>
  {:else}
    <ul>
      {#each games as game (game.id)}
        <li>
          <span class="when">{formatDate(game.record.startedAt)}</span>
          <span class="what">
            <strong>{boardName(game)}</strong>
            · {game.shared ? t("history.shared") : game.opponent === "computer" ? t("history.vsComputer") : t("history.local")}
            · {t("history.moves", { count: game.record.actions.length })}
          </span>
          <span class="result" class:done={game.record.status.kind === "finished"}>{result(game)}</span>
          <button type="button" class="primary" onclick={() => onwatch(game)}>{t("history.watch")}</button>
          <button type="button" class="quiet" onclick={() => remove(game.id)}>{t("history.delete")}</button>
        </li>
      {/each}
    </ul>
    <p>
      <button type="button" class="quiet" onclick={clearAll}>{t("history.clearAll")}</button>
      {#if confirmClear}<span class="warn">{t("history.confirmClearAll")}</span>{/if}
    </p>
  {/if}
</section>

<style>
  h2 {
    margin: 0 0 0.6rem;
    font-size: 1.15rem;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.4rem;
  }
  li {
    display: grid;
    grid-template-columns: 11rem 1fr 8rem auto auto;
    gap: 0.6rem;
    align-items: center;
    padding: 0.45rem 0.6rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--paper);
  }
  .when,
  .hint {
    color: var(--muted);
    font-size: 0.9rem;
  }
  .result {
    color: var(--muted);
  }
  .result.done {
    color: var(--ink);
    font-weight: 600;
  }
  .warn {
    color: var(--red);
    margin-left: 0.5rem;
  }
  @media (max-width: 40rem) {
    li {
      grid-template-columns: 1fr 1fr;
    }
  }
</style>
