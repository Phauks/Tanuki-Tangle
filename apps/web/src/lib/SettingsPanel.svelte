<script lang="ts">
  /**
   * The settings: who you are (name and picture), sound, the animated scene,
   * the computer's pace and the language. The main menu shows all of it; the
   * in-game menu leaves out the player section.
   */
  import { MAX_NAME_LENGTH } from "@game/protocol";
  import { LANGUAGES, languageCode, setLanguage, t } from "./i18n/index.svelte";
  import { PAUSE_MAX, PAUSE_MIN, computerPace, setComputerPause } from "./opponent/pace.svelte";
  import { clearPicture, profile, setPictureFromFile } from "./profile.svelte";
  import { PRINT_STYLE_IDS, type PrintStyleId } from "./scene/print";
  import { LOCATION_IDS, type LocationId, setSceneEnabled, setSceneLocation, setSceneStyle, sceneSettings } from "./scene/settings.svelte";
  import type { SoundSettings } from "./storage";

  interface Props {
    levels: SoundSettings;
    /** The player's name, shown to the other player online. */
    name: string;
    /** Show the name and picture section. */
    player?: boolean;
  }

  let { levels = $bindable(), name = $bindable(), player = true }: Props = $props();

  let pictureProblem = $state("");
  async function onPicture(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    pictureProblem = (await setPictureFromFile(file)) ? "" : t("settings.pictureFailed");
  }
</script>

<div class="settings">
  {#if player}<div class="section">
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
  </div>{/if}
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
      <span>{t("scene.location")}</span>
      <select value={sceneSettings.location} disabled={!sceneSettings.enabled} onchange={(e) => setSceneLocation((e.currentTarget as HTMLSelectElement).value as LocationId)}>
        {#each LOCATION_IDS as id (id)}<option value={id}>{t(`scene.locations.${id}`)}</option>{/each}
      </select>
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

<style>
  .settings {
    display: grid;
    gap: var(--space-3);
  }
  .section {
    display: grid;
    gap: var(--space-1);
  }
  .section + .section {
    border-top: var(--keyline) solid var(--line);
    padding-top: var(--space-3);
  }
  .heading {
    font-size: var(--text-label);
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }
  .row:has(input[type="checkbox"]) {
    justify-content: flex-start;
  }
  .row.off {
    opacity: 0.5;
  }
  .row input[type="range"] {
    width: calc(3 * var(--tap-size));
  }
  .hint {
    font-size: var(--text-small);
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
  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
