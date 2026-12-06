import { aba44Standoff, cpt44Standoff, type ConcretePostBase } from "./concretePostBaseReference";
import { concreteStandoffMatches, concreteStandoffObstruction, concreteStandoffPost } from "./concretePostStandoff";
import { floorBearingTolerance as epsilon } from "./floorBearingSeats";
import { part, type Project, type V3 } from "./model";
import { ensurePartLabels, partLabel } from "./partLabels";
import { parsePostWindDemand } from "./postConnectionWind";
import { rotate } from "./spatial";

export const concreteBaseScope = "The 1 in model shows the post bearing seat above the concrete datum. Confirm the actual flange and anchor clearances, washer, specified screws, bracing, concrete anchor design, and footing. Support contact in the model does not establish an installed capacity.";

export const cpt44BaseScope = "The 1 in model shows the bearing seat above concrete. Confirm room to cut the knife-plate slot, drill the three specified dowels and install the two anchors. Verify the upper restraint, anchors and footing for the actual site.";

export function concreteBaseRequest(prompt: string) {
  const match = /^(?:please )?(?:preview|fit|try|add) (?:an? )?(?:(ABA44Z?|CPT44Z)(?: concrete)?(?: post (?:base|tie))?|concrete post base) (?:for|under) (p\d{1,6})(?: with (.+?))?[.!?]*$/i.exec(prompt.trim());
  return match && {
    kind: "preview" as const,
    label: `P${String(Number(match[2].slice(1))).padStart(3, "0")}`,
    reference: match[1]?.toUpperCase() === "CPT44Z" ? cpt44Standoff : aba44Standoff,
    windText: match[3],
    wind: match[3] ? parsePostWindDemand(match[3]) : undefined,
  };
}

export function concreteBaseComparisonRequest(prompt: string) {
  const match = /^(?:please )?compare (?:the )?concrete post bases (?:for|under) (p\d{1,6})(?: with (.+?))?[.!?]*$/i.exec(prompt.trim());
  if (!match) return;
  const label = `P${String(Number(match[1].slice(1))).padStart(3, "0")}`;
  const windText = match[2];
  const unspecified = /^(\d+(?:,\d{3})*(?:\.\d+)?) lbf (?:of )?wind lateral$/i.exec(windText ?? "");
  const lateral = unspecified ? Number(unspecified[1].replace(/,/g, "")) : undefined;
  const wind = windText ? parsePostWindDemand(windText.replace(/ lbf of wind /gi, " lbf wind ")) : undefined;
  return { kind: "compare" as const, label, windText, wind, lateral };
}

export function previewConcretePostBase(project: Project, label: string, reference: ConcretePostBase = aba44Standoff,
  trialBaseId?: string) {
  const labeled = ensurePartLabels(project);
  const id = labeled.partLabels.find((row) => row.label === label)?.partId;
  const original = project.pieces.find((piece) => piece.id === id);
  const axes = original && concreteStandoffPost(original);
  if (!original || !axes || project.motionPlans?.some(({ memberIds }) => memberIds.includes(original.id)))
    return { problem: "Choose a stationary, intact nominal 4×4 post." };
  const prior = trialBaseId ? project.pieces.find(({ id }) => id === trialBaseId) : undefined;
  if (trialBaseId && (!prior || !concreteStandoffMatches(prior, original) ||
    project.motionPlans?.some(({ memberIds }) => memberIds.includes(trialBaseId))))
    return { problem: "Restore the stationary trial base and its full seat contact before switching hardware." };
  const height = original.size[axes.length];
  const bottom = original.position[1] - height / 2;
  if (Math.abs(bottom) > epsilon && Math.abs(bottom - 1) > epsilon)
    return { problem: "The post bottom must meet the modeled concrete datum or sit 1 in above it for this base preview." };
  const trim = Math.abs(bottom) <= epsilon;
  if (trim && (original.cutStock || height <= 1 + epsilon))
    return { problem: "This preview needs an unassigned post blank to reserve the 1 in standoff. Check the recorded stock and cuts before shortening." };
  const position = [...original.position] as V3, size = [...original.size] as V3;
  if (trim) {
    size[axes.length] -= 1;
    position[1] += 0.5;
  }
  if (reference.model === "CPT44Z" && size[axes.length] < reference.postEngagementIn)
    return { problem: "The post is too short for this CPT44Z knife-plate preview." };
  const post = { ...original, position, size, stockLengthAxis: axes.length };
  const local: V3 = [0, 0, 0];
  local[axes.width] = 1;
  const width = rotate(local, post.rotation);
  const name = `${reference.model} standoff bearing model`;
  const base = prior ? { ...prior, name, material: reference.material }
    : part(name, reference.material, [...reference.size], [post.position[0], 0.5, post.position[2]], post.stepId, post.assembly,
      [0, Math.atan2(-width[2], width[0]), 0]);
  if (!concreteStandoffMatches(base, post)) return { problem: "The post does not meet the modeled standoff seat." };
  const blocking = concreteStandoffObstruction(project, base, original.id);
  if (blocking) return { problem: `The modeled standoff overlaps ${partLabel(labeled, blocking.id)}. Resolve the base area first.` };
  const pieces = labeled.pieces.map((piece) => piece.id === post.id ? post : piece.id === prior?.id ? base : piece);
  if (!prior) pieces.push(base);
  return { project: ensurePartLabels({ ...labeled, pieces,
    guideFingerprint: null }), post, base, trim };
}
