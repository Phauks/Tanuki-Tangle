<script lang="ts">
  /** What changed in the game, for players, newest first. */
  import { CHANGELOG } from "./changelog";
  import { formatDay, t, tDynamic } from "./i18n/index.svelte";
</script>

<section class="changelog">
  <h2>{t("changelog.title")}</h2>
  <p class="intro">{t("changelog.intro")}</p>
  {#each CHANGELOG as day (day.date)}
    <h3>{formatDay(day.date)}</h3>
    <ul>
      {#each day.ids as id (id)}<li>{tDynamic(`changelog.items.${id}`)}</li>{/each}
    </ul>
  {/each}
</section>

<style>
  .changelog {
    max-width: var(--measure);
    max-height: 100%;
    overflow: auto;
    display: grid;
    gap: var(--space-2);
    padding: var(--space-4);
    border: var(--keyline) solid var(--ink);
    border-radius: var(--radius);
    background: var(--surface);
    box-shadow: var(--shadow-print);
  }
  h2,
  h3 {
    margin: 0;
  }
  h3 {
    margin-top: var(--space-3);
    font-size: var(--text-status);
  }
  .intro {
    margin: 0;
    color: var(--muted);
  }
  /* Two columns on a laptop, so the whole list fits without scrolling. */
  ul {
    margin: 0;
    padding-left: var(--space-5);
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(var(--measure-column), 1fr));
    gap: var(--space-1) var(--space-5);
    line-height: 1.35;
  }
</style>
