"use client";

/**
 * The 3x3 shogi GUI: board, hands, move input with legal-target
 * highlights, promotion choice, undo/flip/reset, position editing, SFEN
 * sharing through the URL query, and outcome display.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { Game } from "@/lib/shogi/game";
import { generateMoves } from "@/lib/shogi/moves";
import {
  cloneBoard,
  emptyBoard,
  emptyHand,
  handOf,
  initialPosition,
} from "@/lib/shogi/position";
import { kanjiOf, pieceImage } from "@/lib/shogi/pieces";
import { canAddToHand, canPlaceOnBoard, editorUsed, pieceLimit } from "@/lib/shogi/editor";
import { parseSfen, serializeSfen } from "@/lib/shogi/sfen";
import { stateFromQuery, stateToQuery } from "@/lib/shogi/url";
import type {
  Board,
  Color,
  Hands,
  Move,
  PieceType,
  Position,
  Square,
} from "@/lib/shogi/types";

function cloneHands(hands: Hands): Hands {
  return { sente: { ...hands.sente }, gote: { ...hands.gote } };
}

function sameSquare(a: Square, b: Square): boolean {
  return a.file === b.file && a.rank === b.rank;
}

type Selection =
  | { kind: "board"; square: Square }
  | { kind: "hand"; pieceType: Exclude<PieceType, "K"> }
  | null;

const HAND_ORDER: Array<Exclude<PieceType, "K">> = ["R", "B", "G", "S", "N", "L", "P"];
const EDITOR_TYPES: PieceType[] = ["K", "R", "B", "G", "S", "N", "L", "P"];

function squareName(square: Square): string {
  return `${square.file}${String.fromCharCode(96 + square.rank)}`;
}

/** Build a game from the URL query, or the default initial position. */
function gameFromLocation(): Game {
  if (typeof window !== "undefined") {
    try {
      const restored = stateFromQuery(window.location.search);
      if (restored && hasKings(restored.position)) {
        return new Game(restored.position, restored.moveCount);
      }
    } catch {
      // Fall through to the default position on malformed input.
    }
  }
  return new Game();
}

function hasKings(position: Position): boolean {
  const count = (color: Color) =>
    position.board
      .flat()
      .filter((piece) => piece && piece.type === "K" && piece.color === color).length;
  return count("sente") === 1 && count("gote") === 1;
}

