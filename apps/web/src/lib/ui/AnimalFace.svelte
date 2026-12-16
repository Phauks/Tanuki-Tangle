<script lang="ts">
  /** An animal's face as the game draws it (the same shapes as scene/puppet.ts), for pickers. */
  import type { Animal } from "../seat-colors.svelte";

  let { animal }: { animal: Animal } = $props();
</script>

<svg class="face {animal}" viewBox="-20 -36 40 44" aria-hidden="true">
  {#each [-1, 1] as side (side)}
    {#if animal === "tanuki"}
      <circle class="dark" cx={side * 10} cy="-20" r="6.5" />
    {:else}
      <path class="fur" d="M{side * 10 - 6.5} -16 L{side * 12} -33 L{side * 10 + 6.5} -16 Z" />
      <path class="dark plain" d="M{side * 10 - 3} -18 L{side * 11.5} -26 L{side * 10 + 3} -18 Z" />
    {/if}
  {/each}
  <ellipse class="fur" cx="0" cy="-9" rx="16" ry="13" />
  {#if animal === "tanuki"}
    <ellipse class="mask" cx="-7" cy="-9" rx="6.5" ry="5" />
    <ellipse class="mask" cx="7" cy="-9" rx="6.5" ry="5" />
    <ellipse class="belly" cx="0" cy="-2" rx="6" ry="4.5" />
  {:else}
    <path class="belly" d="M-15 -6 Q0 7 15 -6 Q0 2 -15 -6 Z" />
  {/if}
  <circle class="nose" cx="0" cy="-3" r="2.2" />
  <circle class="eye" cx="-7" cy="-10" r="2.4" />
  <circle class="eye" cx="7" cy="-10" r="2.4" />
</svg>

<style>
  .face {
    display: block;
    width: 100%;
    height: 100%;
    overflow: visible;
  }
  .fur,
  .dark {
    stroke: var(--ink);
    stroke-width: 1.6;
    stroke-linejoin: round;
  }
  .plain {
    stroke: none;
  }
  .tanuki .fur {
    fill: var(--tanuki-fur);
  }
  .tanuki .dark {
    fill: var(--tanuki-dark);
  }
  .tanuki .belly {
    fill: var(--tanuki-belly);
  }
  .mask {
    fill: var(--tanuki-mask);
  }
  .fox .fur {
    fill: var(--fox-fur);
  }
  .fox .dark {
    fill: var(--fox-dark);
  }
  .fox .belly {
    fill: var(--fox-belly);
  }
  .nose {
    fill: var(--ink);
  }
  .tanuki .eye {
    fill: var(--paper-light);
  }
  .fox .eye {
    fill: var(--ink);
  }
</style>
