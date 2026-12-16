import { describe, expect, it } from "vitest";
import { pickOne } from "./rng";
import { attemptCapture, cancelAction, chooseStarter, createInitialState, interact, moveTrainer, startWildEncounter, useMove } from "./game";
import type { Rng } from "./rng";
import { parseSavedState } from "./storage";
import { parseAsciiMap } from "../data/maps";
import { createCreature } from "./battle";

const encounterRng: Rng = {
  next: () => 0
};

describe("starter selection and interaction", () => {
  it("adds the selected starter to journey state", () => {
    const state = chooseStarter(createInitialState(), "cindillo");

    expect(state.starterId).toBe("cindillo");
    expect(state.dialogue[0]).toContain("Cindillo joined");
  });

  it("reports empty facing interactions", () => {
    const state = interact(createInitialState());

    expect(state.dialogue[0]).toBe("Nothing responds.");
  });

  it("starts wild encounters from tall grass steps", () => {
    let state = chooseStarter(createInitialState(), "sprigget");
    state = moveTrainer(state, "east");
    state = moveTrainer(state, "east");
    state = moveTrainer(state, "east");
    state = moveTrainer(state, "east");
    state = moveTrainer(state, "east");
    state = moveTrainer(state, "east");
    state = moveTrainer(state, "north");
    state = moveTrainer(state, "north");
    state = moveTrainer(state, "north");
    state = moveTrainer(state, "north");
    state = moveTrainer(state, "north");
    state = moveTrainer(state, "east");
    state = moveTrainer(state, "east");
    state = moveTrainer(state, "east", encounterRng);

    expect(state.battle?.kind).toBe("wild");
    expect(state.dialogue[0]).toContain("Wild");
  });

  it("clears a won wild battle", () => {
    const state = {
      ...chooseStarter(createInitialState(), "cindillo"),
      battle: {
        kind: "wild" as const,
        player: chooseStarter(createInitialState(), "cindillo").party[0],
        opponent: { instanceId: "mossbit-test", speciesId: "mossbit", level: 3, hp: 1 },
        message: "Wild Mossbit appeared."
      }
    };

    const afterMove = useMove(state, 1);

    expect(afterMove.battle).toBeNull();
    expect(afterMove.dialogue[0]).toContain("Mossbit fainted");
  });

  it("captures wild creatures into the active party and field guide", () => {
    const starterState = chooseStarter(createInitialState(), "cindillo");
    const state = {
      ...starterState,
      battle: {
        kind: "wild" as const,
        player: starterState.party[0],
        opponent: { instanceId: "mossbit-test", speciesId: "mossbit", level: 3, hp: 1 },
        message: "Wild Mossbit appeared."
      },
      guide: { ...starterState.guide, mossbit: "seen" as const }
    };

    const afterCapture = attemptCapture(state, encounterRng);

    expect(afterCapture.battle).toBeNull();
    expect(afterCapture.captureCharms).toBe(4);
    expect(afterCapture.party.map((creature) => creature.speciesId)).toContain("mossbit");
    expect(afterCapture.guide.mossbit).toBe("captured");
  });

  it("awards the Meadow Badge after the Badge Meadow trainer battle", () => {
    const starterState = chooseStarter(createInitialState(), "cindillo");
    const state = {
      ...starterState,
      battle: {
        kind: "trainer" as const,
        player: starterState.party[0],
        opponent: { instanceId: "petalark-test", speciesId: "petalark", level: 4, hp: 1 },
        remainingOpponents: [{ instanceId: "bramblet-test", speciesId: "bramblet", level: 5, hp: 1 }],
        message: "Badge Meadow trainer Liora challenges you."
      }
    };

    const afterFirst = useMove(state, 1);
    const afterSecond = useMove(afterFirst, 1);

    expect(afterSecond.meadowBadge).toBe(true);
    expect(afterSecond.pathOpen).toBe(true);
    expect(afterSecond.winPanel).toBe(true);
    expect(afterSecond.dialogue[0]).toContain("Meadow Badge");
  });

  it("backs out of wild encounters with Cancel Control", () => {
    const starterState = chooseStarter(createInitialState(), "cindillo");
    const state = {
      ...starterState,
      battle: {
        kind: "wild" as const,
        player: starterState.party[0],
        opponent: { instanceId: "mossbit-test", speciesId: "mossbit", level: 3, hp: 10 },
        message: "Wild Mossbit appeared."
      }
    };

    const cancelled = cancelAction(state);

    expect(cancelled.battle).toBeNull();
    expect(cancelled.dialogue[0]).toContain("backed away");
  });

  it("blackouts to the Healing Hut with charm loss when no party creature remains", () => {
    const starterState = chooseStarter(createInitialState(), "sprigget");
    const state = {
      ...starterState,
      captureCharms: 3,
      battle: {
        kind: "wild" as const,
        player: { ...starterState.party[0], hp: 1 },
        opponent: { instanceId: "flarabbit-test", speciesId: "flarabbit", level: 9, hp: 30 },
        message: "Wild Flarabbit appeared."
      },
      party: [{ ...starterState.party[0], hp: 1 }]
    };

    const afterMove = useMove(state, 0);

    expect(afterMove.battle).toBeNull();
    expect(afterMove.position).toEqual({ x: 3, y: 7 });
    expect(afterMove.captureCharms).toBe(2);
    expect(afterMove.party[0].hp).toBeGreaterThan(1);
  });

  it("Healing Hut restores party and restocks basic capture supplies", () => {
    const starterState = chooseStarter(createInitialState(), "sprigget");
    const state = {
      ...starterState,
      position: { x: 3, y: 7 },
      facing: "north" as const,
      captureCharms: 1,
      party: [{ ...starterState.party[0], hp: 1 }]
    };

    const healed = interact(state);

    expect(healed.party[0].hp).toBeGreaterThan(1);
    expect(healed.captureCharms).toBe(5);
  });
});

