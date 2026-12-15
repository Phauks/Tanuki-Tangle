<script lang="ts">
  /** Joins or watches a friend's online game by its room code. */
  import { MAX_NAME_LENGTH, normalizeRoomCode } from "@game/protocol";
  import { t } from "./i18n/index.svelte";

  interface Props {
    name: string;
    /** Hide the name field when the setup form below already shows one. */
    showName?: boolean;
    onjoin: (code: string, spectate: boolean) => void;
    /** Hide the box's own title when the page around it already has one. */
    titled?: boolean;
  }

  let { name = $bindable(), showName = true, onjoin, titled = true }: Props = $props();

  let typed = $state("");
  let problem = $state("");

  function go(spectate: boolean) {
    const code = normalizeRoomCode(typed);
    if (!code) {
      problem = t("online.join.badCode");
      return;
    }
    problem = "";
    onjoin(code, spectate);
  }
</script>

<form
  class="join"
  onsubmit={(e) => {
    e.preventDefault();
    go(false);
  }}
>
  <fieldset>
    <legend class:visually-hidden={!titled}>{t("online.join.title")}</legend>
    <div class="row">
      <label>
        {t("online.join.code")}
        <input
          class="code"
          bind:value={typed}
          placeholder={t("online.join.codePlaceholder")}
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          maxlength="12"
        />
      </label>
      {#if showName}
        <label>
          {t("online.yourName")}
          <input bind:value={name} placeholder={t("online.namePlaceholder")} maxlength={MAX_NAME_LENGTH} />
        </label>
      {/if}
      <button type="submit">{t("online.join.play")}</button>
      <button type="button" class="quiet" onclick={() => go(true)}>{t("online.join.watch")}</button>
    </div>
    {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
  </fieldset>
</form>

<style>
  fieldset {
    border: var(--keyline) solid var(--ink);
    border-radius: var(--radius);
    padding: var(--space-3);
    background: var(--surface-sunken);
    box-shadow: var(--shadow-print);
    margin: 0;
  }
  legend {
    font-weight: 600;
    padding: 0 var(--space-1);
  }
  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-3);
    align-items: end;
  }
  label {
    display: grid;
    gap: var(--space-1);
    font-size: var(--text-small);
  }
  .code {
    text-transform: uppercase;
    letter-spacing: 0.12em;
    width: 9rem;
  }
  .problem {
    color: var(--red);
    margin: var(--space-2) 0 0;
  }
</style>