export default function ShogiApp() {
  const gameRef = useRef<Game | null>(null);
  if (gameRef.current === null) {
    gameRef.current = gameFromLocation();
  }
  const game = gameRef.current;
  const [version, setVersion] = useState(0);
  const bump = useCallback(() => setVersion((v) => v + 1), []);

  const [selected, setSelected] = useState<Selection>(null);
  const [promotion, setPromotion] = useState<[Move, Move] | null>(null);
  const [mirrored, setMirrored] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editorBoard, setEditorBoard] = useState<Board>(() => cloneDefaultBoard());
  const [editorHands, setEditorHands] = useState<Hands>(() => ({
    sente: emptyHand(),
    gote: emptyHand(),
  }));
  const [editorColor, setEditorColor] = useState<Color>("sente");
  const [editorPiece, setEditorPiece] = useState<PieceType>("P");
  const [editorError, setEditorError] = useState("");
  const [sfenInput, setSfenInput] = useState("");
  const [sfenError, setSfenError] = useState("");
  const boardRef = useRef<HTMLDivElement>(null);
  const appRef = useRef<HTMLElement>(null);
  const menuRef = useRef<HTMLDetailsElement>(null);
  const [menuTick, setMenuTick] = useState(0);

  // Recompute the board size from the remaining viewport height whenever
  // the menu (or any other chrome) changes size, so expanding the menu
  // shrinks the board and hand stands instead of causing scrolling.
  useEffect(() => {
    const app = appRef.current;
    if (!app) return;
    const update = () => {
      const styles = getComputedStyle(app);
      const padV = parseFloat(styles.paddingTop) + parseFloat(styles.paddingBottom);
      const padH = parseFloat(styles.paddingLeft) + parseFloat(styles.paddingRight);
      const gap = parseFloat(styles.rowGap) || 0;
      const children = [...app.children] as HTMLElement[];
      let chrome = 0;
      for (const child of children) {
        if (child.classList.contains("board") || child.classList.contains("hand")) {
          continue;
        }
        // A <details> menu may be flex-clipped; measure its full content
        // height so the board shrinks enough to keep every control visible.
        const body = child.querySelector<HTMLElement>(":scope > .menu-body");
        if (body && child instanceof HTMLDetailsElement && child.open) {
          const summary = child.querySelector("summary");
          const capped = Math.min(body.scrollHeight, app.clientHeight * 0.45);
          chrome += (summary?.getBoundingClientRect().height ?? 0) + capped + 8;
        } else {
          chrome += child.getBoundingClientRect().height;
        }
      }
      const gaps = Math.max(0, children.length - 1) * gap;
      // Two hand stands together are roughly 0.6 board widths tall.
      const available = (app.clientHeight - padV - gaps - chrome) / 1.6;
      const size = Math.max(110, Math.min(app.clientWidth - padH, available));
      app.style.setProperty("--board-size", `${size}px`);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(app);
    if (menuRef.current) observer.observe(menuRef.current);
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [editing, menuTick]);

  // Match hand piece images to the actual rendered board piece size.
  useEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const update = () => {
      const image = board.querySelector(".cell .piece-image");
      if (!image) return;
      const size = image.getBoundingClientRect().width;
      if (size > 0) {
        document.documentElement.style.setProperty("--piece-size", `${size}px`);
      }
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(board);
    return () => observer.disconnect();
  }, [editing]);

  const position = game.position;
  const turn = position.turn;

  // Keep the URL query in sync so the position can be shared. The state
  // is mutated in place, so the version counter drives the effect.
  useEffect(() => {
    if (typeof window === "undefined" || version < 0) return;
    const query = stateToQuery(game.position, game.moveCount);
    window.history.replaceState(null, "", `?${query}`);
  }, [version, game]);

  const legalMoves = editing ? [] : game.legalMoves();

  const playMove = useCallback(
    (move: Move) => {
      game.play(move);
      setSelected(null);
      setPromotion(null);
      bump();
    },
    [game, bump],
  );

  /** Handle a tap on a board square during play. */
  const tapSquare = (square: Square) => {
    if (game.outcome.result !== "in-progress") {
      setSelected(null);
      return;
    }
    // Tapping the selected piece on its own square deselects it.
    if (
      selected?.kind === "board" &&
      sameSquare(selected.square, square)
    ) {
      setSelected(null);
      return;
    }
    // Destination of the current selection?
    if (selected) {
      const candidates: Move[] = [];
      for (const move of legalMoves) {
        if (selected.kind === "board") {
          if (
            move.kind === "move" &&
            sameSquare(move.from, selected.square) &&
            sameSquare(move.to, square)
          ) {
            candidates.push(move);
          }
        } else if (
          move.kind === "drop" &&
          move.pieceType === selected.pieceType &&
          sameSquare(move.to, square)
        ) {
          candidates.push(move);
        }
      }
      if (candidates.length === 1) {
        playMove(candidates[0]);
        return;
      }
      if (candidates.length === 2) {
        const nonPromote = candidates.find((m) => m.kind === "move" && !m.promote);
        const promote = candidates.find((m) => m.kind === "move" && m.promote);
        if (nonPromote && promote) {
          setPromotion([nonPromote, promote]);
          return;
        }
      }
    }
    // Select a piece of the side to move?
    const piece = position.board[square.rank - 1][square.file - 1];
    if (piece && piece.color === turn) {
      setSelected({ kind: "board", square });
      return;
    }
    setSelected(null);
  };

  /** Handle a tap on a hand piece during play. */
  const tapHand = (color: Color, pieceType: Exclude<PieceType, "K">) => {
    if (editing || game.outcome.result !== "in-progress") return;
    if (color !== turn) return;
    setSelected(
      selected?.kind === "hand" && selected.pieceType === pieceType
        ? null
        : { kind: "hand", pieceType },
    );
  };

  const undo = () => {
    if (game.undo()) {
      setSelected(null);
      setPromotion(null);
      bump();
    }
  };

  const reset = () => {
    gameRef.current = new Game();
    setSelected(null);
    setPromotion(null);
    bump();
  };

  const startFromEditor = () => {
    const kings = (color: Color) =>
      editorBoard
        .flat()
        .filter((piece) => piece && piece.type === "K" && piece.color === color).length;
    if (kings("sente") !== 1 || kings("gote") !== 1) {
      setEditorError("Each side needs exactly one king.");
      return;
    }
    setEditorError("");
    gameRef.current = new Game({
      board: editorBoard.map((row) => row.map((p) => (p ? { ...p } : null))),
      hands: cloneHands(editorHands),
      turn: "sente",
    });
    setEditing(false);
    setSelected(null);
    bump();
  };

  const loadSfen = () => {
    try {
      const parsed = parseSfen(sfenInput.trim());
      if (!hasKings(parsed.position)) {
        setSfenError("The position needs exactly one king per side.");
        return;
      }
      gameRef.current = new Game(parsed.position, parsed.moveCount);
      setSfenError("");
      setSelected(null);
      bump();
    } catch (error) {
      setSfenError(error instanceof Error ? error.message : "Invalid SFEN.");
    }
  };

  const tapEditorSquare = (square: Square) => {
    const existing = editorBoard[square.rank - 1][square.file - 1];
    setEditorError("");
    if (existing && existing.type === editorPiece && existing.color === editorColor) {
      const next = editorBoard.map((row) => row.map((p) => (p === existing ? null : p)));
      setEditorBoard(next);
      return;
    }
    const error = canPlaceOnBoard(
      editorBoard,
      editorHands,
      editorColor,
      editorPiece,
      square,
    );
    if (error) {
      setEditorError(error);
      return;
    }
    const next = editorBoard.map((row) => [...row]);
    next[square.rank - 1][square.file - 1] = { type: editorPiece, color: editorColor, promoted: false };
    setEditorBoard(next);
  };

  const addEditorHand = (color: Color) => {
    setEditorError("");
    if (editorPiece === "K") {
      setEditorError("Kings cannot be placed in hand.");
      return;
    }
    const error = canAddToHand(editorBoard, editorHands, editorPiece);
    if (error) {
      setEditorError(error);
      return;
    }
    const type = editorPiece as Exclude<PieceType, "K">;
    const next = cloneHands(editorHands);
    next[color][type] += 1;
    setEditorHands(next);
  };

  const removeEditorHand = (color: Color, type: Exclude<PieceType, "K">) => {
    if (editorHands[color][type] === 0) return;
    setEditorError("");
    setEditorHands({
      sente: { ...editorHands.sente },
      gote: { ...editorHands.gote },
      [color]: { ...editorHands[color], [type]: editorHands[color][type] - 1 },
    });
  };

  // Legal destinations for the current selection.
  const destinations = new Set<string>();
  if (selected) {
    for (const move of legalMoves) {
      if (
        (selected.kind === "board" &&
          move.kind === "move" &&
          move.from.file === selected.square.file &&
          move.from.rank === selected.square.rank) ||
        (selected.kind === "hand" &&
          move.kind === "drop" &&
          move.pieceType === selected.pieceType)
      ) {
        destinations.add(`${move.to.file}-${move.to.rank}`);
      }
    }
  }

  const inGame = !editing;
  // Standard shogi/SFEN orientation: file 1 is rightmost from Sente's side.
  // The mirror button reverses columns only (left-right flip), keeping ranks
  // and hand stands in place.
  const viewRows = [0, 1, 2];
  const viewCols = mirrored ? [0, 1, 2] : [2, 1, 0];

  const renderHand = (color: Color) => {
    const hand = handOf(position, color);
    const mine = inGame && color === turn;
    return (
      <div className="hand">
        {HAND_ORDER.flatMap((type) => {
          const count = hand[type];
          const isSelected =
            mine && selected?.kind === "hand" && selected.pieceType === type;
          const sample = { type, color, promoted: false };
          return Array.from({ length: count }, (_, index) => (
            <button
              key={`${type}-${index}`}
              type="button"
              className={`hand-piece${mine ? " selectable" : ""}${isSelected ? " selected" : ""}`}
              onClick={() => tapHand(color, type)}
            >
              <img
                className="piece-image"
                src={pieceImage(sample)}
                alt={kanjiOf(sample)}
              />
            </button>
          ));
        })}
      </div>
    );
  };

  const renderEditorHand = (color: Color) => {
    const sample = { type: editorPiece, color, promoted: false };
    return (
      <div className="hand">
        {editorPiece !== "K" && (
          <button
            type="button"
            className="hand-piece selectable"
            onClick={() => addEditorHand(color)}
          >
            +<img className="piece-image" src={pieceImage(sample)} alt={kanjiOf(sample)} />
          </button>
        )}
        {HAND_ORDER.flatMap((type) => {
          const count = editorHands[color][type];
          const pieceSample = { type, color, promoted: false };
          return Array.from({ length: count }, (_, index) => (
            <button
              key={`${type}-${index}`}
              type="button"
              className="hand-piece"
              onClick={() => removeEditorHand(color, type)}
            >
              <img
                className="piece-image"
                src={pieceImage(pieceSample)}
                alt={kanjiOf(pieceSample)}
              />
            </button>
          ));
        })}
      </div>
    );
  };

  const renderBoard = (board: Board, onSquare?: (square: Square) => void) => (
    <div className="board" role="grid" ref={boardRef}>
      {viewRows.map((rankIndex) => (
        <div className="board-row" key={rankIndex}>
          {viewCols.map((fileIndex) => {
            const file = fileIndex + 1;
            const rank = rankIndex + 1;
            const square = { file, rank };
            const piece = board[rankIndex][fileIndex];
            const isDestination = destinations.has(`${file}-${rank}`);
            const isSelectedSquare =
              selected?.kind === "board" &&
              selected.square.file === file &&
              selected.square.rank === rank;
            return (
              <button
                key={file}
                type="button"
                className={[
                  "cell",
                  isDestination ? "destination" : "",
                  isSelectedSquare ? "selected" : "",
                ].join(" ")}
                onClick={() => (onSquare ? onSquare(square) : tapSquare(square))}
              >
                {piece ? (
                  <img
                    className="piece-image"
                    src={pieceImage(piece)}
                    alt={kanjiOf(piece)}
                  />
                ) : null}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );

  const sfenNow = serializeSfen(position, game.moveCount);

  return (
    <main
      ref={appRef}
      className="app"
      onClick={(event) => {
        // Tapping outside the board cells and hand pieces clears selection.
        const target = event.target as HTMLElement;
        if (target.closest(".cell, .hand-piece, .menu, .dialog")) return;
        setSelected(null);
      }}
    >
      {inGame ? (
        <>
          {renderHand("gote")}
          {renderBoard(position.board)}
          {renderHand("sente")}

          <div className="bottom-bar">
            <div className="icon-group">
              <button
                type="button"
                className="icon-button"
                aria-label="Undo"
                title="Undo"
                disabled={game.moveCount <= 1}
                onClick={undo}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M9 5 4 10l5 5" />
                  <path d="M4 10h10a6 6 0 0 1 0 12h-2" />
                </svg>
              </button>
              <button
                type="button"
                className="icon-button"
                aria-label="Mirror board horizontally"
                title="Mirror board horizontally"
                onClick={() => setMirrored((m) => !m)}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M3 8h18M17 4l4 4-4 4" />
                  <path d="M21 16H3M7 12l-4 4 4 4" />
                </svg>
              </button>
              <button
                type="button"
                className="icon-button"
                aria-label="Edit position"
                title="Edit position"
                onClick={() => {
                  setEditorBoard(cloneBoard(game.position.board));
                  setEditorHands(cloneHands(game.position.hands));
                  setEditorError("");
                  setEditing(true);
                }}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M4 20h4l11-11-4-4L4 16v4Z" />
                  <path d="M13 7l4 4" />
                </svg>
              </button>
            </div>
            <details
              className="menu"
              ref={menuRef}
              onToggle={() => setMenuTick((t) => t + 1)}
            >
              <summary aria-label="Menu">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M3 6h18M3 12h18M3 18h18" />
                </svg>
              </summary>
              <div className="menu-body">
                <p className="sfen-current">{sfenNow}</p>
                <div className="sfen-row">
                  <input
                    type="text"
                    value={sfenInput}
                    placeholder="Paste SFEN here"
                    onChange={(event) => setSfenInput(event.target.value)}
                  />
                  <button type="button" onClick={loadSfen}>Load SFEN</button>
                </div>
                {sfenError && <p className="error">{sfenError}</p>}
                {game.moveCount > 1 && (
                  <ol className="kifu">
                    {game.moveRecords().map((record, index) => (
                      <li key={index}>{record}</li>
                    ))}
                  </ol>
                )}
              </div>
            </details>
          </div>

          {promotion && (() => {
            const from = promotion[0].kind === "move" ? promotion[0].from : null;
            const source = from
              ? position.board[from.rank - 1][from.file - 1]
              : null;
            const promoted = source ? { ...source, promoted: true } : null;
            return (
              <div className="dialog-backdrop">
                <div className="dialog">
                  <p>Promote?</p>
                  <div className="dialog-actions">
                    {promoted && (
                      <button type="button" onClick={() => playMove(promotion[1])}>
                        <img
                          className="piece-image"
                          src={pieceImage(promoted)}
                          alt="Promote"
                        />
                      </button>
                    )}
                    {source && (
                      <button type="button" onClick={() => playMove(promotion[0])}>
                        <img
                          className="piece-image"
                          src={pieceImage(source)}
                          alt="Do not promote"
                        />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}

        </>
      ) : (
        <>
          <div className="editor-color">
            <button
              type="button"
              className={editorColor === "sente" ? "selected" : ""}
              onClick={() => setEditorColor("sente")}
            >
              Sente
            </button>
            <button
              type="button"
              className={editorColor === "gote" ? "selected" : ""}
              onClick={() => setEditorColor("gote")}
            >
              Gote
            </button>
          </div>
          <div className="editor-pieces">
            {EDITOR_TYPES.map((type) => {
              const used = editorUsed(editorBoard, editorHands, type);
              return (
                <button
                  key={type}
                  type="button"
                  className={`hand-piece${editorPiece === type ? " selected" : ""}`}
                  onClick={() => setEditorPiece(type)}
                >
                  <img
                    className="piece-image"
                    src={pieceImage({ type, color: editorColor, promoted: false })}
                    alt={kanjiOf({ type, color: editorColor, promoted: false })}
                  />
                  <span className="count">{used}/{pieceLimit(type)}</span>
                </button>
              );
            })}
          </div>
          {renderEditorHand("gote")}
          {renderBoard(editorBoard, tapEditorSquare)}
          {renderEditorHand("sente")}
          {editorError && <p className="error">{editorError}</p>}
          <details
            className="menu"
            ref={menuRef}
            onToggle={() => setMenuTick((t) => t + 1)}
          >
            <summary aria-label="Menu">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 6h18M3 12h18M3 18h18" />
              </svg>
            </summary>
            <div className="menu-body">
              <div className="controls">
                <button
                  type="button"
                  onClick={() => {
                    setEditorBoard(emptyBoard());
                    setEditorHands({ sente: emptyHand(), gote: emptyHand() });
                    setEditorError("");
                  }}
                >
                  Clear
                </button>
                <button type="button" onClick={startFromEditor}>Play from here</button>
                <button type="button" onClick={() => { setEditing(false); setEditorError(""); }}>Cancel</button>
              </div>
              <p className="hint">
                Counts are shared across both sides and their hands (the full
                honshogi set). Tap a piece type, then tap squares to place it
                or the + button in a hand to add it; tap an identical placed
                piece or a hand piece to remove one.
              </p>
            </div>
          </details>
        </>
      )}
    </main>
  );
}

function cloneDefaultBoard(): Board {
  return initialPosition().board.map((row) => row.map((piece) => (piece ? { ...piece } : null)));
}
