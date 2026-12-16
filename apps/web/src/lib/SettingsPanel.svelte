<script lang="ts">
  /**
   * The settings: who you are (name and picture), sound, Assist, the animated scene,
   * the computer's pace and the language. The main menu shows all of it; the
   * in-game menu leaves out the player section.
   */
  import { MAX_NAME_LENGTH } from "@game/protocol";
  import { LANGUAGES, languageCode, setLanguage, t } from "./i18n/index.svelte";
  import { assist, setAssist } from "./assist.svelte";
  import { PAUSE_MAX, PAUSE_MIN, computerPace, setComputerPause } from "./opponent/pace.svelte";
  import { clearPicture, profile, setPictureFromFile } from "./profile.svelte";
  import { PRINT_STYLE_IDS, type PrintStyleId } from "./scene/print";
  import {
    LOCATION_IDS,
    type LocationId,
    TILT_MAX,
    TILT_STEP,
    setSceneEnabled,
    setSceneLocation,
    setSceneStyle,
    setSceneTilt,
    sceneSettings,
  } from "./scene/settings.svelte";
  import type { SoundSettings } from "./storage";
  import Dropdown from "./ui/Dropdown.svelte";
  import Range from "./ui/Range.svelte";
  import Toggle from "./ui/Toggle.svelte";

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
    <Toggle label={t("settings.soundOn")} checked={!levels.muted} onchange={(on) => (levels.muted = !on)} />
    <Range label={t("sound.music")} bind:value={levels.music} disabled={levels.muted} />
    <Range label={t("sound.effects")} bind:value={levels.effects} disabled={levels.muted} />
  </div>
  <div class="section">
    <span class="heading">{t("assist.heading")}</span>
    <Toggle label={t("assist.toggle")} hint={t("assist.hint")} checked={assist.on} onchange={setAssist} />
  </div>
  <div class="section">
    <span class="heading">{t("scene.label")}</span>
    <Toggle label={t("settings.sceneOn")} checked={sceneSettings.enabled} onchange={setSceneEnabled} />
    <Dropdown
      label={t("scene.look")}
      value={sceneSettings.style}
      items={PRINT_STYLE_IDS.map((id) => ({ value: id, label: t(`scene.looks.${id}`) }))}
      disabled={!sceneSettings.enabled}
      onchange={(id) => setSceneStyle(id as PrintStyleId)}
    />
    <Dropdown
      label={t("scene.location")}
      value={sceneSettings.location}
      items={LOCATION_IDS.map((id) => ({ value: id, label: t(`scene.locations.${id}`) }))}
      disabled={!sceneSettings.enabled}
      onchange={(id) => setSceneLocation(id as LocationId)}
    />
    <Range
      label={t("scene.tilt")}
      bind:value={() => sceneSettings.tilt, setSceneTilt}
      min={0}
      max={TILT_MAX}
      step={TILT_STEP}
      disabled={!sceneSettings.enabled}
      valueText={sceneSettings.tilt === 0 ? t("scene.tiltStraight") : t("scene.tiltValue", { degrees: sceneSettings.tilt })}
    />
    <span class="hint">{sceneSettings.tilt === 0 ? t("scene.tiltStraight") : t("scene.tiltValue", { degrees: sceneSettings.tilt })}</span>
  </div>
  <div class="section">
    <span class="heading">{t("settings.computer")}</span>
    <Range
      label={t("settings.computerPause")}
      bind:value={() => computerPace.seconds, setComputerPause}
      min={PAUSE_MIN}
      max={PAUSE_MAX}
      step={0.25}
      valueText={t("settings.computerPauseValue", { count: computerPace.seconds, seconds: computerPace.seconds })}
    />
    <span class="hint">{t("settings.computerPauseValue", { count: computerPace.seconds, seconds: computerPace.seconds })}</span>
  </div>
  <!-- Shown even with one language, so players know where to find it. -->
  {#if LANGUAGES.length > 0}
    <div class="section">
      <Dropdown
        label={t("nav.language")}
        value={languageCode()}
        items={LANGUAGES.map((language) => ({ value: language.code, label: language.name }))}
        onchange={setLanguage}
      />
    </div>
  {/if}
</div>

<style>
  /* One column in the narrow in-game Menu, two side by side where there is room (the main menu). */
  .settings {
    columns: 2 var(--settings-column);
    column-gap: var(--space-5);
  }
  .section {
    display: grid;
    gap: var(--space-1);
    break-inside: avoid;
    margin-bottom: var(--space-3);
  }
  .section + .section {
    border-top: var(--keyline) solid var(--line);
    padding-top: var(--space-2);
  }
  .heading {
    font-size: var(--text-label);
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.06em;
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
