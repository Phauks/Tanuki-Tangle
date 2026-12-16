<script lang="ts">
  /**
   * Pick which animal a player's pieces are: a picture of each animal you can
   * pick, the one another player has crossed out. Tanuki and fox for now; more
   * join as their art is drawn.
   */
  import { ANIMALS, type Animal } from "../seat-colors.svelte";
  import { t } from "../i18n/index.svelte";
  import AnimalFace from "./AnimalFace.svelte";
  import SettingRow from "./SettingRow.svelte";

  interface Props {
    label: string;
    value: Animal;
    onpick: (animal: Animal) => void;
    /** An animal another player already has: shown crossed out and not pickable. */
    taken?: Animal;
  }
  let { label, value, onpick, taken }: Props = $props();
  const id = $props.id();
</script>

<SettingRow {label} labelId={id} wrap>
  <span class="choices" role="radiogroup" aria-labelledby={id}>
    {#each ANIMALS as animal (animal)}
      {@const name = t(`animals.${animal}`)}
      <button
        type="button"
        role="radio"
        class="choice"
        aria-checked={value === animal}
        aria-label={animal === taken ? t("setup.colorTaken", { color: name }) : name}
        title={animal === taken ? t("setup.colorTaken", { color: name }) : name}
        disabled={animal === taken}
        onclick={() => onpick(animal)}
      >
        <span class="picture">
          <AnimalFace {animal} />
          {#if animal === taken}
            <svg class="cross" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" /></svg>
          {/if}
        </span>
        <span class="name">{name}</span>
      </button>
    {/each}
  </span>
</SettingRow>

<style>
  .choices {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: var(--space-2);
  }
  .choice {
    display: grid;
    justify-items: center;
    gap: calc(0.5 * var(--space-1));
    padding: var(--space-1) var(--space-2);
    border: var(--keyline) solid var(--line);
    border-radius: var(--radius);
    background: var(--surface-sunken);
  }
  .choice:hover:not(:disabled) {
    border-color: var(--ink);
  }
  .choice[aria-checked="true"] {
    border-color: var(--ink);
    background: var(--highlight);
    box-shadow: var(--shadow-print);
  }
  .choice:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }
  .picture {
    position: relative;
    width: var(--tap-size);
    height: var(--tap-size);
  }
  .cross {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    fill: none;
    stroke: var(--ink);
    stroke-width: 2.5;
    stroke-linecap: round;
  }
  .name {
    font-size: var(--text-label);
    font-weight: 700;
  }
</style>
