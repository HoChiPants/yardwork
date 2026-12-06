import { connectorPhysicalIntent } from "./connectorIntent";
import { evaluateGuardBayGeometry, guardDimension } from "./deckGuardBayGeometry";
import { deckGuardBuildingPlanning, deckGuardParts, reviewDeckGuard } from "./deckGuardChecks";
import { guardPointLoadLbf } from "./deckGuardDemand";
import { guardBayEvidenceSchema, guardBayInputSchema, type GuardBayInput } from "./deckGuardBaySchema";
import { fastenerPhysicalIntent } from "./fastenerIntent";
import { floorBearingTolerance as epsilon } from "./floorBearingSeats";
import { bindingHash } from "./ideaBindingState";
import type { Project } from "./model";
import { partLabel } from "./partLabels";
import { pieceThroughOpenings } from "./throughOpenings";

export const guardInfillLoadLbf = 50;
export const guardBayScope = "2021 IRC R312 and Table R301.5 reference for a straight, level wood guard bay with balusters between two rails. The guard is separate from the handrail. Verify local adoption and field dimensions.";
export { deckGuardBuildingPlanning };

export function guardBayMemberIds(bay: GuardBayInput) {
  return [bay.topId, bay.bottomId, bay.deckingId, ...bay.postIds, ...bay.balusterIds];
}

function baySignature(project: Project, input: GuardBayInput) {
  const ids = new Set(guardBayMemberIds(input));
  const moving = new Set(project.motionPlans?.flatMap(({ memberIds }) => memberIds));
  const members = project.pieces.filter(({ id }) => ids.has(id)).sort((a, b) => a.id.localeCompare(b.id)).map((piece) => [
    piece.id, piece.position, piece.rotation, piece.size, piece.material, piece.cutStock, piece.stockLengthAxis,
    piece.offcut, moving.has(piece.id), piece.cutPlanes, pieceThroughOpenings(piece),
  ]);
  const plans = project.fastenerPlans.filter(({ head, receiver }) => ids.has(head.pieceId) && ids.has(receiver.pieceId))
    .sort((a, b) => a.id.localeCompare(b.id)).map(fastenerPhysicalIntent);
  const connectors = project.connectorPlans.filter(({ base, post }) => ids.has(base.pieceId) && ids.has(post.pieceId))
    .sort((a, b) => a.id.localeCompare(b.id)).map(connectorPhysicalIntent);
  const { region, siteReference, buildingAuthority, codePath } = project.projectCode ?? {};
  return bindingHash([input, members, plans, connectors, region, siteReference, buildingAuthority, codePath]);
}

export function evaluateGuardBay(project: Project, input: GuardBayInput, rateAssembly = true) {
  const geometry = evaluateGuardBayGeometry(project, input);
  if (!("spanIn" in geometry) || geometry.spanIn === undefined) return {
    geometry, comparisons: [], issues: [geometry.error ?? "Model the rail bay to check the layout."], missing: [], unavailable: true,
  };
  const { capacity } = input;
  const issues = [...geometry.issues];
  const missing: string[] = [];
  const maxSphere = Math.max(...geometry.openings.map(({ sphereIn }) => sphereIn));
  const under = geometry.openings[0];
  const span = geometry.spanIn;
  const maxMoment = guardPointLoadLbf * span / 4;
  const { railDepthIn: depth, railWidthIn: width } = geometry;
  const comparisons = [
    `Clear span ${guardDimension(span)} in · top rail ${guardDimension(geometry.heightIn)} in above decking.`,
    `Opening below the lower rail ${guardDimension(under.heightIn)} in high · largest modeled sphere ${guardDimension(maxSphere)} in.`,
    `Separate top-rail cases · ${guardPointLoadLbf} lbf outward and ${guardPointLoadLbf} lbf downward. Infill · ${guardInfillLoadLbf} lbf normal to the bay over 1 ft².`,
    `Simple-span point-load comparison · ${guardDimension(maxMoment)} lbf·in maximum moment · up to ${guardPointLoadLbf} lbf at either end. Gross rail bending stress ${guardDimension(6 * maxMoment / (depth * width ** 2))} psi outward and ${guardDimension(6 * maxMoment / (width * depth ** 2))} psi downward.`,
  ];
  if (!capacity || !rateAssembly) missing.push("Confirm the documented assembly allowable loads for both top-rail cases and the installed infill over 1 ft².");
  else {
    comparisons.push(`Documented assembly · ${capacity.maxSpanIn} in maximum span · ${capacity.outwardLbf} lbf outward · ${capacity.downwardLbf} lbf downward · ${capacity.infillLbf} lbf infill.`,
      `Fastening and source · ${capacity.detail} · ${capacity.source}.`);
    if (span > capacity.maxSpanIn + epsilon) issues.push("The clear span exceeds the documented assembly limit.");
    if (capacity.outwardLbf < guardPointLoadLbf) issues.push("The assembly allowable is below the outward top-rail load.");
    if (capacity.downwardLbf < guardPointLoadLbf) issues.push("The assembly allowable is below the downward top-rail load.");
    if (capacity.infillLbf < guardInfillLoadLbf) issues.push("The assembly allowable is below the normal infill load over 1 ft².");
  }
  for (const id of input.postIds) {
    const result = reviewDeckGuard(project, id);
    const post = partLabel(project, id);
    if (result.status !== "within" || !result.evidence) {
      missing.push(`${post} needs a current guard-post attachment comparison into the deck joists.`);
    } else if (Math.abs(result.evidence.heightIn - geometry.heightIn) > epsilon) {
      missing.push(`${post} attachment height differs from this bay. Recheck the point of load application.`);
    }
  }
  return { geometry, comparisons, issues, missing, unavailable: false };
}

