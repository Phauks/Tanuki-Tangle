<script lang="ts" generics="T">
  /**
   * The one table every saved list uses (past games, your maps, your cards):
   * a header row, one row per item, and the row's buttons at the right end.
   */
  import type { Snippet } from "svelte";
  import { t } from "../i18n/index.svelte";

  interface Props {
    /** Column headings, left to right; the buttons column needs none. */
    headings: string[];
    rows: T[];
    key: (row: T) => string;
    /** The row's cells (one td per heading), then its buttons. */
    cells: Snippet<[T]>;
    actions?: Snippet<[T]>;
    /** Shown instead of the table when there are no rows. */
    empty: string;
    label: string;
  }
  let { headings, rows, key, cells, actions, empty, label }: Props = $props();
</script>

{#if rows.length === 0}
  <p class="empty">{empty}</p>
{:else}
  <table class="list-table" aria-label={label}>
    <thead>
      <tr>
        {#each headings as heading (heading)}<th scope="col">{heading}</th>{/each}
        {#if actions}<th scope="col"><span class="visually-hidden">{t("menu.rowActions")}</span></th>{/if}
      </tr>
    </thead>
    <tbody>
      {#each rows as row (key(row))}
        <tr>
          {@render cells(row)}
          {#if actions}<td class="row-actions">{@render actions(row)}</td>{/if}
        </tr>
      {/each}
    </tbody>
  </table>
{/if}

<style>
  .empty {
    margin: 0;
    color: var(--muted);
    font-size: var(--text-small);
  }
  .list-table {
    width: 100%;
    border-collapse: separate;
    border-spacing: 0;
    font-size: var(--text-small);
  }
  th {
    padding: 0 var(--space-2) var(--space-1);
    text-align: left;
    font-size: var(--text-label);
    font-weight: 400;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.06em;
    border-bottom: var(--keyline) solid var(--ink);
  }
  .list-table :global(td) {
    padding: var(--space-2);
    border-bottom: var(--keyline) solid var(--line);
    vertical-align: middle;
  }
  tbody tr:hover :global(td) {
    background: var(--highlight);
  }
  .row-actions {
    width: 1%;
    white-space: nowrap;
    text-align: right;
  }
  .row-actions :global(> * + *) {
    margin-left: var(--space-2);
  }
  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
