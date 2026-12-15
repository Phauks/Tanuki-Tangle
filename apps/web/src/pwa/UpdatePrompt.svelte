<script lang="ts">
  // Registers the service worker and tells the player when the game can run
  // offline, or when a new version is ready. Updates wait for the player, so a
  // reload never lands in the middle of a game.
  import { useRegisterSW } from "virtual:pwa-register/svelte";
  import { t } from "../lib/i18n/index.svelte";

  /** How often an open game checks the server for a new version. */
  const UPDATE_CHECK_MS = 60 * 60 * 1000;

  const { needRefresh, offlineReady, updateServiceWorker } = useRegisterSW({
    onRegisteredSW(swUrl, registration) {
      if (!registration) return;
      setInterval(async () => {
        if (registration.installing || !navigator.onLine) return;
        // Skip the check when the server can't be reached, so offline play stays quiet.
        const response = await fetch(swUrl, { cache: "no-store" }).catch(() => undefined);
        if (response?.ok) await registration.update();
      }, UPDATE_CHECK_MS);
    },
    onRegisterError(error) {
      console.error("The service worker could not be registered", error);
    },
  });

  $effect(() => {
    if (!$offlineReady) return;
    const timer = setTimeout(() => offlineReady.set(false), 5000);
    return () => clearTimeout(timer);
  });

  function reload() {
    // On the very first visit the page isn't run by a service worker yet, so a
    // new version starts straight away and a plain reload is enough.
    if (navigator.serviceWorker.controller) void updateServiceWorker(true);
    else location.reload();
  }

  function dismiss() {
    needRefresh.set(false);
    offlineReady.set(false);
  }
</script>

{#if $needRefresh || $offlineReady}
  <div class="update-toast" role="status" aria-live="polite">
    {#if $needRefresh}
      <span>{t("update.ready")}</span>
      <button type="button" onclick={reload}>{t("update.reload")}</button>
      <button type="button" class="quiet" onclick={dismiss}>{t("update.later")}</button>
    {:else}
      <span>{t("update.offline")}</span>
      <button type="button" class="quiet" onclick={dismiss}>{t("update.close")}</button>
    {/if}
  </div>
{/if}

<style>
  .update-toast {
    position: fixed;
    right: 1rem;
    bottom: calc(1rem + env(safe-area-inset-bottom));
    z-index: 1000;
    display: flex;
    align-items: center;
    gap: 0.6rem;
    max-width: calc(100vw - 2rem);
    padding: 0.6rem 0.8rem;
    border: 2px solid var(--line, #c9b99a);
    border-radius: 0.6rem;
    background: var(--paper-light, #fbf7ee);
    color: var(--ink, #2b2622);
    box-shadow: 0 0.3rem 1rem rgb(43 38 34 / 0.18);
  }

  .quiet {
    border-color: transparent;
    background: transparent;
  }
</style>
