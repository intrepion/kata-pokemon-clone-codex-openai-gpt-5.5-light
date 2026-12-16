import { describe, expect, it } from "vitest";
import { calculateDamage, createCreature, maxHp, speciesName, usePlayerMove } from "./battle";

describe("battle turns", () => {
  it("uses simple alternating turns when the opponent survives", () => {
    const player = createCreature("sprigget", 5);
    const opponent = createCreature("mossbit", 3);

    const battle = usePlayerMove({ kind: "wild", player, opponent, message: "start" }, 0);

    expect(battle.opponent.hp).toBeLessThan(opponent.hp);
    expect(battle.player.hp).toBeLessThan(player.hp);
    expect(battle.message).toContain("used");
  });

  it("stops before the opponent turn when the player move faints it", () => {
    const player = createCreature("cindillo", 5);
    const opponent = { ...createCreature("mossbit", 3), hp: 1 };

    const battle = usePlayerMove({ kind: "wild", player, opponent, message: "start" }, 1);

    expect(battle.opponent.hp).toBe(0);
    expect(battle.player.hp).toBe(player.hp);
    expect(battle.message).toContain("fainted");
  });
});

it("rejects an unknown species before calculating stats or taking a turn", () => {
  const player = createCreature("sprigget", 5);
  const opponent = createCreature("mossbit", 3);
  const unavailable = { ...player, speciesId: "retired-species" };
  expect(speciesName(unavailable)).toBe("retired-species");
  expect(() => createCreature(unavailable.speciesId, 5)).toThrow(/Unknown creature/);
  expect(() => maxHp(unavailable)).toThrow(/Unknown creature/);
  const bump = { id: "bump", name: "Bump", type: "neutral" as const, power: 2 };
  expect(() => calculateDamage(unavailable, opponent, bump)).toThrow(/unknown creature/);
  expect(() => calculateDamage(player, unavailable, bump)).toThrow(/unknown creature/);
  expect(() => usePlayerMove({ kind:"wild", player:unavailable, opponent, message:"" }, 0)).toThrow(/unknown species/);
  expect(() => usePlayerMove({ kind:"wild", player, opponent:unavailable, message:"" }, 0)).toThrow(/unknown species/);
});
