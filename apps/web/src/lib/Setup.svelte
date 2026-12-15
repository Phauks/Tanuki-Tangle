<script lang="ts">
  import { MAX_NAME_LENGTH } from "@game/protocol";
  import { MAX_WEAR_LIMIT, MAX_WEAR_PILE, MODULE_ORDER, RULE_MODULES, validateConfig } from "@game/rules";
  import { Tabs } from "bits-ui";
  import type { BoardDefinition, CardDefinition, MatchConfig, ModuleId } from "@game/rules";
  import CardPicker from "./CardPicker.svelte";
  import { t, tDynamic } from "./i18n/index.svelte";
  import { LEVEL_ORDER } from "@game/opponent";
  import { buildConfig, resolveChoice } from "./match";
  import type { Preferences } from "./storage";

  interface Props {
    prefs: Preferences;
    maps: BoardDefinition[];
    customCards: CardDefinition[];
    onstart: (config: MatchConfig) => void;
    /** An online room is being made. */
    busy?: boolean;
    /** Why the last online room couldn't be made. */
    failure?: string;
  }

  let { prefs = $bindable(), maps, customCards, onstart, busy = false, failure = "" }: Props = $props();

  const board = $derived(resolveChoice(prefs.board, maps));
  const built = $derived(buildConfig(prefs, maps, customCards));
  // The engine checks the config too; its reason is for developers, so the player sees a translated one.
  const problem = $derived(
    !built.config ? (built.usableCount < 5 ? t("setup.tooFewCards") : t("setup.cannotStart")) : validateConfig(built.config).length ? t("setup.cannotStart") : "",
  );

  /**
   * Worn-out cards: how many cards could replace worn-out ones. Without the
   * draft, five are dealt; the draft also deals five. Null when the rule is off.
   */
  const wearSpare = $derived.by(() => {
    if (!prefs.modules.includes("wear") || !built.config) return null;
    const leftover = Math.max(0, built.usableCount - 5);
    return prefs.wearPileMode === "bonus" ? Math.min(leftover, Math.max(1, Math.round(prefs.wearPileSize) || 1)) : leftover;
  });

  /** Which part of the setup is open, like the sections of a game's options screen. */
  let section = $state("board");

  function toggleModule(id: ModuleId) {
    prefs.modules = prefs.modules.includes(id) ? prefs.modules.filter((m) => m !== id) : [...prefs.modules, id];
  }

  function start() {
    if (built.config && !problem) onstart($state.snapshot(built.config) as MatchConfig);
  }
</script>

