/**
 * Piece image path fixtures: verify every color/type/promotion combination
 * resolves to the expected asset in public/pieces/.
 */

import { describe, expect, it } from "vitest";
import type { Color, PieceType } from "./types";
import { pieceImage } from "./pieces";

const BASE = "/3x3-shogi-gui-test/pieces/";
const VERSION = "?v=3";

const SENTE: Record<PieceType, string> = {
  K: "sente_king2.png",
  R: "sente_rook.png",
  B: "sente_bishop.png",
  G: "sente_gold.png",
  S: "sente_silver.png",
  N: "sente_knight.png",
  L: "sente_lance.png",
  P: "sente_pawn.png",
};

const GOTE: Record<PieceType, string> = {
  K: "gote_king.png",
  R: "gote_rook.png",
  B: "gote_bishop.png",
  G: "gote_gold.png",
  S: "gote_silver.png",
  N: "gote_knight.png",
  L: "gote_lance.png",
  P: "gote_pawn.png",
};

const PROMOTED: Partial<Record<PieceType, string>> = {
  R: "dragon",
  B: "horse",
  S: "prom_silver",
  N: "prom_knight",
  L: "prom_lance",
  P: "prom_pawn",
};

describe("pieceImage", () => {
  it("maps every sente and gote piece to its asset", () => {
    for (const color of ["sente", "gote"] as Color[]) {
      const table = color === "sente" ? SENTE : GOTE;
      for (const type of Object.keys(table) as PieceType[]) {
        expect(pieceImage({ type, color, promoted: false })).toBe(
          `${BASE}${table[type]}${VERSION}`,
        );
      }
    }
  });

  it("maps every promotable piece to its promoted asset", () => {
    for (const color of ["sente", "gote"] as Color[]) {
      const prefix = color === "sente" ? "sente_" : "gote_";
      for (const [type, name] of Object.entries(PROMOTED) as Array<[PieceType, string]>) {
        expect(pieceImage({ type, color, promoted: true })).toBe(
          `${BASE}${prefix}${name}.png${VERSION}`,
        );
      }
    }
  });
});
