<script lang="ts">
  /**
   * The choices for the next game, in the menu's left column: the players
   * (each mode's own), the board, the rules in play and the cards, each a
   * tab. Every choice is a box you press. The right side of the menu shows
   * the game these choices make (GamePreview.svelte).
   */
  import { MODULE_ORDER, RULE_MODULES, createInitialState } from "@game/rules";
  import type { BoardDefinition, CardDefinition, ModuleId } from "@game/rules";
  import { Tabs } from "bits-ui";
  import { untrack, type Snippet } from "svelte";
  import CardPicker from "../CardPicker.svelte";
  import { t, tDynamic } from "../i18n/index.svelte";
  import { boardSize } from "../board-size";
  import { buildConfig, resolveChoice } from "../match";
  import type { Preferences } from "../storage";
  import Range from "../ui/Range.svelte";
  import Tile from "../ui/Tile.svelte";

  interface Props {
    prefs: Preferences;
    maps: BoardDefinition[];
    customCards: CardDefinition[];
    /** The mode's own player choices, shown as the first tab. */
    players?: Snippet;
  }

  let { prefs = $bindable(), maps, customCards, players }: Props = $props();

  // The first tab: the players when the mode has player choices, else the board.
  let section = $state(untrack(() => (players ? "players" : "board")));

  const board = $derived(resolveChoice(prefs.board, maps));

  function toggleModule(id: ModuleId) {
    prefs.modules = prefs.modules.includes(id) ? prefs.modules.filter((m) => m !== id) : [...prefs.modules, id];
  }

  /** Worn-out cards: how many cards could replace worn-out ones in this setup. Null when the rule is off or no game can start. */
  const wearSpare = $derived.by((): number | null => {
    if (!prefs.modules.includes("wear")) return null;
    const config = buildConfig(prefs, maps, customCards).config;
    if (!config) return null;
    try {
      return createInitialState(config, "preview").deck.length;
    } catch {
      return null;
    }
  });

  const boards = $derived(
    [
      { value: "classic", name: t("boards.classic") },
      { value: "hexitama", name: t("boards.hexitama") },
      ...maps.map((m) => ({ value: `map:${m.id}`, name: m.name })),
    ].map((option) => {
      const definition = resolveChoice(option.value, maps);
      return { ...option, size: definition ? t("boardSize", boardSize(definition)) : "" };
    }),
  );
</script>

<Tabs.Root bind:value={section} class="game-settings">
  <Tabs.List class="section-list" aria-label={t("setup.sections")}>
    {#if players}<Tabs.Trigger value="players" class="section-tab">{t("setup.players")}</Tabs.Trigger>{/if}
    <Tabs.Trigger value="board" class="section-tab">{t("setup.board")}</Tabs.Trigger>
    <Tabs.Trigger value="rules" class="section-tab">{t("setup.rules")}</Tabs.Trigger>
    <Tabs.Trigger value="cards" class="section-tab">{t("setup.cards")}</Tabs.Trigger>
  </Tabs.List>

  {#if players}
    <Tabs.Content value="players" class="section-body">
      {@render players()}
    </Tabs.Content>
  {/if}

  <Tabs.Content value="board" class="section-body">
    <div class="tiles" role="radiogroup" aria-label={t("setup.board")}>
      {#each boards as option (option.value)}
        <Tile label={option.name} selected={prefs.board === option.value} onclick={() => (prefs.board = option.value)}>
          {#snippet aside()}{option.size}{/snippet}
        </Tile>
      {/each}
    </div>
  </Tabs.Content>

  <Tabs.Content value="rules" class="section-body">
    <div class="tiles" role="group" aria-label={t("setup.rules")}>
      {#each MODULE_ORDER as id (id)}
        <Tile
          role="checkbox"
          label={tDynamic(`rules.${id}.name`, {}, RULE_MODULES[id].name)}
          hint={tDynamic(`rules.${id}.description`, {}, RULE_MODULES[id].description)}
          selected={prefs.modules.includes(id)}
          onclick={() => toggleModule(id)}
        />
        {#if id === "hill" && prefs.modules.includes("hill")}
          <div class="sub-option">
            <Range label={t("setup.hillTurnsCount", { count: prefs.hillTurns })} bind:value={prefs.hillTurns} min={1} max={10} step={1} valueText={String(prefs.hillTurns)} />
          </div>
        {/if}
        {#if id === "wear" && prefs.modules.includes("wear")}
          <div class="sub-option wear">
            <Range label={t("setup.wearLimitCount", { count: prefs.wearLimit })} bind:value={prefs.wearLimit} min={1} max={10} step={1} valueText={String(prefs.wearLimit)} />
            <div class="tiles" role="radiogroup" aria-label={t("setup.wearPile")}>
              <Tile label={t("setup.wearPileAll")} selected={prefs.wearPileMode === "all"} onclick={() => (prefs.wearPileMode = "all")} />
              <Tile label={t("setup.wearPileBonus")} selected={prefs.wearPileMode === "bonus"} onclick={() => (prefs.wearPileMode = "bonus")} />
            </div>
            {#if prefs.wearPileMode === "bonus"}
              <Range label={t("setup.wearPileSizeCount", { count: prefs.wearPileSize })} bind:value={prefs.wearPileSize} min={1} max={15} step={1} valueText={String(prefs.wearPileSize)} />
            {/if}
            {#if wearSpare !== null}
              <p class="wear-note">{wearSpare > 0 ? t("setup.wearPileCount", { count: wearSpare }) : t("setup.wearPileEmpty")}</p>
            {/if}
          </div>
        {/if}
      {/each}
    </div>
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
</Tabs.Root>

<style>
  :global(.game-settings) {
    display: grid;
    gap: var(--space-3);
    min-width: 0;
  }
  :global(.game-settings .section-list) {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
    border-bottom: var(--keyline) solid var(--ink);
  }
  :global(.game-settings .section-tab) {
    border: var(--keyline) solid transparent;
    border-bottom: none;
    border-radius: var(--radius) var(--radius) 0 0;
    background: transparent;
    font-weight: 700;
    min-height: var(--tap-size);
    margin-bottom: calc(-1 * var(--keyline));
  }
  :global(.game-settings .section-tab[data-state="active"]) {
    background: var(--tab-active-bg);
    color: var(--tab-active-fg);
    border-color: var(--ink);
  }
  :global(.game-settings .section-body:not([hidden])) {
    display: grid;
    gap: var(--space-3);
    align-content: start;
  }
  :global(.game-settings .section-body:focus-visible) {
    outline: var(--keyline) solid var(--accent);
  }
  .tiles {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(var(--tile-min), 1fr));
    gap: var(--space-1) var(--space-2);
  }
  .sub-option {
    grid-column: 1 / -1;
    padding: 0 var(--space-3) var(--space-2);
  }
  .sub-option.wear {
    display: grid;
    gap: var(--space-2);
  }
  .wear-note {
    margin: 0;
    font-size: var(--text-label);
    color: var(--muted);
  }
</style>
