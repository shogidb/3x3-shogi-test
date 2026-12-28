/**
 * Perft regression fixtures from the default initial position. If any of
 * these values changes, the legal move generator is broken.
 */

import { describe, expect, it } from "vitest";
import { initialPosition, clonePosition } from "./position";
import { perft } from "./perft";

describe("perft from the default initial position", () => {
  it("counts legal move sequences", () => {
    const expected: Record<number, number> = {
      1: 14,
      2: 135,
      3: 936,
      4: 5385,
    };
    for (const [depth, value] of Object.entries(expected)) {
      const probe = clonePosition(initialPosition());
      expect(perft(probe, Number(depth)), `perft(${depth})`).toBe(value);
    }
  });
});
