<script lang="ts">
  /**
   * The main menu's "Your games" panel: every online game this player sits in,
   * how each stands, and a button to go back to it.
   */
  import { onMount } from "svelte";
  import { t } from "./i18n/index.svelte";
  import { hasNews, myGames, opponentName, standing, type MyGame } from "./my-games.svelte";
  import IconButton from "./ui/IconButton.svelte";
  import ListTable from "./ui/ListTable.svelte";
  import Panel from "./ui/Panel.svelte";

  interface Props {
    onopen: (code: string) => void;
  }

  let { onopen }: Props = $props();

  onMount(() => {
    void myGames.refresh();
  });

  const state = (game: MyGame) => standing(game, myGames.checks[game.code]);
</script>

<Panel title={t("myGames.title")}>
  {#snippet actions()}
    <IconButton icon="refresh" label={t("menu.refresh")} onclick={() => void myGames.refresh()} />
  {/snippet}
  <ListTable
    label={t("myGames.title")}
    headings={[t("myGames.game"), t("myGames.standing")]}
    rows={myGames.list}
    key={(game) => game.code}
    empty={t("myGames.none")}
  >
    {#snippet cells(game)}
      {@const other = opponentName(game, myGames.checks[game.code])}
      <td>
        <strong>{t("myGames.room", { code: game.code })}</strong>
        {#if other}<span class="muted">· {t("myGames.against", { name: other })}</span>{/if}
      </td>
      <td class="standing" class:urgent={state(game) === "yourTurn"}>
        {t(`myGames.${state(game)}`)}
        {#if hasNews(game, myGames.checks[game.code])}<span class="news" title={t("myGames.newsLabel")}>{t("myGames.news")}</span>{/if}
      </td>
    {/snippet}
    {#snippet actions(game)}
      <button type="button" class="primary" onclick={() => onopen(game.code)}>{t("myGames.open")}</button>
      <IconButton icon="delete" danger label={t("myGames.removeLabel", { code: game.code })} onclick={() => myGames.forget(game.code)} />
    {/snippet}
  </ListTable>
</Panel>

<style>
  .muted,
  .standing {
    color: var(--muted);
  }
  .standing.urgent {
    color: var(--ink);
    font-weight: 700;
  }
  .news {
    margin-left: var(--space-1);
    padding: 0 var(--space-1);
    border-radius: var(--radius);
    background: var(--accent-soft);
    color: var(--ink);
    font-size: var(--text-label);
    font-weight: 700;
  }
</style>
