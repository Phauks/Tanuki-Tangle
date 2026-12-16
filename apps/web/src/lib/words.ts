import { seatColors } from "./seat-colors.svelte";
import type { GameEvent, GameState, Seat } from "@game/rules";
import { cardName, t } from "./i18n/index.svelte";

/** Turns game data into words through the translation layer. */
export function seatName(seat: Seat): string {
  return t(`colors.${seatColors[seat]}`);
}

export function pieceName(id: string, state: GameState): string {
  if (id === "spirit") return t("pieces.spirit");
  const piece = [...state.pieces, ...state.captured].find((p) => p.id === id);
  if (!piece || !piece.owner) return id;
  return t(piece.role === "master" ? "pieces.master" : "pieces.student", { seat: seatName(piece.owner) });
}

function card(id: string, state: GameState): string {
  return cardName(state.cards[id]);
}

/** One log line per event that a player would want to read. */
export function describe(events: GameEvent[], state: GameState): string[] {
  const out: string[] = [];
  for (const e of events) {
    switch (e.type) {
      case "coin-flip":
        out.push(t("events.coinFlip", { seat: seatName(e.winner) }));
        break;
      case "piece-moved":
        out.push(t("events.moved", { piece: pieceName(e.piece, state) }));
        break;
      case "piece-captured":
        out.push(t("events.captured", { piece: pieceName(e.piece, state) }));
        break;
      case "spirit-swapped":
        out.push(t("events.spiritSwapped", { piece: pieceName(e.student, state) }));
        break;
      case "card-used":
        out.push(t("events.cardUsed", { seat: seatName(e.seat), card: card(e.card, state) }));
        break;
      case "card-taken":
        if (e.fromReserve)
          out.push(t("events.tookReserve", { seat: seatName(e.seat), card: card(e.card, state) }));
        break;
      case "passed":
        out.push(t("events.passed", { seat: seatName(e.seat) }));
        break;
      case "ninja-chosen":
        out.push(t("events.ninjaChosen", { seat: seatName(e.seat) }));
        break;
      case "ninja-revealed":
        out.push(t("events.ninjaRevealed", { seat: seatName(e.seat) }));
        break;
      case "reserve-drawn":
        out.push(t("events.reserveDrawn", { seat: seatName(e.seat), card: card(e.card, state) }));
        break;
      case "draft-picked":
        out.push(t("events.draftPicked", { seat: seatName(e.seat), card: card(e.card, state) }));
        break;
      case "hill-held":
        out.push(t("events.hillHeld", { seat: seatName(e.seat), count: e.count, needed: e.needed }));
        break;
      case "piece-stuck":
        out.push(t("events.stuck", { piece: pieceName(e.piece, state) }));
        break;
      case "cell-closed":
        out.push(t("events.closed"));
        break;
      case "card-worn":
        out.push(
          t("events.cardWorn", { card: card(e.card, state), replacement: card(e.replacement, state) }),
        );
        break;
      case "worn-reshuffled":
        out.push(t("events.wornReshuffled", { count: e.count }));
        break;
      case "setup-finished":
        out.push(t("events.setupFinished"));
        break;
      case "seat-out":
        out.push(
          !e.by
            ? t("events.outResign", { seat: seatName(e.seat) })
            : t(e.reason === "reached-temple" ? "events.outTemple" : "events.outCapture", {
                seat: seatName(e.seat),
                by: seatName(e.by),
              }),
        );
        break;
      case "game-over":
        if (!e.winner) out.push(t("events.over"));
        else
          out.push(
            t(
              e.reason === "captured-master"
                ? "events.winCapture"
                : e.reason === "reached-temple"
                  ? "events.winTemple"
                  : e.reason === "held-hill"
                    ? "events.winHill"
                    : "events.winResign",
              { seat: seatName(e.winner) },
            ),
          );
        break;
      default:
        break;
    }
  }
  return out;
}
