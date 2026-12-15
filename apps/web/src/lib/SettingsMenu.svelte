<script lang="ts">
  import { LANGUAGES, languageCode, setLanguage, t } from "./i18n/index.svelte";
  import { PAUSE_MAX, PAUSE_MIN, computerPace, setComputerPause } from "./opponent/pace.svelte";
  import { PRINT_STYLE_IDS, type PrintStyleId } from "./scene/print";
  import { setPaintedBoard, setSceneEnabled, setSceneStyle, sceneSettings } from "./scene/settings.svelte";
  import { session } from "./session.svelte";
  import type { SoundSettings } from "./storage";

  interface Props {
    levels: SoundSettings;
  }

  let { levels = $bindable() }: Props = $props();

  let open = $state(false);
  let confirmConcede = $state(false);
  let root: HTMLDivElement | undefined = $state();

  function toggle() {
    open = !open;
    confirmConcede = false;
  }

  function concede() {
    if (!confirmConcede) {
      confirmConcede = true;
      return;
    }
    session.concede?.();
    confirmConcede = false;
    open = false;
  }

  function onWindowPointer(e: PointerEvent) {
    if (open && root && !root.contains(e.target as Node)) open = false;
  }

  function onWindowKey(e: KeyboardEvent) {
    if (open && e.key === "Escape") open = false;
  }
</script>

<svelte:window onpointerdown={onWindowPointer} onkeydown={onWindowKey} />

<div class="settings-menu" bind:this={root}>
  <button type="button" class="cog" aria-label={t("settings.label")} title={t("settings.label")} aria-expanded={open} aria-haspopup="true" onclick={toggle}>
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M19.4 13a7.5 7.5 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 0 0-1.7-1L15 3h-4l-.4 2.9a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.5 7.5 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.4 7.4 0 0 0 1.7 1L11 21h4l.4-2.9a7.4 7.4 0 0 0 1.7-1l2.5 1 2-3.5z"
      />
      <circle cx="13" cy="12" r="3" />
    </svg>
  </button>

  {#if open}
    <div class="panel" role="dialog" aria-label={t("settings.label")}>
      {#if session.concede}
        <div class="section">
          <button type="button" class="danger" onclick={concede}>
            {confirmConcede ? t("settings.concedeConfirm") : t("settings.concede")}
          </button>
        </div>
      {/if}
      <div class="section">
        <span class="heading">{t("sound.label")}</span>
        <label class="row">
          <input type="checkbox" checked={!levels.muted} onchange={(e) => (levels.muted = !(e.currentTarget as HTMLInputElement).checked)} />
          {t("settings.soundOn")}
        </label>
        <label class="row" class:off={levels.muted}>
          <span>{t("sound.music")}</span>
          <input type="range" min="0" max="1" step="0.05" bind:value={levels.music} disabled={levels.muted} />
        </label>
        <label class="row" class:off={levels.muted}>
          <span>{t("sound.effects")}</span>
          <input type="range" min="0" max="1" step="0.05" bind:value={levels.effects} disabled={levels.muted} />
        </label>
      </div>
      <div class="section">
        <span class="heading">{t("scene.label")}</span>
        <label class="row">
          <input type="checkbox" checked={sceneSettings.enabled} onchange={(e) => setSceneEnabled((e.currentTarget as HTMLInputElement).checked)} />
          {t("settings.sceneOn")}
        </label>
        <label class="row" class:off={!sceneSettings.enabled}>
          <span>{t("scene.look")}</span>
          <select value={sceneSettings.style} disabled={!sceneSettings.enabled} onchange={(e) => setSceneStyle((e.currentTarget as HTMLSelectElement).value as PrintStyleId)}>
            {#each PRINT_STYLE_IDS as id (id)}<option value={id}>{t(`scene.looks.${id}`)}</option>{/each}
          </select>
        </label>
        <label class="row" class:off={!sceneSettings.enabled}>
          <input type="checkbox" checked={sceneSettings.paintedBoard} disabled={!sceneSettings.enabled} onchange={(e) => setPaintedBoard((e.currentTarget as HTMLInputElement).checked)} />
          {t("scene.paintedBoard")}
        </label>
      </div>
      <div class="section">
        <span class="heading">{t("settings.computer")}</span>
        <label class="row">
          <span>{t("settings.computerPause")}</span>
          <input
            type="range"
            min={PAUSE_MIN}
            max={PAUSE_MAX}
            step="0.25"
            value={computerPace.seconds}
            oninput={(e) => setComputerPause(Number((e.currentTarget as HTMLInputElement).value))}
          />
        </label>
        <span class="hint">{t("settings.computerPauseValue", { count: computerPace.seconds, seconds: computerPace.seconds })}</span>
      </div>
      {#if LANGUAGES.length > 1}
        <div class="section">
          <label class="row">
            <span>{t("nav.language")}</span>
            <select value={languageCode()} onchange={(e) => setLanguage((e.currentTarget as HTMLSelectElement).value)}>
              {#each LANGUAGES as language (language.code)}<option value={language.code}>{language.name}</option>{/each}
            </select>
          </label>
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .settings-menu {
    position: relative;
  }
  .cog {
    display: grid;
    place-items: center;
    width: 2.4rem;
    height: 2.4rem;
    padding: 0;
    border-radius: 50%;
  }
  .cog svg {
    width: 1.4rem;
    height: 1.4rem;
    fill: none;
    stroke: var(--ink);
    stroke-width: 1.6;
    stroke-linejoin: round;
  }
  .cog[aria-expanded="true"] {
    background: var(--ink);
  }
  .cog[aria-expanded="true"] svg {
    stroke: var(--paper-light);
  }
  .panel {
    position: absolute;
    right: 0;
    top: calc(100% + 0.4rem);
    z-index: 50;
    min-width: 15rem;
    display: grid;
    gap: 0.6rem;
    padding: 0.8rem;
    border: 2px solid var(--line);
    border-radius: 0.6rem;
    background: var(--paper-light);
    box-shadow: 0 0.3rem 1rem rgb(43 38 34 / 0.18);
  }
  .section {
    display: grid;
    gap: 0.35rem;
  }
  .section + .section {
    border-top: 1px solid var(--line);
    padding-top: 0.6rem;
  }
  .heading {
    font-size: 0.75rem;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
    font-size: 0.95rem;
  }
  .row:has(input[type="checkbox"]) {
    justify-content: flex-start;
  }
  .row.off {
    opacity: 0.5;
  }
  .row input[type="range"] {
    width: 8rem;
  }
  .hint {
    font-size: smaller;
    color: var(--muted);
  }
  .danger {
    width: 100%;
    color: var(--red);
    border-color: var(--red);
    font-weight: 600;
  }
</style>
