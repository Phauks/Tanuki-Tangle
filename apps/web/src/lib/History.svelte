<script lang="ts">
  import { t, formatDate } from "./i18n/index.svelte";
  import { deleteGame, loadHistory } from "./storage";
  import type { SavedGame } from "./storage";
  import { seatName } from "./words";
  import IconButton from "./ui/IconButton.svelte";
  import ListTable from "./ui/ListTable.svelte";
  import Panel from "./ui/Panel.svelte";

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

<Panel title={t("history.title")}>
  {#snippet actions()}
    {#if games.length > 0}
      <button type="button" class="quiet" onclick={clearAll}>{t("history.clearAll")}</button>
    {/if}
  {/snippet}
  {#if confirmClear}<p class="warn">{t("history.confirmClearAll")}</p>{/if}
  <ListTable label={t("history.title")} headings={[t("history.when"), t("history.game"), t("history.result")]} rows={games} key={(game) => game.id} empty={t("history.none")}>
    {#snippet cells(game)}
      <td class="when">{formatDate(game.record.startedAt)}</td>
      <td>
        <strong>{boardName(game)}</strong>
        <span class="muted">· {game.shared ? t("history.shared") : game.opponent === "computer" ? t("history.vsComputer") : t("history.local")} · {t("history.moves", { count: game.record.actions.length })}</span>
      </td>
      <td class="result" class:done={game.record.status.kind === "finished"}>{result(game)}</td>
    {/snippet}
    {#snippet actions(game)}
      <button type="button" class="primary view" onclick={() => onwatch(game)}>{t("history.view")}</button>
      <IconButton icon="delete" danger label={t("history.delete")} onclick={() => remove(game.id)} />
    {/snippet}
  </ListTable>
</Panel>

<style>
  .when,
  .muted {
    color: var(--muted);
  }
  .result {
    color: var(--muted);
  }
  .result.done {
    color: var(--ink);
    font-weight: 700;
  }
  .warn {
    margin: 0;
    color: var(--red);
  }
  .view {
    padding: var(--space-1) var(--space-3);
  }
</style>
