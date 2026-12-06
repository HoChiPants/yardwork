import { addMaterial, bounds, distance } from "./engine";
import { namedMeasurement } from "./ideaEdits";
import { formatPreciseInches } from "./measurement";
import { material, uid, type MaterialId, type Piece, type Project, type V3 } from "./model";
import { boardBlankAtLength } from "./offcutAssignment";
import { ensurePartLabels, partLabel } from "./partLabels";
import { placeWood, separateWood } from "./placement";
import { pieceOverlap } from "./solidCollision";
import { inverseRotation, rotate } from "./spatial";
import type { ChatMessage, WorkspaceChat, WorkspaceCommand } from "./workspaceChatSchema";
import { workshopRequest } from "./workshopTransport";
import { reviewWoodSupport, woodSupportDependents } from "./woodSupport";

const axes = ["X", "Y", "Z"] as const;
const epsilon = 1e-5;
const stocks: Record<"2x4" | "2x6" | "2x8", MaterialId[]> = {
  "2x4": ["stud", "stud-10", "stud-12"],
  "2x6": ["two-six"],
  "2x8": ["two-eight"],
};
const normalized = (value: string) => value.toLowerCase().trim().replace(/[^a-z0-9]+/g, " ").trim();

export function parseWorkspaceCommand(text: string): WorkspaceCommand | null {
  const prompt = text.toLowerCase().trim().replace(/^(?:can|could|would) you\s+/, "").replaceAll("×", "x").replace(/[.!?]+$/, "");
  const axis = prompt.match(/(?:along|on)\s+([+-]?)([xyz])\b/i);
  const move = /^(?:please\s+)?(?:move|shift|raise|lower|slide|lift)\b/.test(prompt);
  const direction = prompt.match(/\b(left|right|up|down|forward|backward)\b/)?.[1];
  const amount = prompt.match(/\d+(?:\.\d+)?(?:\s+\d+\/\d+|\/\d+)?\s*(?:inch(?:es)?\b|in\b|feet|foot|ft\b|["″'′])(?:\s*(?:and\s+)?\d+(?:\.\d+)?\s*(?:inch(?:es)?\b|in\b|["″]))?/);
  const length = amount ? namedMeasurement(`${amount[0]} distance`, "distance")?.inches : undefined;
  const clarify = (text: string): WorkspaceCommand => ({ kind: "clarify", text });
  if (/\b(?:between|apart|farther apart)\b/.test(prompt) && /\b(?:space|gap|clearance|apart)\b/.test(prompt)) {
    if (!length || length > 1200) return clarify("How much space should I add or set between the two parts?");
    return { kind: "gap", inches: length, mode: /\b(?:add|increase|more|farther)\b/.test(prompt) ? "add" : "set", axis: axis ? axis[2].toUpperCase() as typeof axes[number] : null };
  }
  const board = prompt.match(/\b2\s*(?:x|by)\s*([468])\b/);
  if (board && /^(?:please\s+)?(?:add|put|place|install|attach)\b/.test(prompt)) {
    if (!length || length > 1200) return clarify("How long should the board be?");
    const label = prompt.match(/\b(?:to|against|on)\s+(?:the\s+)?(.+?\bwall\b)/)?.[1];
    const quoted = prompt.match(/\b(?:to|against|on)\s+["“]([^"”]+)["”]/)?.[1];
    const attachSelected = /\b(?:this|selected|selection|stud|member)\b/.test(prompt) && /\b(?:attach(?:ed)?|against|on|to)\b/.test(prompt);
    if (!label && !quoted && !attachSelected && /\b(?:attach(?:ed)?|against|on)\b/.test(prompt)) {
      return clarify("Select a vertical member, then name the wall or ask to attach the board to that selection.");
    }
    return { kind: "board", size: `2x${board[1]}` as keyof typeof stocks, length, wall: quoted ?? label ?? (attachSelected ? "selected wall" : null) };
  }
  if (move && length && length <= 1200) {
    const label = axis?.[2].toUpperCase() as typeof axes[number] | undefined;
    const directionAxis = direction && ["left", "right"].includes(direction) ? "X"
      : direction && ["forward", "backward"].includes(direction) ? "Z"
      : direction || /^(?:raise|lower|lift)\b/.test(prompt) ? "Y" : null;
    if (!label && !directionAxis) return null;
    const negative = axis?.[1] === "-" || (!axis?.[1] && (
      ["left", "down", "backward"].includes(direction ?? "") || /^lower\b/.test(prompt)
    ));
    return { kind: "move", inches: length, axis: label ?? directionAxis!, direction: negative ? "negative" : "positive" };
  }
  return null;
}

