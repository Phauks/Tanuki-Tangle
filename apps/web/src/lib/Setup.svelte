<script lang="ts">
  import { MAX_NAME_LENGTH } from "@game/protocol";
  import { MODULE_ORDER, RULE_MODULES, validateConfig } from "@game/rules";
  import { Tabs } from "bits-ui";
  import type { BoardDefinition, CardDefinition, MatchConfig, ModuleId } from "@game/rules";
  import CardPicker from "./CardPicker.svelte";
  import { t, tDynamic } from "./i18n/index.svelte";
  import { LEVEL_ORDER } from "@game/opponent";
  import { buildConfig, resolveChoice } from "./match";
  import type { Preferences } from "./storage";
  import { PLAYER_COLORS, opponentColor, pickMyColor, playerColors, type PlayerColor } from "./seat-colors.svelte";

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
          {#if id === "terrain" && prefs.modules.includes("terrain")}
            <label class="sub-option">
              {t("setup.sinkholeTurns")}
              <input type="number" min="1" max="10" bind:value={prefs.sinkholeTurns} />
            </label>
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
          <div class="field" role="radiogroup" aria-label={t(prefs.opponent === "local" ? "setup.firstColor" : "settings.yourColor")}>
            {t(prefs.opponent === "local" ? "setup.firstColor" : "settings.yourColor")}
            <span class="swatches">
              {#each PLAYER_COLORS as color (color)}
                <button
                  type="button"
                  role="radio"
                  class="swatch"
                  style:--swatch="var(--seat-{color})"
                  aria-checked={playerColors.mine === color}
                  aria-label={t(`colors.${color}`)}
                  title={t(`colors.${color}`)}
                  onclick={() => pickMyColor(color)}
                ></button>
              {/each}
            </span>
          </div>
        {#if prefs.opponent === "online"}
          <span class="hint flush">{t("online.choiceHint")} {t("online.nameInSettings")}</span>
        {:else if prefs.opponent === "computer"}
          <label class="field">
            {t("setup.computerPlays")}
            <select bind:value={prefs.computerSeat}>
              <option value="blue">{t("sides.foxes")}</option>
              <option value="red">{t("sides.tanuki")}</option>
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
          <label class="field">
            {t("setup.computerColor")}
            <select bind:value={prefs.computerColor}>
              <option value="random">{t("setup.colorRandom")}</option>
              {#each PLAYER_COLORS.filter((c) => c !== playerColors.mine) as color (color)}
                <option value={color}>{t(`colors.${color}`)}</option>
              {/each}
            </select>
          </label>
        {:else}
          <span class="hint flush">{t("setup.twoPlayersHint")}</span>
          <div class="field" role="radiogroup" aria-label={t("setup.guestColor")}>
            {t("setup.guestColor")}
            <span class="swatches">
              {#each PLAYER_COLORS.filter((c) => c !== playerColors.mine) as color (color)}
                <button
                  type="button"
                  role="radio"
                  class="swatch"
                  style:--swatch="var(--seat-{color})"
                  aria-checked={opponentColor(prefs.guestColor as PlayerColor) === color}
                  aria-label={t(`colors.${color}`)}
                  title={t(`colors.${color}`)}
                  onclick={() => (prefs.guestColor = color)}
                ></button>
              {/each}
            </span>
          </div>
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
  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
  }
  .swatch {
    width: calc(0.7 * var(--tap-size));
    height: calc(0.7 * var(--tap-size));
    padding: 0;
    border: var(--keyline) solid var(--ink);
    border-radius: 50%;
    background: var(--swatch);
  }
  .swatch[aria-checked="true"] {
    box-shadow: 0 0 0 var(--keyline) var(--paper-light), 0 0 0 calc(2 * var(--keyline)) var(--ink);
  }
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