describe("journey edge cases", () => {
  const atGate = { position: { x: 13, y: 1 }, facing: "east" as const };
  it("keeps a trainer battle active on cancel and ignores movement or capture during it", () => {
    const started = interact({ ...chooseStarter(createInitialState(), "cindillo"), ...atGate });
    expect(started.battle?.kind).toBe("trainer");
    expect(cancelAction(started).dialogue[0]).toContain("cannot be cancelled");
    expect(moveTrainer(started, "west")).toBe(started);
    expect(attemptCapture(started, encounterRng)).toBe(started);
    const cleared = interact({ ...createInitialState(), ...atGate, meadowBadge: true });
    expect(cleared.pathOpen).toBe(true);
    expect(cleared.winPanel).toBe(true);
  });

  it("requires a rested party to battle and explains actions in an empty encounter", () => {
    const empty = createInitialState();
    expect(interact({ ...empty, ...atGate }).dialogue[0]).toContain("until your party is restored");
    expect(cancelAction(empty).dialogue[0]).toBe("Nothing to cancel.");
    expect(attemptCapture(empty, encounterRng)).toBe(empty);
    expect(useMove(empty, 0)).toBe(empty);
    const noStarter = moveTrainer({ ...empty, position: { x: 10, y: 2 } }, "east", encounterRng);
    expect(noStarter.position).toEqual({ x: 11, y: 2 });
    expect(noStarter.battle).toBeNull();
    const fainted = { ...chooseStarter(empty, "cindillo"), position: { x: 10, y: 2 }, party: [{ ...createCreature("cindillo", 5), hp: 0 }] };
    expect(moveTrainer(fainted, "east", encounterRng).dialogue[0]).toContain("rested creature");
  });

  it("a full team records a capture without replacing party members or granting a free throw", () => {
    const start = chooseStarter(createInitialState(), "cindillo");
    const lead = start.party[0]!;
    const state = {
      ...start,
      party: [lead, createCreature("mossbit", 3), createCreature("sprigget", 5)],
      battle: { kind: "wild" as const, player: lead, opponent: createCreature("flarabbit", 3), message: "Wild Flarabbit" }
    };
    const empty = attemptCapture({ ...state, captureCharms: 0 }, encounterRng);
    expect(empty.battle).toBe(state.battle);
    expect(empty.dialogue[0]).toBe("No Capture Charms remain.");
    const caught = attemptCapture(state, encounterRng);
    expect(caught.party).toEqual(state.party);
    expect(caught.battle).toBeNull();
    expect(caught.guide.flarabbit).toBe("captured");
    expect(caught.captureCharms).toBe(4);
  });

  it("sends in a healthy teammate instead of blacking out", () => {
    const state = chooseStarter(createInitialState(), "cindillo");
    const lead = { ...state.party[0]!, hp: 1 };
    const backup = createCreature("mossbit", 3);
    const after = useMove({
      ...state,
      party: [lead, backup],
      battle: { kind: "wild", player: lead, opponent: createCreature("flarabbit", 9), message: "Wild Flarabbit" }
    }, 0);
    expect(after.battle?.player).toEqual(backup);
    expect(after.party[0]?.hp).toBe(0);
    expect(after.dialogue[0]).toContain("Mossbit steps in");
  });

  it("repairs missing optional save fields without accepting malformed core state", () => {
    const saved = { version: 1, position: { x: 8, y: 2 }, facing: "west", party: [] };
    expect(parseSavedState(JSON.stringify(saved))).toMatchObject({
      position: saved.position, facing: "west", starterId: null, captureCharms: 5, guide: {},
      meadowBadge: false, pathOpen: false, winPanel: false, battle: null
    });
    for (const bad of [{version: 2}, {position: null}, {facing: null}, {party: {}}]) {
      expect(parseSavedState(JSON.stringify({ ...saved, ...bad }))).toBeNull();
    }
  });

  it("rejects empty, uneven and unknown-tile maps with a useful error", () => {
    expect(() => parseAsciiMap([])).toThrow("at least one row");
    expect(() => parseAsciiMap(["##", "#"])).toThrow("row 1 has width 1");
    expect(() => parseAsciiMap(["?"])).toThrow("Unknown map tile symbol");
  });
});

