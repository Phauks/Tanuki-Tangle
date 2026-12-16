<script lang="ts">
  /** A line of text to type, laid out like every other setting: words on the left, the box on the right. */
  import SettingRow from "./SettingRow.svelte";

  interface Props {
    value: string;
    label: string;
    hint?: string;
    placeholder?: string;
    maxlength?: number;
  }
  let { value = $bindable(), label, hint, placeholder, maxlength }: Props = $props();
  const id = $props.id();
</script>

<SettingRow {label} {hint} for={id}>
  <input {id} class="text" bind:value {placeholder} {maxlength} />
</SettingRow>

<style>
  .text {
    width: calc(1.4 * var(--slider-width));
    max-width: 100%;
  }
</style>
