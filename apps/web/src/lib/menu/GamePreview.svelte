<script lang="ts">
  /**
   * The right side of the main menu: the next game as it will be played,
   * drawn by the game's own animated scene. It follows every choice made on
   * the left (board, rules, cards, colours and animals), even when the
   * chosen cards can't make a game yet: then the board is set up with the
   * base cards.
   */
  import { createInitialState } from "@game/rules";
  import { fade } from "svelte/transition";
  import { motionAllowed } from "../scene/settings.svelte";
  import type { BoardDefinition, CardDefinition, CardSetId, GameState, ModuleId } from "@game/rules";
  import { t } from "../i18n/index.svelte";
  import { buildConfig, resolveChoice } from "../match";
  import SceneBoard from "../scene/SceneBoard.svelte";
  import { seatAnimals, seatColors } from "../seat-colors.svelte";
  import type { Preferences } from "../storage";
  import Panel from "../ui/Panel.svelte";

  interface Props {
    prefs: Preferences;
    maps: BoardDefinition[];
    customCards: CardDefinition[];
  }

  let { prefs, maps, customCards }: Props = $props();

  const board = $derived(resolveChoice(prefs.board, maps));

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

  const none = new Set<string>();
</script>

<Panel title={t("menu.preview")}>
  <div class="preview">
    {#if preview}
      {#key `${prefs.board}:${seatColors.red}:${seatColors.blue}:${seatAnimals.red}`}
        <div class="scene" in:fade={{ duration: motionAllowed() ? 180 : 0 }}>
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
        </div>
      {/key}
    {:else}
      <p class="note">{t("menu.previewNone")}</p>
    {/if}
  </div>
</Panel>

<style>
  .preview {
    display: grid;
    justify-items: center;
    min-width: 0;
    /* The page's width less the menu column, gaps and frames (a percentage can't size the scene's stage). */
    --board-max-w: calc(100vw - var(--menu-column) - 6rem);
    --board-max-h: calc(100dvh - 12rem);
  }
  .scene {
    display: grid;
    justify-items: center;
  }
  .note {
    margin: 0;
    color: var(--muted);
  }
  @media (max-width: 52rem) {
    .preview {
      --board-max-w: calc(100vw - 4rem);
      --board-max-h: 60dvh;
    }
  }
</style>