type ChatEdit = { project: Project; text: string; selected: string[] };
export function exactWorkspacePositions(project: Project, parts: Piece[], axis?: 0 | 1 | 2) {
  const result = separateWood(project, parts, axis);
  if (result.blocked || result.adjusted)
    throw Error("That position is blocked by a part or the floor. Choose another distance or direction.");
  const zone = project.workZone;
  if (zone && parts.some((part) => {
    const { min, max } = bounds(part);
    return min[0] < -zone.width / 2 - epsilon || max[0] > zone.width / 2 + epsilon ||
      min[1] < -epsilon || max[1] > zone.height + epsilon ||
      min[2] < -zone.depth / 2 - epsilon || max[2] > zone.depth / 2 + epsilon;
  })) throw Error("That position would take a part outside the work zone.");
}

export function workspaceMoveOffset(command: Extract<WorkspaceCommand, { kind: "move" }>) {
  const axis = axes.indexOf(command.axis) as 0 | 1 | 2;
  const amount = command.direction === "negative" ? -command.inches : command.inches;
  return { axis, amount, translate: (position: V3) => position.map((value, i) => i === axis ? value + amount : value) as V3 };
}

/** Carry exclusive bearing members when explicitly requested. Shared seats and vertical floor datums stay fixed. */
export function workspaceBearingMove(project: Project, ids: readonly string[], axis: "X" | "Y" | "Z") {
  const review = reviewWoodSupport(project);
  const moving = new Set(ids);
  const loadedBy = woodSupportDependents(review);
  const pending = new Set(ids.flatMap((id) => review.get(id)?.supports.map(({ pieceId }) => pieceId) ?? []));
  let grew = true;
  while (grew) {
    grew = false;
    for (const id of pending) {
      const row = review.get(id);
      if (moving.has(id) || !row || !material(row.piece.material).wood || (axis === "Y" && row.onFloor) ||
          [...(loadedBy.get(id) ?? [])].some((upper) => !moving.has(upper))) continue;
      moving.add(id);
      grew = true;
      for (const { pieceId } of row.supports) pending.add(pieceId);
    }
  }
  return { ids: [...moving], fixed: [...pending].filter((id) => !moving.has(id)) };
}

export function restoreWorkspacePlacements(project: Project, placements: readonly { id: string; position: V3 }[]): Project {
  const byId = new Map(placements.map(({ id, position }) => [id, position]));
  const restored = project.pieces.flatMap((part) => {
    const position = byId.get(part.id);
    return position && position.some((value, i) => value !== part.position[i]) ? [{ ...part, position }] : [];
  });
  if (!restored.length) return project;
  exactWorkspacePositions(project, restored);
  const wood = restored.filter((part) => material(part.material).wood);
  if (wood.some((part, i) => wood.slice(i + 1).some((other) => pieceOverlap(part, other, 1e-6))))
    throw Error("The restored positions would overlap. Move the obstructing parts before restoring the selection.");
  const updated = new Map(restored.map((part) => [part.id, part]));
  return { ...project, pieces: project.pieces.map((part) => updated.get(part.id) ?? part) };
}

