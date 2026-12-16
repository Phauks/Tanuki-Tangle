import { describe, expect, it } from "vite-plus/test";
import { legalActions } from "@game/rules";
import { LESSONS, playExample } from "../src/lib/rules/lessons";

describe("Rules guide examples", () => {
  for (const lesson of LESSONS) {
    it(`${lesson.id}: every step is played by the engine`, () => {
      const played = playExample(lesson);
      expect(played.problem).toBeNull();
      expect(played.states).toHaveLength(lesson.steps.length + 1);
    });
  }

  it("the chapters that ask for a win in one move have one", () => {
    for (const lesson of LESSONS.filter((l) => l.goal === "win")) {
      const start = playExample(lesson).states[0]!;
      const seat = start.status.kind === "playing" ? start.status.toMove : "red";
      expect(legalActions(start, seat).length, lesson.id).toBeGreaterThan(0);
      const last = playExample(lesson).states.at(-1)!;
      expect(last.status.kind, lesson.id).toBe("finished");
    }
  });

  it("the pass chapter really has no move for Blue", () => {
    const start = playExample(LESSONS.find((l) => l.id === "pass")!).states[0]!;
    expect(legalActions(start, "blue").every((a) => a.type === "pass")).toBe(true);
  });

  it("every chapter id is unique", () => {
    expect(new Set(LESSONS.map((l) => l.id)).size).toBe(LESSONS.length);
  });
});

describe("Rules guide examples show what their words say", () => {
  const states = (id: string) => playExample(LESSONS.find((l) => l.id === id)!).states;

  it("terrain: the Student on sand can't make Tiger's two-step jump", () => {
    const start = states("terrain")[0]!;
    const fromSand = legalActions(start, "red").filter((a) => a.type === "move" && a.from === "2,1");
    expect(fromSand.some((a) => a.type === "move" && a.card === "base/tiger" && a.to === "2,3")).toBe(false);
    expect(fromSand.some((a) => a.type === "move" && a.to === "2,2")).toBe(true);
  });

  it("mire: the stuck Student can't move on Red's next turn", () => {
    const before = states("mire")[2]!;
    expect(legalActions(before, "red").some((a) => a.type === "move" && a.from === "1,2")).toBe(false);
  });

  it("marks: Wolf can't capture on its dot square", () => {
    const start = states("marks")[0]!;
    const wolf = legalActions(start, "red").filter(
      (a) => a.type === "move" && a.card === "forgotten-moves/wolf" && a.from === "2,2",
    );
    expect(wolf.some((a) => a.type === "move" && a.to === "1,3")).toBe(false);
    expect(wolf.some((a) => a.type === "move" && a.to === "3,3")).toBe(true);
  });
});

describe("Rules guide: worn-out cards", () => {
  it("Tiger wears out on its second play and Ox takes its place", () => {
    const last = playExample(LESSONS.find((l) => l.id === "wear")!).states.at(-1)!;
    expect(
      last.lastEvents.some(
        (e) => e.type === "card-worn" && e.card === "base/tiger" && e.replacement === "base/ox",
      ),
    ).toBe(true);
    expect(last.spare).toBe("base/ox");
  });
});
