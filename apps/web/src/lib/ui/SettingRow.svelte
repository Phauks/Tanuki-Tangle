<script lang="ts">
  /**
   * The one layout for a setting, everywhere settings appear (Settings, the
   * game setup, the in-game Menu): its words on the left, a hint under them,
   * and the control on the right edge. Toggle.svelte draws the same layout
   * around its switch.
   */
  import type { Snippet } from "svelte";

  interface Props {
    label: string;
    hint?: string;
    /** The id the control is labelled by (aria-labelledby). */
    labelId?: string;
    /** The id of an input the label is for. */
    for?: string;
    disabled?: boolean;
    /** Let a wide control (a row of swatches) wrap under the words on a narrow column. */
    wrap?: boolean;
    children: Snippet;
  }
  let { label, hint, labelId, for: forId, disabled = false, wrap = false, children }: Props = $props();
</script>

<div class="setting" class:disabled class:wrap>
  <span class="words">
    {#if forId}
      <label class="label" id={labelId} for={forId}>{label}</label>
    {:else}
      <span class="label" id={labelId}>{label}</span>
    {/if}
    {#if hint}<span class="hint">{hint}</span>{/if}
  </span>
  <span class="control">{@render children()}</span>
</div>

<style>
  .setting {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
  }
  .setting.wrap {
    flex-wrap: wrap;
  }
  .setting.disabled {
    opacity: 0.55;
  }
  .words {
    display: grid;
    gap: calc(0.5 * var(--space-1));
    min-width: 0;
  }
  .hint {
    color: var(--muted);
    font-size: var(--text-label);
  }
  .control {
    display: flex;
    justify-content: flex-end;
    margin-left: auto;
  }
</style>