function addBoard(project: Project, command: Extract<WorkspaceCommand, { kind: "board" }>, selected: Piece[], stepId: string, newPartId?: string): ChatEdit {
  const { size, length } = command;
  const stock = stocks[size].find((id) => length <= Math.max(...material(id).size));
  if (!stock) throw Error(`The available ${size} stock is shorter than ${formatPreciseInches(length)}.`);
  const blank = boardBlankAtLength(stock, length)!;
  const next = addMaterial(project, stock, [0, 0, 0], stepId);
  const piece = next.pieces.at(-1)!;
  if (newPartId) piece.id = newPartId;
  piece.size = blank.size;
  piece.stockLengthAxis = blank.stockLengthAxis;
  piece.name = `${size} · ${formatPreciseInches(length)}`;
  if (blank.stockLengthAxis !== 1) piece.rotation = blank.stockLengthAxis === 0 ? [0, 0, Math.PI / 2] : [-Math.PI / 2, 0, 0];
  piece.position = [0, length / 2, 0];
  const wallName = command.wall && normalized(command.wall);
  const walls = project.sections.filter((section) => section.generator?.type === "wall" || /\bwall\b/i.test(section.name));
  const matching = wallName ? walls.filter((section) => normalized(section.name) === wallName) : [];
  const positionalWalls = wallName === "left wall" || wallName === "right wall"
    ? walls.filter((section) => Math.abs(Math.sin(section.rotation[1])) > 0.9)
      .sort((a, b) => (a.origin[0] - b.origin[0]) * (wallName === "left wall" ? 1 : -1)) : [];
  const wall = matching.length === 1 ? matching[0] : !matching.length && positionalWalls.length &&
    (positionalWalls.length === 1 || Math.abs(positionalWalls[0].origin[0] - positionalWalls[1].origin[0]) > epsilon)
    ? positionalWalls[0] : undefined;
  const anchorSet = wall ? project.pieces.filter((member) => wall.pieceIds.includes(member.id)) : selected;
  if (wallName && !wall && !selected.length) {
    throw Error(`I couldn't identify one ${command.wall}. Select its stud or use the exact section name.`);
  }
  let attached: Piece | undefined;
  if (wall || wallName) {
    const vertical = anchorSet.filter((member) => {
      const box = bounds(member);
      return !member.offcut && material(member.material).wood && box.max[1] - box.min[1] >= length - epsilon &&
        box.max[1] - box.min[1] > Math.max(box.max[0] - box.min[0], box.max[2] - box.min[2]) * 2;
    }).sort((a, b) => wall
      ? Math.hypot(a.position[0] - wall.origin[0], a.position[2] - wall.origin[2]) -
        Math.hypot(b.position[0] - wall.origin[0], b.position[2] - wall.origin[2])
      : 0);
    for (const member of vertical) {
      const boardYaw = wall?.rotation[1] ?? member.rotation[1];
      const localRotation = inverseRotation([0, boardYaw, 0]);
      const memberLocal = bounds({ ...member, position: [0, 0, 0], rotation: [member.rotation[0], member.rotation[1] - boardYaw, member.rotation[2]] });
      const flat = bounds({ ...piece, position: [0, 0, 0] });
      piece.rotation = [piece.rotation[0], boardYaw, piece.rotation[2]];
      const toward = rotate([-member.position[0], 0, -member.position[2]], localRotation);
      const faces = ([2, 0] as const).flatMap((axis) => {
        const sign = toward[axis] < -epsilon ? -1 : 1;
        return [{ axis, sign }, { axis, sign: -sign }];
      });
      for (const { axis, sign } of faces) {
        const delta: V3 = [0, memberLocal.min[1] - flat.min[1], 0];
        delta[axis] = sign > 0 ? memberLocal.max[axis] - flat.min[axis] : memberLocal.min[axis] - flat.max[axis];
        const offset = rotate(delta, [0, boardYaw, 0]);
        piece.position = member.position.map((value, index) => value + offset[index]) as V3;
        const fit = placeWood(project, piece, piece.position);
        if (!fit.blocked && !fit.adjusted && distance(piece, member) <= epsilon) {
          attached = member;
          break;
        }
      }
      if (attached) break;
    }
    if (!attached) throw Error("I couldn't fit that length against a clear vertical wood member. Select an exposed stud or shorten the board.");
    exactWorkspacePositions(project, [piece]);
  } else {
    const fit = placeWood(project, piece, piece.position);
    if (fit.blocked) throw Error("There is no clear placement at the workspace origin.");
    piece.position = fit.position;
    exactWorkspacePositions(project, [piece]);
  }
  const labeled = ensurePartLabels(next);
  return { project: labeled, selected: [piece.id], text: attached
    ? `Placed ${partLabel(labeled, piece.id)}, a ${formatPreciseInches(length)} ${size}, flush against ${partLabel(project, attached.id)} in ${wall?.name ?? attached.assembly}. Fastening is still open for review.`
    : `Placed ${partLabel(labeled, piece.id)}, a ${formatPreciseInches(length)} ${size}, upright in the workspace.` };
}

