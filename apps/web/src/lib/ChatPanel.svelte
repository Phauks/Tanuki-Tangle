<script lang="ts">
  /**
   * Chat between the two players of an online game: the lines so far, a row of
   * ready-made phrases (each screen shows them in its own language, so players
   * who speak different languages can still say "good game"), and a box for
   * their own words. Spectators never see it; the server doesn't send them chat.
   */
  import { CHAT_PHRASES, MAX_CHAT_LENGTH, cleanChatText, type ChatLine, type ChatPhrase } from "@game/protocol";
  import type { Seat } from "@game/rules";
  import { formatTime, t } from "./i18n/index.svelte";

  interface Props {
    lines: ChatLine[];
    /** This screen's seat. */
    seat: Seat;
    /** The display name for a seat. */
    nameOf: (seat: Seat) => string;
    /** False while the connection is down. */
    canSend: boolean;
    /** Lines from the other player are hidden. */
    hidden: boolean;
    /** A message about the chat, such as being asked to slow down. */
    notice?: string;
    /** Sends a line. Returns false when it couldn't be sent, so the typed words stay. */
    onsend: (line: { text: string } | { phrase: ChatPhrase }) => boolean;
    onhide: (hidden: boolean) => void;
  }

  let { lines, seat, nameOf, canSend, hidden, notice = "", onsend, onhide }: Props = $props();

  let draft = $state("");
  let list = $state<HTMLOListElement | null>(null);

  const shown = $derived(hidden ? lines.filter((line) => line.seat === seat) : lines);

  // Newest at the bottom, scrolled into view.
  $effect(() => {
    void shown.length;
    if (list) list.scrollTop = list.scrollHeight;
  });

  function words(line: ChatLine): string {
    return line.phrase ? t(`online.chat.phrases.${line.phrase}`) : (line.text ?? "");
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    const text = cleanChatText(draft);
    if (!text) return;
    if (onsend({ text })) draft = "";
  }
</script>

<div class="chat">
  {#if hidden}
    <p class="note">{t("online.chat.hiddenNote")}</p>
  {/if}
  <ol class="lines" role="log" aria-label={t("online.chat.label")} bind:this={list}>
    {#each shown as line (line.id)}
      <li class={line.seat} class:mine={line.seat === seat}>
        <span class="meta">
          <strong>{line.seat === seat ? t("online.chat.you") : nameOf(line.seat)}</strong>
          <time datetime={new Date(line.sentAt).toISOString()}>{formatTime(line.sentAt)}</time>
        </span>
        <span class="words" class:phrase={!!line.phrase}>{words(line)}</span>
      </li>
    {:else}
      <li class="empty">{t("online.chat.empty")}</li>
    {/each}
  </ol>

  {#if notice}<p class="note" role="status">{notice}</p>{/if}

  <div class="phrases" role="group" aria-label={t("online.chat.phrasesLabel")}>
    {#each CHAT_PHRASES as phrase (phrase)}
      <button type="button" class="phrase-button" disabled={!canSend} onclick={() => onsend({ phrase })}>
        {t(`online.chat.phrases.${phrase}`)}
      </button>
    {/each}
  </div>

  <form class="compose" onsubmit={submit}>
    <label class="visually-hidden" for="chat-draft">{t("online.chat.placeholder")}</label>
    <input
      id="chat-draft"
      type="text"
      autocomplete="off"
      enterkeyhint="send"
      maxlength={MAX_CHAT_LENGTH}
      placeholder={t("online.chat.placeholder")}
      bind:value={draft}
    />
    <button type="submit" disabled={!canSend || !draft.trim()}>{t("online.chat.send")}</button>
  </form>

  <label class="hide">
    <input type="checkbox" checked={hidden} onchange={(e) => onhide(e.currentTarget.checked)} />
    {t("online.chat.hide")}
  </label>
</div>

<style>
  .chat {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    height: 100%;
    min-height: 0;
  }
  .lines {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    flex: 1;
    min-height: calc(3 * var(--tap-size));
    overflow: auto;
  }
  .lines li {
    display: grid;
    gap: var(--space-1);
    max-width: 85%;
    padding: var(--space-1) var(--space-2);
    border: var(--keyline) solid var(--ink);
    border-radius: var(--radius);
    background: var(--surface);
    overflow-wrap: anywhere;
  }
  .lines li.red {
    background: var(--red-soft);
  }
  .lines li.blue {
    background: var(--blue-soft);
  }
  .lines li.mine {
    align-self: flex-end;
  }
  .lines li.empty {
    max-width: none;
    border: none;
    background: none;
    color: var(--muted);
    font-size: var(--text-small);
  }
  .meta {
    display: flex;
    gap: var(--space-2);
    align-items: baseline;
    font-size: var(--text-label);
  }
  .red .meta strong {
    color: var(--red);
  }
  .blue .meta strong {
    color: var(--blue);
  }
  .meta time {
    color: var(--muted);
  }
  .words.phrase {
    font-style: italic;
  }
  .note {
    margin: 0;
    font-size: var(--text-small);
    color: var(--muted);
  }
  .phrases {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
  }
  .phrase-button {
    padding: var(--space-1) var(--space-2);
    font-size: var(--text-small);
  }
  .compose {
    display: flex;
    gap: var(--space-2);
  }
  .compose input {
    flex: 1;
    min-width: 0;
    min-height: var(--tap-size);
    padding: 0 var(--space-2);
    font: inherit;
    border: var(--keyline) solid var(--ink);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--ink);
  }
  .hide {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    font-size: var(--text-small);
    color: var(--muted);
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
