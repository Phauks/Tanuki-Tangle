<script lang="ts">
  import { CARD_KINDS, CARD_SETS, cardKinds } from "@game/rules";
  import type { CardDefinition, CardId, CardKind, ModuleId, Topology } from "@game/rules";
  import Card from "./Card.svelte";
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
  let open = $state<Record<string, boolean>>({});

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
    <label>
      <input type="radio" name="card-mode" value="random" bind:group={mode} />
      {t("picker.modeRandom")}
    </label>
    <label>
      <input type="radio" name="card-mode" value="chosen" bind:group={mode} />
      {t("picker.modeChosen")}
    </label>
  </div>

  <p class="summary" class:problem={totalUsable < 5}>
    {#if mode === "random"}
      {t("picker.summaryRandom", { count: totalUsable })} {t("picker.dealtRandom")}{modules.includes("knowledge") ? ` ${t("picker.drawPile")}` : ""}
    {:else}
      {t("picker.summaryChosen", { count: totalUsable })}
      {totalUsable < 5 ? t("picker.chooseMore", { count: 5 - totalUsable }) : totalUsable === 5 ? t("picker.exactlyFive") : t("picker.moreThanFive")}
    {/if}
  </p>

  <div class="filters" role="group" aria-label={t("picker.showOnly")}>
    <button type="button" class:active={kindFilter === "all"} onclick={() => (kindFilter = "all")}>{t("picker.allKinds")}</button>
    {#each kindsPresent as kind (kind)}
      <button type="button" class:active={kindFilter === kind} title={tDynamic(`kinds.${kind}.description`, {}, CARD_KINDS[kind].description)} onclick={() => (kindFilter = kind)}>
        {tDynamic(`kinds.${kind}.name`, {}, CARD_KINDS[kind].name)}
      </button>
    {/each}
  </div>

  {#each categories as category (category.id)}
    {@const cards = visible(category)}
    {@const onCount = cards.filter(isOn).length}
    {#if cards.length > 0}
      <div class="category">
        <div class="category-head">
          <label class="category-toggle">
            <input
              type="checkbox"
              checked={onCount === cards.length}
              indeterminate={onCount > 0 && onCount < cards.length}
              onchange={(e) => setCategory(category, (e.currentTarget as HTMLInputElement).checked)}
            />
            <strong>{category.name}</strong>
            <span class="count">{t(mode === "random" ? "picker.countOn" : "picker.countChosen", { on: onCount, total: cards.length })}</span>
          </label>
          <button type="button" class="quiet" onclick={() => (open = { ...open, [category.id]: !open[category.id] })} aria-expanded={!!open[category.id]}>
            {open[category.id] ? t("picker.hideCards") : t("picker.showCards")}
          </button>
        </div>
        <p class="description">{category.description}</p>
        {#if open[category.id]}
          <div class="cards">
            {#each cards as card (card.id)}
              {@const blocked = blockedReason(card)}
              <Card {card} compact selected={isOn(card) && !blocked} dimmed={!isOn(card) || !!blocked} note={blocked ?? (isOn(card) ? (mode === "random" ? t("picker.on") : t("picker.chosen")) : t("picker.off"))} onclick={() => toggleCard(card)} />
            {/each}
          </div>
        {/if}
      </div>
    {/if}
  {/each}
</section>

<style>
  .picker {
    display: grid;
    gap: 0.6rem;
  }
  .mode {
    display: grid;
    gap: 0.25rem;
  }
  .summary {
    margin: 0;
    color: var(--muted);
  }
  .summary.problem {
    color: var(--red);
  }
  .filters {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }
  .filters button {
    padding: 0.2rem 0.6rem;
    font-size: 0.85rem;
  }
  .filters button.active {
    background: var(--ink);
    color: var(--paper-light);
    border-color: var(--ink);
  }
  .category {
    border-top: 1px solid var(--line);
    padding-top: 0.5rem;
  }
  .category-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
  }
  .count,
  .description {
    color: var(--muted);
    font-size: 0.85rem;
  }
  .count {
    margin-left: 0.4rem;
  }
  .description {
    margin: 0.15rem 0 0.4rem 1.6rem;
  }
  .cards {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
</style>
