<script lang="ts">
  /** A small round button showing only a symbol; its label is for screen readers and the tooltip. */
  interface Props {
    icon: "delete" | "refresh" | "edit" | "share" | "view" | "close";
    label: string;
    onclick: () => void;
    /** Ask before acting: the first press arms it, the second acts. */
    danger?: boolean;
    /** For a button that shows or hides something: whether it is shown now. */
    expanded?: boolean;
  }
  let { icon, label, onclick, danger = false, expanded }: Props = $props();
</script>

<button type="button" class="icon-button" class:danger class:on={expanded} aria-expanded={expanded} aria-label={label} title={label} {onclick}>
  <svg viewBox="0 0 24 24" aria-hidden="true">
    {#if icon === "delete"}
      <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" />
    {:else if icon === "refresh"}
      <path d="M20 12a8 8 0 1 1-2.34-5.66" /><path d="M20 4v5h-5" />
    {:else if icon === "close"}
      <path d="M9 6l6 6-6 6" />
    {:else if icon === "view"}
      <path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z" /><circle cx="12" cy="12" r="3" />
    {:else if icon === "share"}
      <path d="M12 3v12M7 8l5-5 5 5M5 12v8h14v-8" />
    {:else}
      <path d="M4 20h4L19 9l-4-4L4 16Z M13 7l4 4" />
    {/if}
  </svg>
</button>

<style>
  .icon-button {
    flex: none;
    width: calc(0.8 * var(--tap-size));
    height: calc(0.8 * var(--tap-size));
    padding: 0;
    display: inline-grid;
    place-items: center;
    border: var(--keyline) solid var(--ink);
    border-radius: 50%;
    background: var(--surface);
    cursor: pointer;
  }
  .icon-button:hover,
  .icon-button:focus-visible {
    background: var(--highlight);
  }
  .icon-button.on {
    background: var(--tab-active-bg);
  }
  .icon-button.on svg {
    stroke: var(--tab-active-fg);
  }
  .icon-button.danger:hover,
  .icon-button.danger:focus-visible {
    border-color: var(--red);
  }
  svg {
    width: 60%;
    height: 60%;
    fill: none;
    stroke: var(--ink);
    stroke-width: 2.2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .danger:hover svg,
  .danger:focus-visible svg {
    stroke: var(--red);
  }
</style>
