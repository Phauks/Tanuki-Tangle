<script lang="ts">
  import { LANGUAGES, languageCode, setLanguage, t } from "./i18n/index.svelte";
  import { PAUSE_MAX, PAUSE_MIN, computerPace, setComputerPause } from "./opponent/pace.svelte";
  import { PRINT_STYLE_IDS, type PrintStyleId } from "./scene/print";
  import { setPaintedBoard, setSceneEnabled, setSceneStyle, sceneSettings } from "./scene/settings.svelte";
  import { session } from "./session.svelte";
  import type { SoundSettings } from "./storage";
  import { MAX_NAME_LENGTH } from "@game/protocol";
  import { clearPicture, profile, setPictureFromFile } from "./profile.svelte";
  import { PLAYER_COLORS, pickColor, playerColors } from "./seat-colors.svelte";

  interface Props {
    levels: SoundSettings;
    /** The player's name, shown to the other player online. */
    name: string;
  }

  let { levels = $bindable(), name = $bindable() }: Props = $props();

  let pictureProblem = $state("");
  async function onPicture(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    pictureProblem = (await setPictureFromFile(file)) ? "" : t("settings.pictureFailed");
  }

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
      <div class="section">
        <span class="heading">{t("settings.player")}</span>
        <div class="player">
          <label class="avatar" title={t("settings.pictureChoose")}>
            {#if profile.picture}
              <img src={profile.picture} alt={t("settings.picture")} />
            {:else}
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="9" r="4" /><path d="M4 21c1-4 4.5-6 8-6s7 2 8 6" /></svg>
            {/if}
            <input type="file" accept="image/*" class="visually-hidden" onchange={onPicture} aria-label={t("settings.pictureChoose")} />
          </label>
          <label class="name-field">
            <span>{t("online.yourName")}</span>
            <input bind:value={name} placeholder={t("online.namePlaceholder")} maxlength={MAX_NAME_LENGTH} />
          </label>
        </div>
        {#if profile.picture}
          <button type="button" class="quiet small-button" onclick={clearPicture}>{t("settings.pictureRemove")}</button>
        {/if}
        {#if pictureProblem}<span class="hint problem">{pictureProblem}</span>{/if}
        {#each [["mine", "settings.yourColor"], ["theirs", "settings.theirColor"]] as const as [who, label] (who)}
          <div class="colors" role="radiogroup" aria-label={t(label)}>
            <span class="color-label">{t(label)}</span>
            <span class="swatches">
              {#each PLAYER_COLORS as color (color)}
                {@const taken = playerColors[who === "mine" ? "theirs" : "mine"] === color}
                <button
                  type="button"
                  role="radio"
                  class="swatch"
                  class:taken
                  style:--swatch="var(--seat-{color})"
                  aria-checked={playerColors[who] === color}
                  aria-label={t(`colors.${color}`) + (taken ? " " + t("settings.colorSwap") : "")}
                  title={t(`colors.${color}`) + (taken ? " " + t("settings.colorSwap") : "")}
                  onclick={() => pickColor(who, color)}
                ></button>
              {/each}
            </span>
          </div>
        {/each}
      </div>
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
      <!-- Shown even with one language, so players know where to find it. -->
      {#if LANGUAGES.length > 0}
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
    width: min(20rem, calc(100vw - 2 * var(--space-4)));
    max-height: calc(100dvh - 6rem);
    overflow: auto;
    display: grid;
    gap: var(--space-2);
    padding: var(--space-3);
    border: var(--keyline) solid var(--ink);
    border-radius: var(--radius);
    background: var(--surface);
    box-shadow: var(--shadow-print);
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
  .player {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .avatar {
    position: relative;
    flex: none;
    width: calc(1.4 * var(--tap-size));
    height: calc(1.4 * var(--tap-size));
    display: grid;
    place-items: center;
    overflow: hidden;
    border: var(--keyline) solid var(--ink);
    border-radius: 50%;
    background: var(--surface-sunken);
    cursor: pointer;
  }
  .avatar:focus-within {
    outline: var(--keyline) solid var(--accent);
  }
  .avatar img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .avatar svg {
    width: 70%;
    fill: none;
    stroke: var(--muted);
    stroke-width: 1.6;
  }
  .name-field {
    display: grid;
    gap: var(--space-1);
    flex: 1;
    font-size: var(--text-small);
  }
  .name-field input {
    min-width: 0;
  }
  .small-button {
    justify-self: start;
    padding: var(--space-1) var(--space-2);
    font-size: var(--text-small);
  }
  .problem {
    color: var(--red);
  }
  .colors {
    display: grid;
    gap: var(--space-1);
  }
  .color-label {
    font-size: var(--text-small);
  }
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
  .swatch.taken {
    opacity: 0.45;
  }
  .swatch[aria-checked="true"] {
    opacity: 1;
    box-shadow: 0 0 0 var(--keyline) var(--paper-light), 0 0 0 calc(2 * var(--keyline)) var(--ink);
  }
  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .danger {
    width: 100%;
    color: var(--red);
    border-color: var(--red);
    font-weight: 600;
  }
</style>
