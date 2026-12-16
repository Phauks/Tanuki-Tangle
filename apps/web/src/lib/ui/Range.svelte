<script lang="ts">
  /** A themed slider with its label on the left. Built on Bits UI's Slider. */
  import { Slider } from "bits-ui";

  interface Props {
    value: number;
    label: string;
    min?: number;
    max?: number;
    step?: number;
    disabled?: boolean;
    /** Words for screen readers saying the current value, such as "1 second". */
    valueText?: string;
  }
  let { value = $bindable(), label, min = 0, max = 1, step = 0.05, disabled = false, valueText }: Props = $props();
  const id = $props.id();
</script>

<div class="range" class:disabled>
  <span class="label" id={id}>{label}</span>
  <Slider.Root type="single" bind:value {min} {max} {step} {disabled} class="slider" aria-labelledby={id}>
    <span class="track"><Slider.Range class="slider-range" /></span>
    <Slider.Thumb index={0} class="slider-thumb" aria-labelledby={id} aria-valuetext={valueText} />
  </Slider.Root>
</div>

<style>
  .range {
    display: grid;
    grid-template-columns: 1fr minmax(0, var(--slider-width));
    align-items: center;
    gap: var(--space-3);
  }
  .range.disabled {
    opacity: 0.55;
  }
  .range :global(.slider) {
    position: relative;
    display: flex;
    align-items: center;
    width: 100%;
    height: var(--switch-size);
    touch-action: none;
    cursor: pointer;
  }
  .track {
    position: relative;
    flex: 1;
    height: calc(2.5 * var(--keyline));
    border: var(--keyline) solid var(--ink);
    border-radius: var(--radius);
    background: var(--surface);
    overflow: hidden;
  }
  .range :global(.slider-range) {
    position: absolute;
    height: 100%;
    background: var(--tab-active-bg);
  }
  .range :global(.slider-thumb) {
    display: block;
    width: calc(var(--switch-size) - 2 * var(--keyline));
    height: calc(var(--switch-size) - 2 * var(--keyline));
    border: var(--keyline) solid var(--ink);
    border-radius: 50%;
    background: var(--paper-light);
    box-shadow: var(--shadow-print);
  }
  .range :global(.slider-thumb:focus-visible) {
    outline: var(--keyline) solid var(--accent);
    outline-offset: var(--keyline);
  }
</style>
