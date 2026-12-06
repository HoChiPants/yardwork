import { Vector3 } from "three";
import { floorBearingTolerance as epsilon, levelFloorMember } from "./floorBearingSeats";
import { receiverPointLoadEffects } from "./floorBeamAnalysis";
import { braceBoltLayoutLines } from "./braceBoltLayout";
import { beamDiagonalActionLine, beamDiagonalComparison, beamDiagonalCompressionLines, beamDiagonalOptions, beamDiagonalTensionLines,
  type BeamDiagonalCheck } from "./floorBeamDiagonals";
import { isSawnFramingStock } from "./floorJoistCuts";
import { floorMemberRestraintFacts, type FloorPostReview } from "./floorPostChecks";
import { floorPostConnectionEvidenceListSchema } from "./floorPostConnectionSchema";
import type { FloorPostConnectionReview } from "./floorPostConnections";
import { floorPostLateralReviews, type FloorPostLateralReview } from "./floorPostLateral";
import { beamBracingInputSchema, beamBracingLayoutSchema, type BeamBracingInput, type BeamBracingLayout } from "./floorPostLateralSchema";
import { reviewUpperPostRestraint } from "./floorUpperPostRestraint";
import { bindingHash } from "./ideaBindingState";
import type { Piece, Project, V3 } from "./model";
import { partLabel } from "./partLabels";
import { rotate } from "./spatial";
import { stockAxes } from "./stockAxes";
import { pieceThroughOpenings } from "./throughOpenings";

export const floorBeamBracingSource = "https://awc.org/product/2021-sdpws/";
export const floorBeamBracingScope = "Trace this post’s horizontal force into a level sawn beam with two discrete cross-beam restraints and one axial restraint. Stations run from the modeled stock start. Use the cited project design for the beam, the actual restraint connections and the onward bracing path under simultaneous loads.";

type BracingDemand = {
  lengthIn: number;
  stationIn: number;
  alongLbf: number;
  acrossLbf: number;
  rollLbfIn: number;
  outOfPlaneLbfIn: number;
};

type BracingEffects = {
  nearCrossLbf: number;
  farCrossLbf: number;
  peakShearLbf: number;
  peakMomentLbfIn: number;
  nearAlongLbf: number;
  farAlongLbf: number;
  beamAxialLbf: number;
};

export function beamBracingEffects(demand: BracingDemand, layout: BeamBracingLayout): BracingEffects | { problem: string } {
  const { lengthIn, stationIn, alongLbf, acrossLbf } = demand;
  const { nearIn, farIn, axialAt } = layout;
  if (!beamBracingLayoutSchema.safeParse(layout).success || nearIn >= farIn - epsilon || farIn > lengthIn + epsilon ||
    stationIn < nearIn - epsilon || stationIn > farIn + epsilon)
    return { problem: "Enter two distinct restraint stations on the beam with the post reaction between them or directly at a restraint." };

  const cross = receiverPointLoadEffects(nearIn, farIn, [{ station: stationIn, force: acrossLbf }]);
  const axialStation = axialAt === "near" ? nearIn : farIn;
  const axial = Math.abs(stationIn - axialStation) <= epsilon ? 0 : alongLbf * (axialAt === "near" ? 1 : -1);
  return { nearCrossLbf: cross.nearForce || 0, farCrossLbf: cross.farForce || 0, peakShearLbf: cross.peakShear, peakMomentLbfIn: cross.peakMoment * 12,
    nearAlongLbf: axialAt === "near" ? alongLbf || 0 : 0, farAlongLbf: axialAt === "far" ? alongLbf || 0 : 0, beamAxialLbf: axial || 0 };
}

const intact = (piece: Piece) => isSawnFramingStock(piece.material) && !piece.cutPlanes.length && !pieceThroughOpenings(piece).length;

function postAxis(timber: Piece, index: number) {
  const axis: V3 = [0, 0, 0];
  axis[index] = 1;
  return new Vector3(...rotate(axis, timber.rotation));
}

