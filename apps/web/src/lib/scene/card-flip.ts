import { tick } from "svelte";
import { gsap } from "gsap";
import { Flip } from "gsap/Flip";

gsap.registerPlugin(Flip);

/**
 * Cards are page elements, not part of the canvas, so they animate with the
 * FLIP technique (First, Last, Invert, Play): note where every card is, let
 * Svelte move them to their new places, then animate each one from its old
 * spot to its new one. GSAP's Flip plugin matches old and new elements by
 * their data-flip-id, so a card that moves from a hand to the waiting spot
 * glides across the table even though Svelte drew a new element for it.
 * https://gsap.com/docs/v3/Plugins/Flip/
 */
export function captureCards(root: HTMLElement | null | undefined): Flip.FlipState | null {
  if (!root) return null;
  return Flip.getState(root.querySelectorAll("[data-flip-id]"));
}

export async function playCards(
  root: HTMLElement | null | undefined,
  before: Flip.FlipState | null,
): Promise<void> {
  if (!root || !before) return;
  await tick();
  Flip.from(before, {
    targets: root.querySelectorAll("[data-flip-id]"),
    duration: 0.65,
    ease: "power2.inOut",
    // Cards stay in the page flow and move only by transforms, so nothing else on the page jumps.
    absolute: false,
    zIndex: 20,
    onEnter: (elements) =>
      gsap.fromTo(elements, { opacity: 0, scale: 0.85 }, { opacity: 1, scale: 1, duration: 0.4 }),
  });
}