type Review = {
  status: "missing" | "measure" | "exceeded" | "evidence" | "within" | "stale";
  detail: string;
  evidence?: NonNullable<Project["deckGuardBays"]>[number];
  result?: ReturnType<typeof evaluateGuardBay>;
};

export function reviewGuardBay(project: Project, topId: string): Review {
  const evidence = project.deckGuardBays?.find((bay) => bay.topId === topId);
  if (!evidence) return { status: "missing", detail: "Choose both rails, their two posts and the finished deck surface to measure this bay." };
  const { signature, ...input } = evidence;
  const current = signature === baySignature(project, input);
  const result = evaluateGuardBay(project, input, current);
  if (!current) return { evidence, result, status: "stale", detail: "The bay, its fastener plans or project code settings changed. Confirm the assembly for the current geometry." };
  if (result.unavailable) return { evidence, result, status: "measure", detail: "Resolve the modeled bay geometry to compare its openings and loads." };
  if (result.issues.length) return { evidence, result, status: "exceeded", detail: "The modeled bay has unresolved geometry or load checks." };
  if (result.missing.length) return { evidence, result, status: "evidence", detail: "The modeled openings screen is within the reference. Load-path evidence is still needed." };
  return { evidence, result, status: "within", detail: "The modeled openings and documented assembly allowables are within the selected reference comparisons." };
}

export function saveGuardBay(project: Project, topId: string, input: GuardBayInput | null): Project {
  const rows = (project.deckGuardBays ?? []).filter((bay) => bay.topId !== topId);
  if (input) {
    const parsed = guardBayInputSchema.parse(input);
    if (topId !== parsed.topId || !deckGuardParts(project).framing.some(({ id }) => id === topId)) throw Error("Select a current level wood top rail.");
    rows.push({ ...parsed, signature: baySignature(project, parsed) });
  }
  return { ...project, deckGuardBays: guardBayEvidenceSchema.parse(rows), guideFingerprint: null };
}

export function guardBayReviewLines({ detail, result }: Review) {
  return [detail, ...result?.comparisons ?? [], ...result?.issues ?? [], ...result?.missing ?? []];
}

export function guardBayGuideLines(project: Project) {
  if (!project.deckGuardBays?.length) return [];
  return [guardBayScope, ...project.deckGuardBays.flatMap(({ topId, bottomId, deckingId, postIds }) => [
    `Guard bay ${partLabel(project, topId)} · lower rail ${partLabel(project, bottomId)} · decking ${partLabel(project, deckingId)} · posts ${postIds.map((id) => partLabel(project, id)).join(" and ")}.`,
    ...guardBayReviewLines(reviewGuardBay(project, topId)),
  ])];
}
