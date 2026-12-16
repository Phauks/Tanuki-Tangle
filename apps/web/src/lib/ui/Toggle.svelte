<script lang="ts">
  /**
   * An on/off setting: its words on the left, a themed switch on the right
   * edge of the area. Built on Bits UI's Switch.
   */
  import { Switch } from "bits-ui";
  import type { Snippet } from "svelte";

  interface Props {
    checked: boolean;
    label: string;
    /** A line under the label, in smaller muted type. */
    hint?: string;
    disabled?: boolean;
    onchange?: (checked: boolean) => void;
    /** Extra words beside the label, such as a rule's description. */
    children?: Snippet;
  }
  let { checked = $bindable(), label, hint, disabled = false, onchange, children }: Props = $props();
  const id = $props.id();
</script>

<div class="toggle" class:disabled>
  <label class="words" for={id}>
    <span class="label">{label}</span>
    {#if hint}<span class="hint">{hint}</span>{/if}
    {@render children?.()}
  </label>
  <Switch.Root {id} bind:checked {disabled} onCheckedChange={(next) => onchange?.(next)} class="switch">
    <Switch.Thumb class="switch-thumb" />
  </Switch.Root>
</div>

<style>
  .toggle {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
  }
  .toggle.disabled {
    opacity: 0.55;
  }
  .words {
    display: grid;
    gap: calc(0.5 * var(--space-1));
    cursor: pointer;
  }
  .hint {
    color: var(--muted);
    font-size: var(--text-label);
  }
  .toggle :global(.switch) {
    flex: none;
    position: relative;
    width: calc(1.6 * var(--switch-size));
    height: var(--switch-size);
    padding: 0;
    border: var(--keyline) solid var(--ink);
    border-radius: var(--switch-size);
    background: var(--surface);
    cursor: pointer;
    transition: background 0.15s ease;
  }
  .toggle :global(.switch[data-state="checked"]) {
    background: var(--tab-active-bg);
  }
  .toggle :global(.switch:focus-visible) {
    outline: var(--keyline) solid var(--accent);
    outline-offset: var(--keyline);
  }
  .toggle :global(.switch-thumb) {
    position: absolute;
    top: 50%;
    left: var(--keyline);
    width: calc(var(--switch-size) - 3 * var(--keyline));
    height: calc(var(--switch-size) - 3 * var(--keyline));
    border: var(--keyline) solid var(--ink);
    border-radius: 50%;
    background: var(--paper-light);
    transform: translateY(-50%);
    transition: left 0.15s ease;
  }
  .toggle :global(.switch-thumb[data-state="checked"]) {
    left: calc(100% - var(--switch-size) + var(--keyline));
  }
  @media (prefers-reduced-motion: reduce) {
    .toggle :global(.switch),
    .toggle :global(.switch-thumb) {
      transition: none;
    }
  }
</style>
