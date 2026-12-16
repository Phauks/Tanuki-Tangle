<script lang="ts">
  /**
   * The right side of the main menu: what the next game is played with. The
   * board, the rules in play and the cards, each a tab. The Board tab shows
   * the board as the game itself draws it (the same animated scene), even
   * when the chosen cards can't make a game yet.
   */
  import { MAX_WEAR_LIMIT, MAX_WEAR_PILE, MODULE_ORDER, RULE_MODULES, createInitialState } from "@game/rules";
  import type { BoardDefinition, CardDefinition, CardSetId, GameState, ModuleId } from "@game/rules";
  import { Tabs } from "bits-ui";
  import CardPicker from "../CardPicker.svelte";
  import { t, tDynamic } from "../i18n/index.svelte";
  import { buildConfig, resolveChoice } from "../match";
  import SceneBoard from "../scene/SceneBoard.svelte";
  import Toggle from "../ui/Toggle.svelte";
  import type { Preferences } from "../storage";

  interface Props {
    prefs: Preferences;
    maps: BoardDefinition[];
    customCards: CardDefinition[];
  }

  let { prefs = $bindable(), maps, customCards }: Props = $props();

  let section = $state("board");

  const board = $derived(resolveChoice(prefs.board, maps));

  function toggleModule(id: ModuleId) {
    prefs.modules = prefs.modules.includes(id) ? prefs.modules.filter((m) => m !== id) : [...prefs.modules, id];
  }

  /*
   * The starting position of the game these settings make. Without enough
   * cards for a game, the board is still shown, set up with the base cards.
   */
  const preview = $derived.by((): GameState | null => {
    const built = buildConfig(prefs, maps, customCards);
    const fallback = board
      ? {
          board: prefs.board.startsWith("map:") ? (JSON.parse(JSON.stringify(board)) as BoardDefinition) : board.id,
          cardSets: [board.topology === "hex" ? "hexitama" : "base"] as CardSetId[],
          modules: [] as ModuleId[],
        }
      : null;
    for (const config of [built.config, fallback]) {
      if (!config) continue;
      try {
        return createInitialState(config, "preview");
      } catch {
        // Try the plainer setup.
      }
    }
    return null;
  });

  /** Worn-out cards: how many cards could replace worn-out ones in this setup. Null when the rule is off. */
  const wearSpare = $derived(preview?.modules.wear ? preview.deck.length : null);

  const none = new Set<string>();
  const boards = $derived([
    { value: "classic", name: t("boards.classic") },
    { value: "hexitama", name: t("boards.hexitama") },
    ...maps.map((m) => ({ value: `map:${m.id}`, name: m.name })),
  ]);
</script>

<section class="game-settings" aria-label={t("setup.sections")}>
  <Tabs.Root bind:value={section} class="sections">
    <Tabs.List class="section-list" aria-label={t("setup.sections")}>
      <Tabs.Trigger value="board" class="section-tab">{t("setup.board")}</Tabs.Trigger>
      <Tabs.Trigger value="rules" class="section-tab">{t("setup.rules")}</Tabs.Trigger>
      <Tabs.Trigger value="cards" class="section-tab">{t("setup.cards")}</Tabs.Trigger>
    </Tabs.List>

    <Tabs.Content value="board" class="section-body board-body">
      <div class="board-list" role="radiogroup" aria-label={t("setup.board")}>
        {#each boards as option (option.value)}
          <label class="board-option" class:chosen={prefs.board === option.value}>
            <input type="radio" name="board" value={option.value} bind:group={prefs.board} />
            {option.name}
          </label>
        {/each}
      </div>
      <div class="preview" aria-label={t("menu.preview")}>
        {#if preview}
          {#key prefs.board}
            <SceneBoard
              board={preview.board}
              pieces={preview.pieces}
              events={[]}
              stamp={preview}
              animate={false}
              selected={null}
              targets={none}
              revealTargets={none}
              spiritTargets={none}
              clickable={none}
              ninja={null}
              lastMove={null}
              oncell={() => {}}
            />
          {/key}
        {:else}
          <p class="note">{t("menu.previewNone")}</p>
        {/if}
      </div>
    </Tabs.Content>

    <Tabs.Content value="rules" class="section-body">
      <fieldset>
        <legend class="visually-hidden">{t("setup.rules")}</legend>
        {#each MODULE_ORDER as id (id)}
          <Toggle
            label={tDynamic(`rules.${id}.name`, {}, RULE_MODULES[id].name)}
            hint={tDynamic(`rules.${id}.description`, {}, RULE_MODULES[id].description)}
            checked={prefs.modules.includes(id)}
            onchange={() => toggleModule(id)}
          />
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
            <div class="sub-option wear-pile" role="radiogroup" aria-label={t("setup.wearPile")}>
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
            </div>
            {#if wearSpare !== null}
              <p class="sub-option wear-note">{wearSpare > 0 ? t("setup.wearPileCount", { count: wearSpare }) : t("setup.wearPileEmpty")}</p>
            {/if}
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
  </Tabs.Root>
</section>

<style>
  .game-settings {
    min-width: 0;
    display: grid;
    padding: var(--space-3);
    border: var(--keyline) solid var(--ink);
    border-radius: var(--radius);
    background: var(--surface);
    box-shadow: var(--shadow-print);
  }
  .game-settings :global(.sections) {
    display: grid;
    gap: var(--space-3);
    min-width: 0;
  }
  .game-settings :global(.section-list) {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
    border-bottom: var(--keyline) solid var(--ink);
  }
  .game-settings :global(.section-tab) {
    border: var(--keyline) solid transparent;
    border-bottom: none;
    border-radius: var(--radius) var(--radius) 0 0;
    background: transparent;
    font-weight: 700;
    min-height: var(--tap-size);
    margin-bottom: calc(-1 * var(--keyline));
  }
  .game-settings :global(.section-tab[data-state="active"]) {
    background: var(--tab-active-bg);
    color: var(--tab-active-fg);
    border-color: var(--ink);
  }
  .game-settings :global(.section-body:focus-visible) {
    outline: var(--keyline) solid var(--accent);
  }
  .game-settings :global(.board-body:not([hidden])) {
    display: grid;
    grid-template-columns: minmax(10rem, 14rem) minmax(0, 1fr);
    gap: var(--space-4);
    align-items: start;
  }
  .board-list {
    display: grid;
    gap: var(--space-2);
  }
  .board-option {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-3);
    border: var(--keyline) solid var(--ink);
    border-radius: var(--radius);
    background: var(--surface-sunken);
    cursor: pointer;
  }
  .board-option.chosen {
    background: var(--highlight);
    box-shadow: var(--shadow-print);
  }
  .preview {
    display: grid;
    justify-items: center;
    min-width: 0;
    --board-max-w: 100%;
    --board-max-h: calc(100dvh - 14rem);
  }
  .note {
    margin: 0;
    color: var(--muted);
  }
  fieldset {
    margin: 0;
    padding: 0;
    border: none;
    display: grid;
    gap: var(--space-3);
  }
  .sub-option {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin-left: var(--space-5);
  }
  .sub-option input {
    width: 4rem;
  }
  .sub-option input[type="radio"] {
    width: auto;
  }
  .wear-pile {
    flex-wrap: wrap;
  }
  .wear-note {
    margin-block: 0;
    font-size: var(--text-label);
    color: var(--muted);
  }
  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  @media (max-width: 52rem) {
    .game-settings :global(.board-body) {
      grid-template-columns: minmax(0, 1fr);
    }
    .preview {
      --board-max-h: 60dvh;
    }
  }
</style>
