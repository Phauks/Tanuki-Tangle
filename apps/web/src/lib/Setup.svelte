<script lang="ts">
  import { MAX_NAME_LENGTH } from "@game/protocol";
  import { MODULE_ORDER, RULE_MODULES, validateConfig } from "@game/rules";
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

  function toggleModule(id: ModuleId) {
    prefs.modules = prefs.modules.includes(id) ? prefs.modules.filter((m) => m !== id) : [...prefs.modules, id];
  }

  function start() {
    if (built.config && !problem) onstart($state.snapshot(built.config) as MatchConfig);
  }
</script>

<section class="setup">
  <fieldset>
    <legend>{t("setup.board")}</legend>
    <label><input type="radio" name="board" value="classic" bind:group={prefs.board} /> {t("boards.classic")}</label>
    <label><input type="radio" name="board" value="hexitama" bind:group={prefs.board} /> {t("boards.hexitama")}</label>
    {#if maps.length}
      <span class="sub">{t("setup.yourMaps")}</span>
      {#each maps as map (map.id)}
        <label><input type="radio" name="board" value="map:{map.id}" bind:group={prefs.board} /> {map.name}</label>
      {/each}
    {/if}
  </fieldset>

  <fieldset>
    <legend>{t("setup.rules")}</legend>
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
    {/each}
  </fieldset>

  <fieldset>
    <legend>{t("setup.cards")}</legend>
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
  </fieldset>

  <fieldset>
    <legend>{t("setup.players")}</legend>
    <label><input type="radio" name="opponent" value="computer" bind:group={prefs.opponent} /> {t("setup.againstComputer")}</label>
    <label><input type="radio" name="opponent" value="local" bind:group={prefs.opponent} /> {t("setup.twoPlayers")}</label>
    <label>
      <input type="radio" name="opponent" value="online" bind:group={prefs.opponent} /> {t("online.choice")}
      <span class="hint">{t("online.choiceHint")}</span>
    </label>
    {#if prefs.opponent === "online"}
      <label>
        {t("online.yourName")}
        <input bind:value={prefs.playerName} placeholder={t("online.namePlaceholder")} maxlength={MAX_NAME_LENGTH} />
      </label>
    {/if}
    {#if prefs.opponent === "computer"}
      <label>
        {t("setup.computerPlays")}
        <select bind:value={prefs.computerSeat}>
          <option value="blue">{t("setup.blueTop")}</option>
          <option value="red">{t("setup.redBottom")}</option>
        </select>
      </label>
      <label>
        {t("opponent.difficulty")}
        <select bind:value={prefs.level}>
          {#each LEVEL_ORDER as id (id)}
            <option value={id}>{t(`opponent.levels.${id}`)}</option>
          {/each}
        </select>
      </label>
      <span class="hint">{t(`opponent.hints.${prefs.level}`)}</span>
    {/if}
  </fieldset>

  {#if problem || failure}<p class="problem">{problem || failure}</p>{/if}
  <button class="primary" type="button" disabled={!!problem || busy} onclick={start}>
    {#if prefs.opponent !== "online"}{t("setup.start")}{:else if busy}{t("online.creating")}{:else}{t("online.create")}{/if}
  </button>
</section>

<style>
  .setup {
    display: grid;
    gap: 1rem;
    max-width: 52rem;
  }
  fieldset {
    border: 2px solid var(--line);
    border-radius: 0.6rem;
    padding: 0.6rem 0.9rem;
    display: grid;
    gap: 0.35rem;
    background: var(--paper);
  }
  legend {
    font-weight: 600;
    padding: 0 0.3rem;
  }
  .sub {
    margin-top: 0.3rem;
    font-size: 0.8rem;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }
  .sub-option {
    margin-left: 1.6rem;
    font-size: 0.9rem;
  }
  .sub-option input {
    width: 3.5rem;
    font: inherit;
  }
  .hint {
    display: block;
    margin-left: 1.6rem;
    font-size: 0.8rem;
    color: var(--muted);
  }
  .problem {
    color: var(--red);
    margin: 0;
  }
</style>