type BracingEvidence = NonNullable<NonNullable<FloorPostLateralReview["evidence"]>["beamBracing"]>;
type BracingReview = {
  name: string;
  detail: string;
  status: FloorPostReview["status"];
  evidence?: BracingEvidence;
  demand?: BracingDemand;
  basis?: string;
  beam?: string;
  upliftLbf?: number;
  diagonalOptions?: ReturnType<typeof beamDiagonalOptions>;
  diagonalChecks?: BeamDiagonalCheck[];
};
type Upper = ReturnType<typeof reviewUpperPostRestraint>;

function diagonalChecks(options: ReturnType<typeof beamDiagonalOptions>, design: BeamBracingInput, effects: BracingEffects):
  { checks: BeamDiagonalCheck[]; basis?: string } | { problem: string } {
  const inputs = [[design.nearBrace, design.nearIn, effects.nearCrossLbf], [design.farBrace, design.farIn, effects.farCrossLbf]] as const;
  const checks: BeamDiagonalCheck[] = [];
  for (const [input, station, crossLbf] of inputs) {
    if (!input) continue;
    const option = options.find(({ pieceId, anchorId, stationIn }) =>
      pieceId === input.pieceId && anchorId === input.anchorId && Math.abs(station - stationIn) <= epsilon);
    if (!option || checks.some(({ geometry }) => geometry.pieceId === option.pieceId))
      return { problem: "Choose a distinct modeled diagonal at each selected restraint station, with contact at both ends." } as const;
    const check = beamDiagonalComparison(option, crossLbf, input);
    if ("problem" in check) return { problem: check.problem } as const;
    checks.push(check);
  }
  return { checks, basis: checks.length ? bindingHash(checks.map(({ geometry }) => geometry.basis)) : undefined } as const;
}