it("rejects a retired starter, reads an ordinary sign and preserves a known capture", () => {
  expect(() => chooseStarter(createInitialState(), "retired" as never)).toThrow(/Unknown starter/);
  const ready = chooseStarter(createInitialState(), "cindillo");
  const sign = interact({ ...ready, position:{ x:7, y:2 }, facing:"east" });
  expect(sign.dialogue[0]).toContain("Route 1");
  expect(sign.battle).toBeNull();
  const record = { ...ready, guide: { ...ready.guide, mossbit:"captured" as const } };
  const wild = startWildEncounter(record, encounterRng);
  expect(wild.battle?.opponent.speciesId).toBe("mossbit");
  expect(wild.guide.mossbit).toBe("captured");
});

it("a failed capture only updates the active fighter’s health", () => {
  const state = chooseStarter(createInitialState(), "cindillo");
  const backup = createCreature("sprigget", 5);
  const started = startWildEncounter({ ...state, party:[...state.party,backup] }, encounterRng);
  const failed = attemptCapture(started, { next:()=>0.999 });
  expect(failed.captureCharms).toBe(started.captureCharms-1);
  expect(failed.party[1]).toBe(backup);
  expect(failed.dialogue[0]).toMatch(/Capture failed/);
});

it("selection rejects an empty encounter list and handles a custom RNG endpoint", () => {
  expect(() => pickOne([], encounterRng)).toThrow(/empty list/);
  expect(pickOne(["first","second"],{ next:()=>1 })).toBe("first");
});
