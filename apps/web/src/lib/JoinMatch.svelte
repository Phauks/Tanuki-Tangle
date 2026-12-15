<script lang="ts">
  /** Joins or watches a friend's online game by its room code. */
  import { MAX_NAME_LENGTH, normalizeRoomCode } from "@game/protocol";
  import { t } from "./i18n/index.svelte";

  interface Props {
    name: string;
    /** Hide the name field when the setup form below already shows one. */
    showName?: boolean;
    onjoin: (code: string, spectate: boolean) => void;
  }

  let { name = $bindable(), showName = true, onjoin }: Props = $props();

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
    <legend>{t("online.join.title")}</legend>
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
  .join {
    max-width: 52rem;
    margin-bottom: 1rem;
  }
  fieldset {
    border: 2px solid var(--line);
    border-radius: 0.6rem;
    padding: 0.6rem 0.9rem;
    background: var(--paper);
  }
  legend {
    font-weight: 600;
    padding: 0 0.3rem;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 0.8rem;
    align-items: end;
  }
  label {
    display: grid;
    gap: 0.2rem;
    font-size: 0.9rem;
  }
  .code {
    text-transform: uppercase;
    letter-spacing: 0.12em;
    width: 9rem;
  }
  .problem {
    color: var(--red);
    margin: 0.4rem 0 0;
  }
</style>
