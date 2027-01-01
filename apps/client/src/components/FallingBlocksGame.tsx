import { Check, Crown, Gamepad2, Pause, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from "react";
import type { FallingBlocksGameState, FallingBlocksSpectatorState, GameRoundState, Member, FallingBlocksCommand } from "@workhard/shared";
import { FALLING_BLOCKS_HARD_CELL, FALLING_BLOCKS_MODE_LABELS } from "@workhard/shared";
import { GameResultActions } from "./GameResultActions";
import { GameExitPrompt } from "./GameExitPrompt";
import { useModalFocus } from "../hooks/useModalFocus";
import { useFallingBlocksKeyboard } from "../hooks/useFallingBlocksKeyboard";
import { useFallingBlocksPrediction } from "../hooks/useFallingBlocksPrediction";
import { IconButton } from "./IconButton";
import { FallingBlocksMark } from "./FallingBlocksMark";
import { FallingBlocksControls } from "./FallingBlocksControls";
import { selectSpectatorUserId } from "../falling-blocks-spectating";
import { FallingBlocksClearNotice } from "./FallingBlocksClearNotice";
import {
  FallingBlocksPiecePreview,
  FALLING_BLOCKS_BLOCK_COLORS,
  TETROMINO_COLORS,
} from "./FallingBlocksPiecePreview";

interface FallingBlocksGameProps {
  state: FallingBlocksGameState | undefined;
  spectatorBoards?: Record<string, FallingBlocksSpectatorState>;
  round: GameRoundState;
  members: Member[];
  currentUserId: string;
  connected?: boolean;
  onCommand: (command: FallingBlocksCommand, sequence: number, inputSessionId: string) => boolean | void;
  onClose: () => void;
  onPlayAgain?: (() => void) | undefined;
}

const EMPTY_GRID = Array.from({ length: 20 }, () => Array<number>(10).fill(0));
const EMPTY_NEXT_PIECES = Array<null>(5).fill(null);

export function FallingBlocksGame({ state: authoritativeState, spectatorBoards = {}, round, members, currentUserId, connected = true, onCommand, onClose, onPlayAgain }: FallingBlocksGameProps) {
  const { state: ownState, command } = useFallingBlocksPrediction(authoritativeState, round.fallingBlocks?.settings.mode ?? "classic", onCommand, connected);
  const [confirmingExit, setConfirmingExit] = useState(false);
  const [showControls, setShowControls] = useState(() => window.matchMedia("(pointer: coarse)").matches);
  const controlsId = useId();
  const currentPlayer = round.participants.find((participant) => participant.userId === currentUserId);
  const [spectatorReady, setSpectatorReady] = useState(false);
  const [preferredSpectatorUserId, setPreferredSpectatorUserId] = useState<string>();
  useEffect(() => {
    if (currentPlayer?.status !== "finished" || round.status !== "playing") {
      setSpectatorReady(false);
      return;
    }
    const timer = window.setTimeout(() => setSpectatorReady(true), 3_000);
    return () => window.clearTimeout(timer);
  }, [currentPlayer?.status, round.status]);
  const selectedSpectatorUserId = spectatorReady && round.status === "playing"
    ? selectSpectatorUserId(round.participants, preferredSpectatorUserId) : undefined;
  const watchingUserId = selectedSpectatorUserId && spectatorBoards[selectedSpectatorUserId] ? selectedSpectatorUserId : undefined;
  const watchedPlayer = round.participants.find((participant) => participant.userId === watchingUserId);
  const watchedName = members.find((member) => member.id === watchingUserId)?.name ?? "Player";
  const state = watchingUserId ? spectatorBoards[watchingUserId] : ownState;
  const closeGame = () => currentPlayer?.status === "playing" ? setConfirmingExit(true) : onClose();
  const dialogRef = useModalFocus<HTMLElement>(closeGame);
  const multiplayer = round.participants.length > 1;
  const gameMode = round.fallingBlocks?.settings.mode;
  const incomingRows = round.fallingBlocks?.attacks.reduce((rows, attack) => rows + (attack.targetUserId === (watchingUserId ?? currentUserId) ? attack.rows : 0), 0) ?? 0;
  const canControl = connected && !confirmingExit && round.status === "playing" && currentPlayer?.status === "playing" && ownState?.running === true;
  const activeCellKeys = useMemo(
    () => new Set(state?.activeCells.map(({ row, column }) => `${row}-${column}`) ?? []),
    [state?.activeCells],
  );
  const ghostCellKeys = useMemo(
    () => new Set(state?.ghostCells.map(({ row, column }) => `${row}-${column}`) ?? []),
    [state?.ghostCells],
  );
  const currentLines = state?.lines ?? 0;
  const previousLinesRef = useRef(currentLines);
  const [lineClearSequence, setLineClearSequence] = useState(0);

  useFallingBlocksKeyboard({
    enabled: canControl,
    paused: state?.paused === true,
    allowPause: !multiplayer,
    allowHold: state?.canHold === true,
    onCommand: command,
  });

  useEffect(() => {
    if (watchingUserId) {
      previousLinesRef.current = currentLines;
      return;
    }
    if (currentLines > previousLinesRef.current) {
      setLineClearSequence((current) => current + 1);
    }
    previousLinesRef.current = currentLines;
  }, [currentLines, watchingUserId]);

  const boardStatus = !connected && round.status === "playing" ? "Reconnecting" : getBoardStatus(round, watchedPlayer ?? currentPlayer, state, multiplayer);
  const grid = state?.grid ?? EMPTY_GRID;
  const stackIsHigh = grid.slice(0, 5).some((row, rowIndex) =>
    row.some((cell, columnIndex) => cell > 0 && !activeCellKeys.has(`${rowIndex}-${columnIndex}`)),
  );

  return (
    <div className="modal-backdrop game-backdrop">
      <section ref={dialogRef} className="arcade-game falling-blocks-game" role="dialog" aria-modal="true" aria-labelledby="falling-blocks-title" tabIndex={-1}>
        <header className="game-header">
          <div><FallingBlocksMark className="game-mini-mark" /><div className="falling-blocks-title">
            <h2 id="falling-blocks-title">Falling Blocks</h2>
            {watchingUserId && <span className="falling-blocks-watching">Watching {watchedName}</span>}
          </div></div>
          <div className="falling-blocks-header-actions">
            <IconButton label={showControls ? "Hide controls" : "Show controls"} icon={Gamepad2}
              style={{ visibility: canControl ? undefined : "hidden" }} aria-expanded={showControls} aria-controls={controlsId}
              onClick={() => {
                setShowControls((shown) => !shown);
                dialogRef.current?.focus({ preventScroll: true });
              }} />
            <IconButton label="Close game" icon={X} onClick={closeGame} />
          </div>
        </header>

        {confirmingExit && round.status === "playing" && <GameExitPrompt multiplayer={multiplayer} onLeave={onClose} onCancel={() => setConfirmingExit(false)} />}
        <div className="falling-blocks-content">
          <aside className="falling-blocks-left-rail">
            <section className={`falling-blocks-preview-panel falling-blocks-hold${state?.canHold === false ? " is-locked" : ""}`}>
              <h3>Hold</h3>
              <FallingBlocksPiecePreview
                key={state?.heldPiece ?? "empty"}
                piece={state?.heldPiece ?? null}
                label={state?.heldPiece ? `Held ${state.heldPiece} piece` : "Hold is empty"}
              />
            </section>

            {gameMode && gameMode !== "classic" && <p className="falling-blocks-mode">{FALLING_BLOCKS_MODE_LABELS[gameMode]}</p>}
            {multiplayer && <div className="falling-blocks-preview-panel falling-blocks-incoming" role="status"
              style={{ visibility: incomingRows > 0 ? undefined : "hidden" }}><span>Incoming</span><strong>{incomingRows}</strong></div>}

          </aside>

          <div className="falling-blocks-playfield">
            <div className={`falling-blocks-board-frame${stackIsHigh ? " is-danger" : ""}`}>
              <div className="falling-blocks-board" role="img" aria-label="Falling Blocks board">
                {grid.flatMap((row, rowIndex) =>
                  row.map((cell, columnIndex) => {
                    const key = `${rowIndex}-${columnIndex}`;
                    const active = activeCellKeys.has(key);
                    const ghost = cell === 0 && ghostCellKeys.has(key);
                    const cellColor = cell > 0
                      ? FALLING_BLOCKS_BLOCK_COLORS[cell] ?? "#ffffff"
                      : ghost && state?.activePiece
                        ? TETROMINO_COLORS[state.activePiece]
                        : undefined;
                    const className = [
                      "falling-blocks-cell",
                      cell > 0 ? "is-filled" : "",
                      cell === FALLING_BLOCKS_HARD_CELL ? "is-hard" : "",
                      active ? "is-active" : "",
                      ghost ? "is-ghost" : "",
                    ].filter(Boolean).join(" ");
                    const style = cellColor
                      ? { "--falling-blocks-cell-color": cellColor } as CSSProperties
                      : undefined;
                    return <span key={key} className={className} style={style} />;
                  }),
                )}
                {lineClearSequence > 0 && <span key={lineClearSequence} className="falling-blocks-line-flash" />}
                {!boardStatus && state?.lastClear && <FallingBlocksClearNotice clear={state.lastClear} />}
                {boardStatus && (
                  <div className="board-state">
                    {state?.paused ? <Pause size={20} /> : currentPlayer?.status === "finished" ? <Check size={20} /> : null}
                    {boardStatus}
                  </div>
                )}
              </div>
            </div>
          </div>

          <aside className="falling-blocks-sidebar">
            <section className="falling-blocks-preview-panel falling-blocks-next">
              <h3>Next</h3>
              <div className="falling-blocks-next-list">
                {(state?.nextPieces ?? EMPTY_NEXT_PIECES).map((piece, index) => (
                  <FallingBlocksPiecePreview key={`${index}-${piece}`} piece={piece} label={piece ? `${piece} piece next` : "Next is empty"} />
                ))}
              </div>
            </section>

            <dl className="falling-blocks-stats" aria-label="Game statistics">
              <div className="score"><dt>Score</dt><dd key={state?.score ?? watchedPlayer?.score ?? currentPlayer?.score ?? 0}>{(state?.score ?? watchedPlayer?.score ?? currentPlayer?.score ?? 0).toLocaleString()}</dd></div>
              <div><dt>Lines</dt><dd key={state?.lines ?? watchedPlayer?.lines ?? currentPlayer?.lines ?? 0}>{state?.lines ?? watchedPlayer?.lines ?? currentPlayer?.lines ?? 0}</dd></div>
              <div><dt>Level</dt><dd key={state?.level ?? watchedPlayer?.level ?? currentPlayer?.level ?? 1}>{state?.level ?? watchedPlayer?.level ?? currentPlayer?.level ?? 1}</dd></div>
            </dl>

            {multiplayer && (
              <section className="falling-blocks-round-players">
                <h3>Round</h3>
                <ol>
                  {[...round.participants]
                    .sort((left, right) => (left.placement ?? Infinity) - (right.placement ?? Infinity) || right.score - left.score)
                    .map((participant) => {
                      const member = members.find((candidate) => candidate.id === participant.userId);
                      return (
                        <li key={participant.userId} aria-current={participant.userId === currentUserId ? "true" : undefined}>
                          <span>{participant.userId === round.fallingBlocks?.crownUserId
                            ? <Crown size={14} className="falling-blocks-crown-icon" aria-label="Crown holder" />
                            : participant.placement ?? (participant.status === "finished" ? <Check size={13} /> : "\u2022")}</span>
                          <span>{spectatorReady && currentPlayer?.status === "finished" && participant.status === "playing"
                            ? <button type="button" className="falling-blocks-watch-button" aria-label={`Watch ${member?.name ?? "Player"}`}
                              aria-pressed={participant.userId === watchingUserId}
                              onClick={() => setPreferredSpectatorUserId(participant.userId)}>{member?.name ?? "Player"}</button>
                            : participant.userId === currentUserId ? "You" : member?.name ?? "Player"}</span>
                          <strong>{participant.score.toLocaleString()}</strong>
                        </li>
                      );
                    })}
                </ol>
              </section>
            )}
          </aside>

          <div className="falling-blocks-actions">
            {showControls && (
              <FallingBlocksControls id={controlsId} disabled={!canControl} paused={ownState?.paused === true}
                canHold={ownState?.canHold === true} multiplayer={multiplayer} onCommand={command} />
            )}
            {currentPlayer?.status === "finished" && <GameResultActions onClose={onClose} onPlayAgain={round.status === "completed" ? onPlayAgain : undefined} />}
          </div>
        </div>
      </section>
    </div>
  );
}

function getBoardStatus(
  round: GameRoundState,
  player: GameRoundState["participants"][number] | undefined,
  state: FallingBlocksSpectatorState | undefined,
  multiplayer: boolean,
): string | undefined {
  if (!state) {
    return "Starting";
  }
  if (state.paused) {
    return "Paused";
  }
  if (round.status === "completed") {
    if (!multiplayer) {
      return "Finished";
    }
    return player?.placement === 1 ? "Winner" : player?.placement ? formatPlacement(player.placement) : "Finished";
  }
  return player?.status === "finished" || !state.running ? "Finished" : undefined;
}

function formatPlacement(placement: number): string {
  const lastTwoDigits = placement % 100;
  const suffix = lastTwoDigits >= 11 && lastTwoDigits <= 13
    ? "th"
    : placement % 10 === 1
      ? "st"
      : placement % 10 === 2
        ? "nd"
        : placement % 10 === 3
          ? "rd"
          : "th";
  return `${placement}${suffix}`;
}