export function reviewFloorBeamBracing(project: Project, post: FloorPostReview, member: FloorPostLateralReview, upper: Upper): BracingReview | undefined {
  const evidence = member.evidence?.beamBracing;
  if (!upper && !evidence) return;
  const row = { name: member.name, evidence };
  const link = upper?.evidence;
  if (!link || !upper.effects || !["within", "exceeded", "partial"].includes(upper.status))
    return { ...row, status: evidence ? "stale" : "missing", detail: "Link or reconfirm a current upper joint case to calculate the horizontal load entering the beam." };
  const beam = project.pieces.find(({ id, offcut }) => id === link.beamId && !offcut);
  const timber = project.pieces.find(({ id, offcut }) => id === post.postId && !offcut);
  const frame = beam && levelFloorMember(beam);
  if (!beam || !timber || !frame || !intact(beam) || !intact(timber))
    return { ...row, status: "unavailable", detail: "This bracing model needs a level, intact rectangular sawn beam and an intact sawn post." };
  const axes = stockAxes(timber);
  const grain = postAxis(timber, axes.length);
  if (Math.hypot(grain.x, grain.z) > epsilon)
    return { ...row, status: "unavailable", detail: "This bracing model applies to a plumb post. Use a project analysis for an inclined member." };
  const offset = new Vector3(...timber.position)
    .addScaledVector(grain, Math.sign(grain.y) * timber.size[axes.length] / 2).sub(frame.origin);
  const stationIn = offset.dot(frame.direction);
  if (Math.abs(offset.dot(frame.across)) > epsilon || stationIn < -epsilon || stationIn > frame.long + epsilon)
    return { ...row, status: "unavailable", detail: "This model needs the post’s upper pin centered across the width of the receiving beam and on its stock length. Use a project analysis for eccentric plan loads." };

  const reaction = upper.effects.upper;
  const force = postAxis(timber, axes.width).multiplyScalar(reaction.width).addScaledVector(postAxis(timber, axes.thickness), reaction.depth);
  const alongLbf = force.dot(frame.direction), acrossLbf = force.dot(frame.across);
  const lever = beam.size[frame.depthAxis] / 2;
  const demand = { lengthIn: frame.long, stationIn, alongLbf, acrossLbf, rollLbfIn: -lever * acrossLbf, outOfPlaneLbfIn: lever * alongLbf };
  const jointKey = `top/${beam.id}`;
  const incoming = project.floorPostConnectionEvidence?.filter((joint) => joint.jointKey === jointKey) ?? [];
  const upliftLbf = incoming.find(({ postId }) => postId === post.postId)?.cases.find(({ name }) => name === link.caseName)?.demand.uplift;
  const basis = bindingHash([link, demand, incoming, post.load, project.projectCode, floorMemberRestraintFacts(project, beam),
    project.floorBeamEvidence?.filter(({ pieceId }) => pieceId === beam.id),
    project.floorBeamRollEvidence?.filter(({ pieceId }) => pieceId === beam.id)]);
  const diagonalOptions = beamDiagonalOptions(project, beam, frame);
  const current = { ...row, demand, basis, beam: partLabel(project, beam.id), upliftLbf, diagonalOptions };
  if (!evidence) return { ...current, status: "missing", detail: "Locate both cross-beam restraints and cite the simultaneous beam and bracing design." };
  if (evidence.basis !== basis) return { ...current, status: "stale", detail: "The beam, joint actions or load basis changed. Reconfirm the bracing design." };
  const { nearIn, farIn, axialAt } = evidence;
  const effects = beamBracingEffects(demand, { nearIn, farIn, axialAt });
  if ("problem" in effects)
    return { ...current, status: "stale", detail: "Reconfirm the restraint stations for the current beam and load." };
  const diagonals = diagonalChecks(diagonalOptions, evidence, effects);
  if ("problem" in diagonals) return { ...current, status: "stale", detail: diagonals.problem };
  if (diagonals.basis !== evidence.diagonalsBasis)
    return { ...current, status: "stale", detail: "A modeled diagonal, its lower support or its connection layout changed. Reconfirm both brace pins and their design values." };
  const reviewed = { ...current, diagonalChecks: diagonals.checks };
  const exceeded = [evidence.beamRatio, evidence.nearRatio, evidence.farRatio].some((ratio) => ratio > 1);
  if (diagonals.checks.some((check) => check.wrongSense))
    return { ...reviewed, status: "exceeded", detail: "A modeled diagonal cannot resist the calculated tension or compression direction for this case." };
  if (diagonals.checks.some((check) => check.compression?.slender))
    return { ...reviewed, status: "exceeded", detail: "A compressed sawn diagonal exceeds the NDS effective slenderness limit of 50." };
  if (diagonals.checks.some((check) => check.boltLayouts?.exceeded))
    return { ...reviewed, status: "exceeded", detail: "A modeled brace connection has a spacing, distance, clearance or stock fit violation. Check the connection details below." };
  if (exceeded || diagonals.checks.some((check) => check.exceeded))
    return { ...reviewed, status: "exceeded", detail: "A beam, bracing restraint, diagonal or diagonal connection demand-to-capacity ratio exceeds 1.0." };
  if (upper.status !== "within") return { ...reviewed, status: "partial", detail: "The recorded bracing ratios are within limits. Resolve the upstream beam-to-post connection to complete this transfer." };
  return { ...reviewed, status: "within", detail: "The documented beam and both bracing restraints are within their recorded limits for this case." };
}

export function saveFloorBeamBracing(project: Project, post: FloorPostReview, base: FloorPostConnectionReview,
  connections: readonly FloorPostConnectionReview[], caseName: string, reviewedBasis: string | undefined, input: BeamBracingInput | null): Project {
  const member = floorPostLateralReviews(project, post, base).find(({ name }) => name === caseName);
  const upper = member && reviewUpperPostRestraint(project, post, member, connections);
  const current = member && reviewFloorBeamBracing(project, post, member, upper);
  if (!current || current.basis !== reviewedBasis || (input && (!current.basis || !current.demand)))
    throw Error("Open the current beam bracing comparison before saving the design.");
  const parsed = input && beamBracingInputSchema.parse(input);
  let diagonalsBasis: string | undefined;
  if (parsed && current.demand) {
    const { nearIn, farIn, axialAt } = parsed;
    const effects = beamBracingEffects(current.demand, { nearIn, farIn, axialAt });
    if ("problem" in effects) throw Error(effects.problem);
    const checked = diagonalChecks(current.diagonalOptions ?? [], parsed, effects);
    if ("problem" in checked) throw Error(checked.problem);
    diagonalsBasis = checked.basis;
  }
  const updated = (project.floorPostConnectionEvidence ?? []).map((row) => row.postId !== post.postId || row.jointKey !== "base" ? row : {
    ...row, lateralPostChecks: row.lateralPostChecks?.map((check) => {
      if (check.caseName !== caseName) return check;
      const { beamBracing: _previous, ...other } = check;
      return parsed && current.basis ? { ...other, beamBracing: {
        ...parsed, basis: current.basis, ...(diagonalsBasis && { diagonalsBasis }),
      } } : other;
    }),
  });
  return { ...project, floorPostConnectionEvidence: floorPostConnectionEvidenceListSchema.parse(updated), guideFingerprint: null };
}

