/**
 * URL persistence fixtures: the starting position (`sfen`) plus the move
 * list (`kifu`) must rebuild a full Game with a working undo history.
 */

import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { Game } from "./game";
import { generateMoves } from "./moves";
import { initialPosition } from "./position";
import { serializeSfen } from "./sfen";
import type { Position } from "./types";
import { gameFromQuery, stateFromQuery, stateToQuery } from "./url";

const hasKings = (position: Position): boolean => {
  const count = (color: "sente" | "gote") =>
    position.board
      .flat()
      .filter((piece) => piece && piece.type === "K" && piece.color === color).length;
  return count("sente") === 1 && count("gote") === 1;
};

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("url query", () => {
  it("encodes only sfen when no moves have been played", () => {
    const query = stateToQuery("2k/3/K2 b SPsp 1", []);
    expect(query).toBe("sfen=2k%2F3%2FK2+b+SPsp+1");
    expect(stateToQuery("2k/3/K2 b SPsp 1", ["S*2b", "2b2a+"])).toBe(
      "sfen=2k%2F3%2FK2+b+SPsp+1&kif=S*2b+2b2a%2B",
    );
    expect(stateFromQuery(query)).toEqual({
      initial: { position: initialPosition(), moveCount: 1 },
      kifu: [],
    });
    const restored = gameFromQuery(query, hasKings);
    expect(restored.game.position).toEqual(initialPosition());
    expect(restored.game.undo()).toBe(false);
  });

  it("restores the full undo history from sfen + kifu", () => {
    const game = new Game();
    for (const usi of ["S*2b", "S*2b", "P*2b"]) {
      const move = generateMoves(game.position).find((m) =>
        m.kind === "drop" &&
        `${m.pieceType}*${m.to.file}${String.fromCharCode(96 + m.to.rank)}` === usi,
      );
      if (move) game.play(move);
    }
    const baseSfen = serializeSfen(initialPosition(), 1);
    const kifu = game.moveRecords();
    expect(kifu.length).toBeGreaterThan(0);

    const query = stateToQuery(baseSfen, kifu);
    const restored = gameFromQuery(query, hasKings);
    expect(restored.baseSfen).toBe(baseSfen);
    expect(restored.game.position).toEqual(game.position);
    expect(restored.game.moveRecords()).toEqual(kifu);
    for (let i = 0; i < kifu.length; i += 1) {
      expect(restored.game.undo()).toBe(true);
    }
    expect(restored.game.position).toEqual(initialPosition());
    expect(restored.game.undo()).toBe(false);
  });

  it("roundtrips random playouts with complete undo restoration", () => {
    const property = fc.property(
      fc.integer({ min: 1, max: 100000 }),
      fc.integer({ min: 1, max: 10 }),
      (seed, plies) => {
        const game = new Game();
        const random = mulberry32(seed);
        for (let ply = 0; ply < plies; ply += 1) {
          if (game.outcome.result !== "in-progress") break;
          const moves = generateMoves(game.position);
          if (moves.length === 0) break;
          game.play(moves[Math.floor(random() * moves.length)]);
        }
        const kifu = game.moveRecords();
        const query = stateToQuery("2k/3/K2 b SPsp 1", kifu);
        const restored = gameFromQuery(query, hasKings);
        expect(restored.game.position).toEqual(game.position);
        expect(restored.game.moveRecords()).toEqual(kifu);
        for (let i = 0; i < kifu.length; i += 1) {
          expect(restored.game.undo()).toBe(true);
        }
        expect(restored.game.position).toEqual(initialPosition());
      },
    );
    fc.assert(property, { numRuns: 100 });
  });

  it("ignores unparseable kifu entries instead of crashing", () => {
    const query = "sfen=2k%2F3%2FK2+b+SPsp+1&kif=9999zz+S*2b";
    const restored = gameFromQuery(query, hasKings);
    expect(restored.game.moveRecords()).toEqual(["S*2b"]);
    expect(restored.game.undo()).toBe(true);
  });

  it("returns null for a query without state", () => {
    expect(stateFromQuery("")).toBeNull();
    expect(stateFromQuery("other=1")).toBeNull();
  });
});
