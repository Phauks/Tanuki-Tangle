<script lang="ts">
  /**
   * The online games this player sits in, each with how it stands (whose turn,
   * or the result) and a button to go back to it. Shown on the main menu and
   * in the in-game menu, where it switches between games.
   */
  import { onMount } from "svelte";
  import { t } from "./i18n/index.svelte";
  import { hasNews, myGames, opponentName, standing } from "./my-games.svelte";

  interface Props {
    onopen: (code: string) => void;
    /** The room on screen, left out of the list. */
    current?: string | null;
    /** Say so when there are no games, instead of showing nothing. */
    showEmpty?: boolean;
  }

  let { onopen, current = null, showEmpty = true }: Props = $props();

  const games = $derived(myGames.list.filter((g) => g.code !== current));

  onMount(() => {
    void myGames.refresh();
  });
</script>

{#if games.length === 0}
  {#if showEmpty}<p class="hint">{t("myGames.none")}</p>{/if}
{:else}
  <ul class="games">
    {#each games as game (game.code)}
      {@const check = myGames.checks[game.code]}
      {@const state = standing(game, check)}
      {@const other = opponentName(game, check)}
      <li>
        <span class="text">
          <strong>{t("myGames.room", { code: game.code })}</strong>
          {#if other}<span class="hint">{t("myGames.against", { name: other })}</span>{/if}
          <span class="standing" class:urgent={state === "yourTurn"}>
            {t(`myGames.${state}`)}
            {#if hasNews(game, check)}<span class="news" title={t("myGames.newsLabel")}>{t("myGames.news")}</span>{/if}
          </span>
        </span>
        <button type="button" class="primary" onclick={() => onopen(game.code)}>{t("myGames.open")}</button>
        <button
          type="button"
          class="quiet"
          aria-label={t("myGames.removeLabel", { code: game.code })}
          title={t("myGames.removeLabel", { code: game.code })}
          onclick={() => myGames.forget(game.code)}>{t("myGames.remove")}</button
        >
      </li>
    {/each}
  </ul>
{/if}

<style>
  .games {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: var(--space-2);
  }
  li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-2) 0;
    border-bottom: var(--keyline) solid var(--line);
  }
  li:last-child {
    border-bottom: none;
  }
  .text {
    display: grid;
    min-width: 0;
  }
  .text > * {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .standing {
    font-size: var(--text-small);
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
  .hint {
    color: var(--muted);
    font-size: var(--text-small);
  }
</style>
