<script lang="ts">
  /**
   * A choice drawn as a box you press: the box itself is the selection, with
   * no radio dot or checkbox. One-of-many choices (a board, how cards are
   * dealt) use role "radio"; on/off choices (a rule, a card set) use "checkbox".
   */
  import type { Snippet } from "svelte";

  interface Props {
    label: string;
    /** A line under the label, in smaller muted type. */
    hint?: string;
    /** Longer words shown as a tooltip and read by screen readers, for tiles too small for a hint. */
    description?: string;
    selected: boolean;
    role?: "radio" | "checkbox";
    disabled?: boolean;
    onclick: () => void;
    /** Extra words on the right of the label row, such as a count. */
    aside?: Snippet;
  }
  let { label, hint, description, selected, role = "radio", disabled = false, onclick, aside }: Props = $props();
</script>

<button type="button" class="tile" {role} aria-checked={selected} title={description ?? hint} {disabled} {onclick}>
  <span class="row">
    <span class="label">{label}</span>
    {#if aside}<span class="aside">{@render aside()}</span>{/if}
    {#if role === "checkbox"}
      <span class="mark" aria-hidden="true">
        {#if selected}<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>{/if}
      </span>
    {/if}
  </span>
  {#if hint}<span class="hint">{hint}</span>{/if}
</button>

<style>
  .tile {
    display: grid;
    gap: var(--space-1);
    width: 100%;
    min-height: var(--tap-size);
    align-content: start;
    padding: var(--space-2) var(--space-3);
    text-align: left;
    border: var(--keyline) solid var(--line);
    border-radius: var(--radius);
    background: var(--surface-sunken);
    color: var(--ink);
    font: inherit;
  }
  .tile:hover:not(:disabled) {
    border-color: var(--ink);
  }
  .tile[aria-checked="true"] {
    border-color: var(--ink);
    background: var(--highlight);
    box-shadow: var(--shadow-print);
  }
  .tile:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
  .row {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .label {
    flex: 1;
    font-weight: 700;
  }
  .aside {
    color: var(--muted);
    font-size: var(--text-small);
  }
  .mark {
    flex: none;
    display: grid;
    place-items: center;
    width: var(--switch-size);
    height: var(--switch-size);
    border: var(--keyline) solid var(--ink);
    border-radius: var(--radius);
    background: var(--surface);
  }
  .tile[aria-checked="true"] .mark {
    background: var(--tab-active-bg);
  }
  .mark svg {
    width: 80%;
    height: 80%;
    fill: none;
    stroke: var(--tab-active-fg);
    stroke-width: 3;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .hint {
    color: var(--muted);
    font-size: var(--text-label);
    line-height: 1.3;
    /* Long rules stay short here; the whole text is the tooltip. */
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: var(--hint-lines);
    line-clamp: var(--hint-lines);
    overflow: hidden;
  }
</style>
