<script lang="ts">
  /**
   * A themed dropdown: its label on the left, the choice on the right, and a
   * list drawn in the game's own style. Built on Bits UI's Select.
   */
  import { Select } from "bits-ui";
  import SettingRow from "./SettingRow.svelte";

  interface Props {
    value: string;
    label: string;
    /** A line under the label, in smaller muted type. */
    hint?: string;
    items: { value: string; label: string }[];
    disabled?: boolean;
    onchange?: (value: string) => void;
  }
  let { value = $bindable(), label, hint, items, disabled = false, onchange }: Props = $props();
  const id = $props.id();
  const shown = $derived(items.find((item) => item.value === value)?.label ?? "");
</script>

<SettingRow {label} {hint} labelId={id} {disabled}>
<div class="dropdown">
  <Select.Root type="single" bind:value {items} {disabled} onValueChange={(next) => onchange?.(next)}>
    <Select.Trigger class="dropdown-trigger" aria-labelledby={id}>
      <span class="chosen">{shown}</span>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
    </Select.Trigger>
    <Select.Portal>
      <Select.Content class="dropdown-list" sideOffset={4}>
        <Select.Viewport>
          {#each items as item (item.value)}
            <Select.Item value={item.value} label={item.label} class="dropdown-item">{item.label}</Select.Item>
          {/each}
        </Select.Viewport>
      </Select.Content>
    </Select.Portal>
  </Select.Root>
</div>
</SettingRow>

<style>
  .dropdown {
    display: flex;
  }
  .dropdown :global(.dropdown-trigger) {
    display: inline-flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    min-width: var(--slider-width);
    min-height: calc(0.8 * var(--tap-size));
    padding: 0 var(--space-2) 0 var(--space-3);
    border: var(--keyline) solid var(--ink);
    border-radius: var(--radius);
    background: var(--surface);
    box-shadow: var(--shadow-print);
    font: inherit;
    color: var(--ink);
    cursor: pointer;
  }
  .dropdown :global(.dropdown-trigger:focus-visible) {
    outline: var(--keyline) solid var(--accent);
    outline-offset: var(--keyline);
  }
  .dropdown svg {
    width: 1.1em;
    height: 1.1em;
    fill: none;
    stroke: var(--ink);
    stroke-width: 2.4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  /* The list opens in a portal at the end of the page, so its styles are global. */
  :global(.dropdown-list) {
    z-index: 50;
    min-width: var(--bits-select-anchor-width);
    max-height: var(--bits-select-content-available-height);
    padding: var(--space-1);
    border: var(--keyline) solid var(--ink);
    border-radius: var(--radius);
    background: var(--surface);
    box-shadow: var(--shadow-print);
    color: var(--ink);
  }
  :global(.dropdown-item) {
    padding: var(--space-1) var(--space-3);
    border-radius: var(--radius);
    cursor: pointer;
    outline: none;
  }
  :global(.dropdown-item[data-highlighted]) {
    background: var(--highlight);
  }
  :global(.dropdown-item[data-selected]) {
    background: var(--tab-active-bg);
    color: var(--tab-active-fg);
    font-weight: 700;
  }
</style>