export function applyWorkspaceCommand(project: Project, command: WorkspaceCommand, selectedIds: readonly string[], stepId = project.steps[0].id, newPartId?: string): ChatEdit {
  const selected = selectedIds.flatMap((id) => project.pieces.find((piece) => piece.id === id && !piece.offcut) ?? []);
  if (command.kind === "clarify") return { project, text: command.text, selected: selectedIds.slice() };
  if (command.kind === "board") return addBoard(project, command, selected, stepId, newPartId);
  if (!selected.length) throw Error("Select the parts you want to move first.");
  let axis = command.axis ? axes.indexOf(command.axis) as 0 | 1 | 2 : null;
  let amount: number;
  let moving = selected;
  let description: string;
  if (command.kind === "gap") {
    if (selected.length !== 2) throw Error("Select two parts. The first stays in place and the second moves.");
    const [anchor, target] = selected;
    const a = bounds(anchor), b = bounds(target);
    const separations = axes.map((_, i) => Math.max(b.min[i] - a.max[i], a.min[i] - b.max[i]));
    if (axis === null) {
      const candidates = separations.flatMap((gap, i) => gap >= -epsilon ? [i as 0 | 1 | 2] : []);
      if (candidates.length !== 1) throw Error("Which direction should the gap run? Include X, Y or Z, such as “add 2 inches of space between these along X.”");
      axis = candidates[0];
    }
    const sign = target.position[axis] >= anchor.position[axis] ? 1 : -1;
    const gap = sign > 0 ? b.min[axis] - a.max[axis] : a.min[axis] - b.max[axis];
    if (gap < -epsilon && command.mode === "add") throw Error("The selected parts overlap along that axis. Ask to set an exact gap instead.");
    amount = (command.mode === "add" ? command.inches : command.inches - gap) * sign;
    moving = [target];
    description = `${partLabel(project, target.id)} now has ${formatPreciseInches(Math.max(0, gap + amount * sign))} of clear spacing from ${partLabel(project, anchor.id)} along ${axes[axis]}.`;
  } else {
    ({ axis, amount } = workspaceMoveOffset(command));
    description = `Moved ${moving.length === 1 ? partLabel(project, moving[0].id) : `${moving.length} parts`} ${formatPreciseInches(command.inches)} along ${amount < 0 ? "−" : "+"}${command.axis}.`;
  }
  const moved = moving.map((part) => {
    const position = [...part.position] as V3;
    position[axis] += amount;
    return { ...part, position };
  });
  exactWorkspacePositions(project, moved, axis);
  const byId = new Map(moved.map((part) => [part.id, part]));
  return { project: { ...project, pieces: project.pieces.map((part) => byId.get(part.id) ?? part) }, text: description, selected: selected.map(({ id }) => id) };
}

export async function requestWorkspaceCommand(project: Project, text: string, selected: string[], messages: ChatMessage[], signal: AbortSignal) {
  const response = await workshopRequest("/api/workspace-command", {
    method: "POST", headers: { "Content-Type": "application/json" }, signal,
    body: JSON.stringify({
      text,
      messages: messages.slice(-8),
      selected: selected.flatMap((id) => {
        const part = project.pieces.find((piece) => piece.id === id);
        return part ? [{ label: partLabel(project, part.id), name: part.name }] : [];
      }),
      walls: project.sections.filter((section) => section.generator?.type === "wall" || /\bwall\b/i.test(section.name)).map(({ name }) => name),
    }),
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error ?? "The workshop planner could not interpret that request.");
  return data.command as WorkspaceCommand | null;
}

export function saveWorkspaceThread(project: Project, thread: WorkspaceChat) {
  const others = (project.workspaceChats ?? []).filter(({ id }) => id !== thread.id);
  return { ...project, workspaceChats: [...others, { ...thread, messages: thread.messages.slice(-200) }].slice(-40) };
}

export function newWorkspaceThread(prompt: string, messages: ChatMessage[], bindingId?: string): WorkspaceChat {
  return { id: uid(), title: prompt.trim().slice(0, 100) || "Workshop chat", messages, ...(bindingId ? { bindingId } : {}) };
}
