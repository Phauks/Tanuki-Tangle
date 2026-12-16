<script lang="ts">
  import { CARD_KINDS, CARD_SETS, cardKinds } from "@game/rules";
  import type { CardDefinition, CardId, CardKind, ModuleId, Topology } from "@game/rules";
  import Card from "./Card.svelte";
  import IconButton from "./ui/IconButton.svelte";
  import Tile from "./ui/Tile.svelte";
  import { t, tDynamic } from "./i18n/index.svelte";
  import type { CardMode } from "./storage";

  interface Props {
    topology: Topology;
    modules: ModuleId[];
    customCards: CardDefinition[];
    mode: CardMode;
    disabled: CardId[];
    chosen: CardId[];
  }

  let { topology, modules, customCards, mode = $bindable(), disabled = $bindable(), chosen = $bindable() }: Props = $props();

  let kindFilter = $state<CardKind | "all">("all");
  /** The card set whose cards are shown under the list, if any. */
  let open = $state<string | null>(null);

  interface Category {
    id: string;
    name: string;
    description: string;
    cards: CardDefinition[];
  }

  const categories = $derived.by((): Category[] => {
    const builtIn = Object.entries(CARD_SETS).map(([id, set]) => ({
      id,
      name: tDynamic(`cardSets.${id}.name`, {}, set.name),
      description: tDynamic(`cardSets.${id}.description`, {}, set.description),
      cards: set.cards.filter((c) => c.topology === topology),
    }));
    const custom = {
      id: "custom",
      name: t("cardSets.custom.name"),
      description: t("cardSets.custom.description"),
      cards: customCards.filter((c) => c.topology === topology),
    };
    return [...builtIn, custom].filter((c) => c.cards.length > 0);
  });

  /** Why a card cannot be dealt with the current rules, if it cannot. */
  function blockedReason(card: CardDefinition): string | null {
    if ((card.requires ?? []).some((r) => !modules.includes(r))) return t("picker.needsWind");
    if (modules.includes("onikage") && !card.shuriken) return t("picker.onikageOnly");
    return null;
  }

  function isOn(card: CardDefinition): boolean {
    return mode === "random" ? !disabled.includes(card.id) : chosen.includes(card.id);
  }

  function toggleCard(card: CardDefinition) {
    if (mode === "random") {
      disabled = disabled.includes(card.id) ? disabled.filter((id) => id !== card.id) : [...disabled, card.id];
    } else {
      chosen = chosen.includes(card.id) ? chosen.filter((id) => id !== card.id) : [...chosen, card.id];
    }
  }

  function setCategory(category: Category, on: boolean) {
    const ids = visible(category).map((c) => c.id);
    if (mode === "random") {
      disabled = on ? disabled.filter((id) => !ids.includes(id)) : [...new Set([...disabled, ...ids])];
    } else {
      chosen = on ? [...new Set([...chosen, ...ids])] : chosen.filter((id) => !ids.includes(id));
    }
  }

  function visible(category: Category): CardDefinition[] {
    return category.cards.filter((c) => kindFilter === "all" || cardKinds(c).includes(kindFilter));
  }

  function usableOn(category: Category): number {
    return category.cards.filter((c) => isOn(c) && !blockedReason(c)).length;
  }

  const totalUsable = $derived(categories.reduce((n, c) => n + usableOn(c), 0));
  const kindsPresent = $derived(
    (Object.keys(CARD_KINDS) as CardKind[]).filter((k) => categories.some((c) => c.cards.some((card) => cardKinds(card).includes(k)))),
  );
</script>

<section class="picker" aria-label={t("picker.label")}>
  <div class="mode" role="radiogroup" aria-label={t("picker.modeLabel")}>
    <Tile label={t("picker.modeRandom")} selected={mode === "random"} onclick={() => (mode = "random")} />
    <Tile label={t("picker.modeChosen")} selected={mode === "chosen"} onclick={() => (mode = "chosen")} />
  </div>

  <p class="summary" class:problem={totalUsable < 5}>
    {#if mode === "random"}
      {t("picker.summaryRandom", { count: totalUsable })} {t("picker.dealtRandom")}{modules.includes("knowledge") ? ` ${t("picker.drawPile")}` : ""}
    {:else}
      {t("picker.summaryChosen", { count: totalUsable })}
      {totalUsable < 5 ? t("picker.chooseMore", { count: 5 - totalUsable }) : totalUsable === 5 ? t("picker.exactlyFive") : t("picker.moreThanFive")}
    {/if}
  </p>

  <div class="filters" role="radiogroup" aria-label={t("picker.showOnly")}>
    <button type="button" role="radio" aria-checked={kindFilter === "all"} onclick={() => (kindFilter = "all")}>{t("picker.allKinds")}</button>
    {#each kindsPresent as kind (kind)}
      <button
        type="button"
        role="radio"
        aria-checked={kindFilter === kind}
        title={tDynamic(`kinds.${kind}.description`, {}, CARD_KINDS[kind].description)}
        onclick={() => (kindFilter = kind)}
      >
        {tDynamic(`kinds.${kind}.name`, {}, CARD_KINDS[kind].name)}
      </button>
    {/each}
  </div>

  <div class="categories">
    {#each categories as category (category.id)}
      {@const cards = visible(category)}
      {@const onCount = cards.filter(isOn).length}
      {#if cards.length > 0}
        <div class="category">
          <Tile
            role="checkbox"
            label={category.name}
            description={category.description}
            selected={onCount === cards.length}
            onclick={() => setCategory(category, onCount !== cards.length)}
          >
            {#snippet aside()}{t(mode === "random" ? "picker.countOn" : "picker.countChosen", { on: onCount, total: cards.length })}{/snippet}
          </Tile>
          <IconButton
            icon="view"
            label={`${open === category.id ? t("picker.hideCards") : t("picker.showCards")}: ${category.name}`}
            expanded={open === category.id}
            onclick={() => (open = open === category.id ? null : category.id)}
          />
        </div>
      {/if}
    {/each}
  </div>

  {#each categories as category (category.id)}
    {#if open === category.id}
      <div class="cards" aria-label={category.name}>
        {#each visible(category) as card (card.id)}
          {@const blocked = blockedReason(card)}
          <Card
            {card}
            compact
            selected={isOn(card) && !blocked}
            dimmed={!isOn(card) || !!blocked}
            note={blocked ?? (isOn(card) ? (mode === "random" ? t("picker.on") : t("picker.chosen")) : t("picker.off"))}
            onclick={() => toggleCard(card)}
          />
        {/each}
      </div>
    {/if}
  {/each}
</section>

<style>
  .picker {
    display: grid;
    gap: var(--space-3);
  }
  .mode {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-2);
  }
  .summary {
    margin: 0;
    color: var(--muted);
    font-size: var(--text-small);
  }
  .summary.problem {
    color: var(--red);
  }
  .filters {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
  }
  .filters button {
    min-height: calc(0.8 * var(--tap-size));
    padding: 0 var(--space-3);
    border: var(--keyline) solid var(--line);
    border-radius: var(--tap-size);
    background: var(--surface-sunken);
    font-size: var(--text-small);
  }
  .filters button[aria-checked="true"] {
    background: var(--tab-active-bg);
    color: var(--tab-active-fg);
    border-color: var(--ink);
  }
  .categories {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(var(--tile-min), 1fr));
    gap: var(--space-2);
  }
  .category {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-1);
  }
  .category > :global(.tile) {
    height: 100%;
  }
  .cards {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