const amount = (value: number) => Math.abs(value) < 1e-9 ? 0 : Number(value.toPrecision(7));

export function beamBracingEffectLines(result: ReturnType<typeof beamBracingEffects>) {
  if ("problem" in result) return [result.problem];
  const axial = amount(result.beamAxialLbf);
  return [
    `Near restraint · ${amount(result.nearAlongLbf)} lbf along beam · ${amount(result.nearCrossLbf)} lbf across beam.`,
    `Far restraint · ${amount(result.farAlongLbf)} lbf along beam · ${amount(result.farCrossLbf)} lbf across beam.`,
    `Beam in-plane actions from this post · peak shear ${amount(result.peakShearLbf)} lbf · peak bending ${amount(result.peakMomentLbfIn)} lbf·in · axial ${Math.abs(axial)} lbf${axial === 0 ? "" : axial > 0 ? " tension" : " compression"}.`,
  ];
}

export function floorBeamBracingLines({ detail, demand, evidence, basis, beam, upliftLbf, diagonalChecks }: BracingReview) {
  const lines = [detail];
  if (demand) lines.push(
    `${beam} · post at ${amount(demand.stationIn)} in of ${amount(demand.lengthIn)} in from stock start · ${amount(demand.alongLbf)} lbf along beam · ${amount(demand.acrossLbf)} lbf across beam.`,
    `Equivalent centerline couples from the underside load · roll ${amount(demand.rollLbfIn)} lbf·in about the along axis · ${amount(demand.outOfPlaneLbfIn)} lbf·in about the across axis. The project design must carry these couples.`,
  );
  if (upliftLbf) lines.push(`Concurrent uplift at the upper joint · ${amount(upliftLbf)} lbf. The project design must carry vertical actions.`);
  if (!evidence) return lines;
  if (evidence.basis !== basis || !demand || !diagonalChecks) return [...lines, `Previous bracing design · ${evidence.source}.`];
  const { nearIn, farIn, axialAt, nearDetail, farDetail, beamRatio, nearRatio, farRatio, source } = evidence;
  return [...lines, `Near restraint ${nearDetail} at ${nearIn} in · far restraint ${farDetail} at ${farIn} in · axial restraint at the ${axialAt} station.`,
    ...beamBracingEffectLines(beamBracingEffects(demand, { nearIn, farIn, axialAt })),
    ...diagonalChecks.flatMap(({ geometry, action, memberRatio, upperRatio, lowerRatio, wrongSense, compression, tension, pins, boltLayouts }) => [
      beamDiagonalActionLine(geometry, action),
      ...(compression ? beamDiagonalCompressionLines(compression) : []),
      ...(tension ? beamDiagonalTensionLines(tension, pins) : []),
      ...(boltLayouts?.upper ? braceBoltLayoutLines("Beam pin", boltLayouts.upper) : []),
      ...(boltLayouts?.lower ? braceBoltLayoutLines("Lower pin", boltLayouts.lower) : []),
      `Diagonal ASD demand-to-capacity · brace ${memberRatio === null ? "slenderness exceeded" : amount(memberRatio)} · beam pin ${amount(upperRatio)} · lower pin ${amount(lowerRatio)}.`,
      ...(wrongSense ? ["The recorded brace is limited to the opposite force direction."] : []),
    ]),
    `Documented ASD demand-to-capacity · beam ${beamRatio} · near restraint ${nearRatio} · far restraint ${farRatio} · ${source}.`];
}