<section class="setup">
  <Tabs.Root bind:value={section} class="sections">
    <Tabs.List class="section-list" aria-label={t("setup.sections")}>
      <Tabs.Trigger value="board" class="section-tab">{t("setup.board")}</Tabs.Trigger>
      <Tabs.Trigger value="rules" class="section-tab">{t("setup.rules")}</Tabs.Trigger>
      <Tabs.Trigger value="cards" class="section-tab">{t("setup.cards")}</Tabs.Trigger>
      <Tabs.Trigger value="players" class="section-tab">{t("setup.players")}</Tabs.Trigger>
    </Tabs.List>

    <Tabs.Content value="board" class="section-body">
      <fieldset>
        <legend class="visually-hidden">{t("setup.board")}</legend>
        <label><input type="radio" name="board" value="classic" bind:group={prefs.board} /> {t("boards.classic")}</label>
        <label><input type="radio" name="board" value="hexitama" bind:group={prefs.board} /> {t("boards.hexitama")}</label>
        {#if maps.length}
          <span class="sub">{t("setup.yourMaps")}</span>
          {#each maps as map (map.id)}
            <label><input type="radio" name="board" value="map:{map.id}" bind:group={prefs.board} /> {map.name}</label>
          {/each}
        {/if}
      </fieldset>
    </Tabs.Content>

    <Tabs.Content value="rules" class="section-body">
      <fieldset>
        <legend class="visually-hidden">{t("setup.rules")}</legend>
        {#each MODULE_ORDER as id (id)}
          <label>
            <input type="checkbox" checked={prefs.modules.includes(id)} onchange={() => toggleModule(id)} />
            {tDynamic(`rules.${id}.name`, {}, RULE_MODULES[id].name)}
            <span class="hint">{tDynamic(`rules.${id}.description`, {}, RULE_MODULES[id].description)}</span>
          </label>
          {#if id === "hill" && prefs.modules.includes("hill")}
            <label class="sub-option">
              {t("setup.hillTurns")}
              <input type="number" min="1" max="20" bind:value={prefs.hillTurns} />
            </label>
          {/if}
          {#if id === "wear" && prefs.modules.includes("wear")}
            <label class="sub-option">
              {t("setup.wearLimit")}
              <input type="number" min="1" max={MAX_WEAR_LIMIT} bind:value={prefs.wearLimit} />
            </label>
            <div class="sub-option" role="radiogroup" aria-label={t("setup.wearPile")}>
              <span>{t("setup.wearPile")}</span>
              <label><input type="radio" name="wear-pile" value="all" bind:group={prefs.wearPileMode} /> {t("setup.wearPileAll")}</label>
              <label>
                <input type="radio" name="wear-pile" value="bonus" bind:group={prefs.wearPileMode} />
                {t("setup.wearPileBonus")}
                <input
                  type="number"
                  min="1"
                  max={MAX_WEAR_PILE}
                  bind:value={prefs.wearPileSize}
                  disabled={prefs.wearPileMode !== "bonus"}
                  aria-label={t("setup.wearPileSize")}
                />
              </label>
              {#if wearSpare !== null}<span class="hint flush">{wearSpare > 0 ? t("setup.wearPileCount", { count: wearSpare }) : t("setup.wearPileEmpty")}</span>{/if}
            </div>
          {/if}
        {/each}
      </fieldset>
    </Tabs.Content>

    <Tabs.Content value="cards" class="section-body">
      {#if board}
        <CardPicker
          topology={board.topology}
          modules={prefs.modules}
          {customCards}
          bind:mode={prefs.cardMode}
          bind:disabled={prefs.disabledCards}
          bind:chosen={prefs.chosenCards}
        />
      {/if}
    </Tabs.Content>

    <Tabs.Content value="players" class="section-body">
      <fieldset>
        <legend class="visually-hidden">{t("setup.players")}</legend>
        {#if prefs.opponent === "online"}
          <label class="field">
            {t("online.yourName")}
            <input bind:value={prefs.playerName} placeholder={t("online.namePlaceholder")} maxlength={MAX_NAME_LENGTH} />
          </label>
          <span class="hint flush">{t("online.choiceHint")}</span>
        {:else if prefs.opponent === "computer"}
          <label class="field">
            {t("setup.computerPlays")}
            <select bind:value={prefs.computerSeat}>
              <option value="blue">{t("setup.blueTop")}</option>
              <option value="red">{t("setup.redBottom")}</option>
            </select>
          </label>
          <label class="field">
            {t("opponent.difficulty")}
            <select bind:value={prefs.level}>
              {#each LEVEL_ORDER as id (id)}
                <option value={id}>{t(`opponent.levels.${id}`)}</option>
              {/each}
            </select>
          </label>
          <span class="hint flush">{t(`opponent.hints.${prefs.level}`)}</span>
        {:else}
          <span class="hint flush">{t("setup.twoPlayersHint")}</span>
        {/if}
      </fieldset>
    </Tabs.Content>
  </Tabs.Root>

  {#if problem || failure}<p class="problem">{problem || failure}</p>{/if}
  <button class="primary start" type="button" disabled={!!problem || busy} onclick={start}>
    {#if prefs.opponent !== "online"}{t("setup.start")}{:else if busy}{t("online.creating")}{:else}{t("online.create")}{/if}
  </button>
</section>

<style>
  .setup {
    display: grid;
    gap: var(--space-3);
  }
  .setup :global(.sections) {
    display: grid;
    gap: var(--space-3);
  }
  .setup :global(.section-list) {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
    border-bottom: var(--keyline) solid var(--ink);
  }
  .setup :global(.section-tab) {
    border: var(--keyline) solid transparent;
    border-bottom: none;
    border-radius: var(--radius) var(--radius) 0 0;
    background: transparent;
    font-weight: 700;
    min-height: var(--tap-size);
    margin-bottom: calc(-1 * var(--keyline));
  }
  .setup :global(.section-tab[data-state="active"]) {
    background: var(--tab-active-bg);
    color: var(--tab-active-fg);
    border-color: var(--ink);
  }
  .setup :global(.section-body:focus-visible) {
    outline: var(--keyline) solid var(--accent);
  }
  fieldset {
    border: var(--keyline) solid var(--ink);
    border-radius: var(--radius);
    padding: var(--space-3) var(--space-3);
    display: grid;
    gap: var(--space-2);
    background: var(--surface);
    box-shadow: var(--shadow-print);
    margin: 0;
  }
  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .sub {
    margin-top: var(--space-1);
    font-size: var(--text-label);
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }
  .sub-option {
    margin-left: var(--space-5);
    font-size: var(--text-small);
  }
  .sub-option input {
    width: 3.5rem;
    font: inherit;
  }
  .sub-option input[type="radio"] {
    width: auto;
  }
  div.sub-option {
    display: grid;
    gap: var(--space-1);
  }
  .field {
    display: grid;
    gap: var(--space-1);
  }
  .hint {
    display: block;
    margin-left: var(--space-5);
    font-size: var(--text-label);
    color: var(--muted);
  }
  .hint.flush {
    margin-left: 0;
  }
  .problem {
    color: var(--red);
    margin: 0;
  }
  .start {
    justify-self: stretch;
    min-height: calc(1.4 * var(--tap-size));
    font-size: var(--text-status);
    box-shadow: var(--shadow-print);
  }
</style>
