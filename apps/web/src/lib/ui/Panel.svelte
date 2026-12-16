<script lang="ts">
  /**
   * The framed box every menu, settings and list screen sits in, so they all
   * share one title style: an optional Back button, the title, and optional
   * actions on the right. The body scrolls inside the frame if it must.
   */
  import type { Snippet } from "svelte";
  import { t } from "../i18n/index.svelte";

  interface Props {
    title: string;
    onback?: () => void;
    /** Buttons at the right end of the title row. */
    actions?: Snippet;
    children: Snippet;
    /** Stays under the body without scrolling, such as a Start button. */
    footer?: Snippet;
    /** Name for screen readers when the panel is a navigation landmark. */
    nav?: boolean;
  }
  let { title, onback, actions, children, footer, nav = false }: Props = $props();
  const id = $props.id();
</script>

<svelte:element this={nav ? "nav" : "section"} class="panel" aria-labelledby={id}>
  <div class="panel-head">
    {#if onback}
      <button type="button" class="back" onclick={onback}><span aria-hidden="true">‹</span> {t("menu.back")}</button>
    {/if}
    <h2 {id}>{title}</h2>
    {#if actions}<div class="actions">{@render actions()}</div>{/if}
  </div>
  <div class="panel-body">
    {@render children()}
  </div>
  {#if footer}<div class="panel-foot">{@render footer()}</div>{/if}
</svelte:element>

<style>
  .panel {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    min-height: 0;
    max-height: 100%;
    padding: var(--space-4);
    border: var(--keyline) solid var(--ink);
    border-radius: var(--radius);
    background: var(--panel-glass);
    backdrop-filter: blur(var(--panel-blur));
    box-shadow: var(--shadow-print);
  }
  .panel-head {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-height: var(--tap-size);
    padding-bottom: var(--space-2);
    border-bottom: var(--keyline) solid var(--ink);
  }
  h2 {
    margin: 0;
    font-size: var(--text-title-small);
  }
  .actions {
    margin-left: auto;
    display: flex;
    gap: var(--space-2);
  }
  .panel-body {
    display: grid;
    align-content: start;
    gap: var(--space-3);
    min-height: 0;
    overflow: auto;
  }
  .panel-foot {
    display: grid;
    gap: var(--space-2);
    padding-top: var(--space-3);
    border-top: var(--keyline) solid var(--line);
  }
  .back {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    min-height: var(--tap-size);
    padding: 0 var(--space-3);
    border: var(--keyline) solid var(--ink);
    border-radius: var(--radius);
    background: var(--surface);
    box-shadow: var(--shadow-print);
    font-weight: 700;
  }
</style>
