import { connectorPhysicalIntent } from "./connectorIntent";
import { fastenerPhysicalIntent } from "./fastenerIntent";
import { floorBearingTolerance as epsilon } from "./floorBearingSeats";
import { floorJoistReference } from "./floorJoistReference";
import { listedPostCapDetail, reviewListedPostCap } from "./floorPostCaps";
import { listedPostBaseDetail, reviewListedPostBase } from "./floorPostBases";
import { cpt44Standoff, concretePostBaseForMaterial } from "./concretePostBaseReference";
import { cpt44AnchorageRevision, reviewCpt44CatalogAnchor } from "./cpt44Anchorage";
import { applyCpt44CombinedCheck, cpt44CombinedBasis, retainCpt44CombinedChecks } from "./cpt44CombinedChecks";
import { cpt44CombinedCheckSchema, floorPostConnectionEvidenceListSchema, floorPostConnectionInputSchema, hasConcurrentPostActions, hasLateralPostActions,
  type Cpt44CombinedCheck, type FloorPostConnectionEvidence, type FloorPostConnectionInput } from "./floorPostConnectionSchema";
import type { FloorPostReview } from "./floorPostChecks";
import { bindingHash } from "./ideaBindingState";
import type { Piece, Project, V3 } from "./model";
import { partLabel } from "./partLabels";
import { rotate } from "./spatial";
import { stockAxes } from "./stockAxes";
import { comparePostConnectionCase, type FloorPostConnectionCaseReview } from "./floorPostListedCases";

export { comparePostConnectionCase, postConnectionDirections, type FloorPostConnectionCaseReview } from "./floorPostListedCases";

export const floorPostConnectionSource = floorJoistReference.code;
export const floorPostConnectionScope =
  "R502.9 calls for positive connections that resist uplift and lateral displacement. Compare documented allowable-stress actions for each actual joint. Verify load combinations, the complete attachment into the wood or foundation, and stabilizing bracing separately.";

type JointReview = {
  postId: string;
  jointKey: string;
  otherId?: string;
  title: string;
  axes?: string[];
  uplift: number;
  eccentricUplift?: boolean;
  upliftMoments?: { x: number; z: number };
  evidence?: FloorPostConnectionEvidence;
  signature?: string;
  padCenterSignature?: string;
  cases?: FloorPostConnectionCaseReview[];
  status: "missing" | "unavailable" | "stale" | "pending" | "exceeded" | "within";
  detail: string;
};

function memberFacts(piece: Piece) {
  return [piece.id, piece.material, piece.size, piece.position, piece.rotation, piece.stockLengthAxis,
    piece.cutStock?.id, piece.cutPlanes, piece.rectangularOpenings, piece.roundOpenings];
}

function jointSignature(project: Project, post: Piece, other: Piece | undefined, jointKey: string, includeFooting = true) {
  const site = project.projectCode;
  const facts = site ? [site.region, site.siteReference, site.buildingAuthority, site.codePath, site.projectDate] : null;
  const pair = (a: string, b: string) => (a === post.id && b === other?.id) || (b === post.id && a === other?.id);
  const footing = includeFooting && jointKey === "base" && (!other || other.material === cpt44Standoff.material)
    ? project.floorFootingEvidence?.find(({ postId }) => postId === post.id) : undefined;
  return bindingHash([
    jointKey, memberFacts(post), other ? memberFacts(other) : null, facts,
    footing ? [footing.widthIn, footing.lengthIn, footing.thicknessIn, footing.contactWidthIn, footing.contactLengthIn, footing.depth] : null,
    ...(other?.material === cpt44Standoff.material && footing ? [[footing.bearingOffset, footing.siteSource]] : []),
    project.fastenerPlans.filter(({ head, receiver }) => pair(head.pieceId, receiver.pieceId)).map(fastenerPhysicalIntent),
    project.connectorPlans.filter(({ base, post }) => pair(base.pieceId, post.pieceId)).map(connectorPhysicalIntent),
  ]);
}

function horizontalAxes(post: Piece) {
  const { width, thickness } = stockAxes(post);
  return [width, thickness].map((index, i) => {
    const local: V3 = [0, 0, 0];
    local[index] = 1;
    const rotated = rotate(local, post.rotation);
    return `+${i ? "Depth" : "Width"} points toward model X ${Number(rotated[0].toFixed(3))}, Z ${Number(rotated[2].toFixed(3))}.`;
  });
}

export function floorPostConnectionReviews(project: Project, posts: readonly FloorPostReview[]): Map<string, JointReview[]> {
  type TopReaction = { uplift: number; eccentricUplift: boolean; x: number; z: number };
  const groups = new Map<string, { base?: FloorPostReview; section: boolean; eccentric: boolean; tops: Map<string, TopReaction> }>();
  const pieces = new Map(project.pieces.filter(({ offcut }) => !offcut).map((piece) => [piece.id, piece]));
  for (const post of posts) {
    const group = groups.get(post.postId) ?? { base: undefined, section: false, eccentric: false, tops: new Map<string, TopReaction>() };
    const piece = pieces.get(post.postId);
    group.section ||= !!post.section;
    group.eccentric ||= !!post.bending;
    if (post.supportedBy) group.base = post;
    for (const { beamId, force, minimumForce, point } of post.bearings) {
      const prior = group.tops.get(beamId);
      const uplift = Math.max(0, -(minimumForce ?? force));
      const dx = piece ? point[0] - piece.position[0] : 0;
      const dz = piece ? point[2] - piece.position[2] : 0;
      group.tops.set(beamId, { uplift: Math.max(prior?.uplift ?? 0, uplift),
        eccentricUplift: !!prior?.eccentricUplift || (uplift > epsilon && Math.hypot(dx, dz) > epsilon),
        x: Math.max(prior?.x ?? 0, uplift * Math.abs(dz)), z: Math.max(prior?.z ?? 0, uplift * Math.abs(dx)) });
    }
    groups.set(post.postId, group);
  }
  const moving = new Set(project.motionPlans?.flatMap(({ memberIds }) => memberIds));
  const connections = new Map([...groups].map(([postId, { base, section, eccentric, tops }]) => {
    const post = pieces.get(postId);
    const label = partLabel(project, postId);
    const savedTopIds = (project.floorPostConnectionEvidence ?? []).flatMap((row) => row.postId === postId && row.jointKey.startsWith("top/")
      ? [row.jointKey.slice("top/".length)] : []);
    const beamIds = [...new Set([...tops.keys(), ...savedTopIds])];
    const joints = beamIds.map((beamId) => ({
      key: `top/${beamId}`, otherId: beamId, uplift: tops.get(beamId)?.uplift ?? 0,
      upliftMoments: tops.get(beamId),
      eccentricUplift: tops.get(beamId)?.eccentricUplift, title: `Post ${label} to beam ${partLabel(project, beamId)}`,
    }));
    const incoming = [...tops.values()];
    // Keep one maximum per physical beam. Combining those independent maxima
    // and omitting opposing forces bounds the uplift through the post base.
    const baseUplift = incoming.reduce((sum, { uplift }) => sum + uplift, 0);
    const reviews = [...joints, { key: "base", otherId: base?.baseId, uplift: baseUplift,
      upliftMoments: incoming.reduce((sum, { x, z }) => ({ x: sum.x + x, z: sum.z + z }), { x: 0, z: 0 }),
      eccentricUplift: incoming.some(({ eccentricUplift }) => eccentricUplift), title: `Post ${label} base`,
    }].map(({ key: jointKey, title, otherId, uplift, eccentricUplift, upliftMoments }): JointReview => {
      const evidence = project.floorPostConnectionEvidence?.find((row) => row.postId === postId && row.jointKey === jointKey);
      const other = otherId && pieces.get(otherId);
      const row = { postId, jointKey, otherId, title, uplift, eccentricUplift,
        ...(eccentricUplift && { upliftMoments }), evidence };
      if ((jointKey !== "base" && otherId && !tops.has(otherId)) || !post || !section || moving.has(postId) || (otherId && (!other || moving.has(otherId))) || (!otherId && !base))
        return { ...row, status: "unavailable", detail: "Resolve the stationary joint and its supporting substrate before recording a connection comparison." };
      const signature = jointSignature(project, post, other || undefined, jointKey);
      const listedBase = evidence?.listedBase;
      const padCenterSignature = other && other.material === cpt44Standoff.material && listedBase?.model === "CPT44Z" && listedBase.catalogAnchor?.padCenters
        ? jointSignature(project, post, other, jointKey, false) : undefined;
      const current = { ...row, signature, padCenterSignature, axes: horizontalAxes(post) };
      const concrete = other ? concretePostBaseForMaterial(other.material) : undefined;
      if (!evidence) return { ...current, status: "missing", detail: concrete?.model === "ABA44"
        ? "Record the ABA44 installation, design loads and verified concrete anchor uplift allowance. Review the footing separately."
        : concrete?.model === "CPT44Z"
          ? "Record the CPT44Z orientation, design loads and documented concrete anchor allowances. Review the footing separately."
        : "Record the connector or designed detail and the applicable uplift and lateral cases." };
      if (evidence.signature !== signature) return { ...current, status: "stale",
        detail: padCenterSignature && evidence.padCenterSignature === padCenterSignature
          ? "The footing record changed. The saved anchor centers are still available for geometry checks. Reconfirm the catalog anchorage and connection load cases for the current footing."
          : "The members, substrate, orientation or modeled attachment changed. Reconfirm the joint comparison." };
      const listed = evidence.listedCap ? reviewListedPostCap(project, current, evidence.listedCap, evidence.cases)
        : evidence.listedBase ? reviewListedPostBase(project, current, evidence.listedBase, evidence.cases) : undefined;
      const detailKind = evidence.listedBase ? "base" : "cap";
      if (listed && "problem" in listed) return { ...current, status: "stale", detail: listed.problem };
      const cases = listed?.cases && evidence.listedBase?.model === "CPT44Z"
        ? listed.cases.map((result, index) => applyCpt44CombinedCheck(project, current, evidence, evidence.cases[index], result))
        : listed?.cases ?? evidence.cases.map(comparePostConnectionCase);
      if (cases.some(({ state }) => state === "exceeded")) return { ...current, cases, status: "exceeded",
        detail: cases.some(({ state, combinedCheck }) => state === "exceeded" && combinedCheck?.current &&
          Math.max(combinedCheck.connectorRatio, combinedCheck.anchorRatio) > 1)
          ? "At least one recorded case exceeds a documented combined-load limit."
          : listed ? `At least one recorded case exceeds the listed ${detailKind} limits.` : "At least one recorded case exceeds the entered joint limits." };
      if (listed && uplift > epsilon) return { ...current, cases, status: "pending",
        detail: `The modeled floor uplift needs an allowance applicable to its service load case. The recorded post ${detailKind} listing covers 10-minute design actions.` };
      const upliftCovered = Math.max(...evidence.cases.map(({ demand }) => demand.uplift)) + epsilon >= uplift;
      if (!upliftCovered) return { ...current, cases, status: "pending",
        detail: "The entered cases do not cover the uplift found in the recorded beam reactions." };
      if (cases.some(({ state }) => state === "pending")) return { ...current, cases, status: "pending",
        detail: evidence.listedBase?.model === "CPT44Z" && cases.some(({ state, directions }) => state === "pending" && directions.length > 1)
          ? "At least one CPT44Z case needs a complete directional and combined-load check for this installation."
          : listed ? `At least one case needs a detail for a load outside the listed ${detailKind} limits of use.`
          : "Complete the directional allowances or verify the interaction for simultaneous actions." };
      if (eccentricUplift || eccentric) return { ...current, cases, status: "pending",
        detail: `The directional checks are within the entered limits. Verify moment transfer from the eccentric ${eccentricUplift ? "uplift" : "gravity"} case at this joint.` };
      return { ...current, cases, status: "within", detail: cases.some(({ combinedCheck }) => combinedCheck?.current)
        ? "Directional and documented interaction checks are within their allowances for the recorded cases."
        : listed ? `The entered isolated design actions are within the listed ${detailKind} limits.`
        : "The entered cases are within the documented comparisons for this joint." };
    });
    return [postId, reviews];
  }));
  for (const evidence of project.floorPostConnectionEvidence ?? []) {
    const { postId, jointKey } = evidence;
    const rows = connections.get(postId) ?? [];
    if ((!evidence.listedCap && !evidence.listedBase) || rows.some((row) => row.jointKey === jointKey)) continue;
    const otherId = evidence.listedBase?.supportId ?? jointKey.slice("top/".length);
    connections.set(postId, [...rows, { postId, jointKey, otherId, uplift: 0, evidence, status: "unavailable",
      title: evidence.listedBase ? `Post ${partLabel(project, postId)} base on ${partLabel(project, otherId)}`
        : `Post ${partLabel(project, postId)} to beam ${partLabel(project, otherId)}`,
      detail: evidence.listedBase ? "The saved post base no longer has an active load path. Restore the joint and its load case to review it."
        : "The saved post cap no longer has an active beam-to-post load path. Restore the joint and its load case to review it." }]);
  }
  return connections;
}

export function saveFloorPostConnection(project: Project, joint: JointReview, input: FloorPostConnectionInput | null) {
  const { postId, jointKey, signature } = joint;
  const previous = project.floorPostConnectionEvidence?.find((row) => row.postId === postId && row.jointKey === jointKey);
  const plans = (project.floorPostConnectionEvidence ?? []).filter((row) => row.postId !== postId || row.jointKey !== jointKey);
  if (input) {
    if (!signature) throw Error("Restore the modeled joint before saving a connector comparison.");
    const record = floorPostConnectionInputSchema.parse(input);
    let padCenterSignature: string | undefined;
    if (record.listedCap || record.listedBase) {
      const post = project.pieces.find(({ id, offcut }) => !offcut && id === postId);
      const support = project.pieces.find(({ id, offcut }) => !offcut && id === joint.otherId);
      if (!post || !support || jointSignature(project, post, support, jointKey) !== signature)
        throw Error("The joint changed. Check the current connector fit before saving.");
      const listed = record.listedCap ? reviewListedPostCap(project, joint, record.listedCap, record.cases)
        : reviewListedPostBase(project, joint, record.listedBase!, record.cases);
      if ("problem" in listed) throw Error(listed.problem);
      if (record.listedBase?.model === "CPT44Z" && record.listedBase.catalogAnchor?.padCenters)
        padCenterSignature = jointSignature(project, post, support, jointKey, false);
    }
    const combinedChecks = record.listedBase?.model === "CPT44Z" ? retainCpt44CombinedChecks(previous, record.cases) : undefined;
    const lateralPostChecks = previous?.lateralPostChecks?.filter(({ caseName }) => record.cases.some(({ name, demand }) =>
      caseName === name && hasLateralPostActions(demand)));
    plans.push({ ...record, detail: savedConnectionDetail(record), postId, jointKey, signature,
      ...(padCenterSignature && { padCenterSignature }), ...(combinedChecks?.length && { combinedChecks }),
      ...(lateralPostChecks?.length && { lateralPostChecks }) });
  }
  return { ...project, floorPostConnectionEvidence: floorPostConnectionEvidenceListSchema.parse(plans), guideFingerprint: null };
}

export function saveCpt44CombinedCheck(project: Project, joint: JointReview, caseName: string, reviewedBasis: string, input: Cpt44CombinedCheck | null) {
  const { postId, jointKey, signature, otherId } = joint;
  const evidence = project.floorPostConnectionEvidence?.find((row) => row.postId === postId && row.jointKey === jointKey);
  const post = project.pieces.find(({ id, offcut }) => id === postId && !offcut);
  const support = project.pieces.find(({ id, offcut }) => id === otherId && !offcut);
  const installed = evidence?.listedBase;
  const load = evidence?.cases.find(({ name }) => name === caseName);
  if (!post || !support || !signature || evidence?.signature !== signature || installed?.model !== "CPT44Z" ||
    !load || !hasConcurrentPostActions(load.demand) || jointSignature(project, post, support, jointKey) !== signature)
    throw Error("Save the current CPT44Z connection and concurrent load case before recording its interaction check.");
  const basis = cpt44CombinedBasis(project, joint, evidence, load);
  if (basis !== reviewedBasis) throw Error("The load case or construction detail changed. Open the current interaction check.");
  const listed = reviewListedPostBase(project, joint, installed, evidence.cases);
  if ("problem" in listed) throw Error(listed.problem);
  const combinedChecks = evidence.combinedChecks?.filter((row) => row.caseName !== caseName) ?? [];
  if (input) combinedChecks.push({ ...cpt44CombinedCheckSchema.parse(input), caseName, basis });
  const plans = project.floorPostConnectionEvidence?.map((row) => row === evidence ? { ...row, combinedChecks } : row);
  return { ...project, floorPostConnectionEvidence: floorPostConnectionEvidenceListSchema.parse(plans), guideFingerprint: null };
}

const amount = (value: number) => Number(value.toPrecision(5));

export function floorPostConnectionCaseLines(row: FloorPostConnectionCaseReview) {
  return [
    `${row.name}. ${row.detail}${row.unity === null ? "" : ` Linear interaction ${amount(row.unity * 100)}%.`}`,
    ...row.directions.map(({ label, demand, limit }) =>
      `${label} · ${amount(demand)} lbf demand · ${limit ?? "unrecorded"}${limit === null ? " allowance" : " lbf allowable"}.`),
    ...(row.combinedCheck ? [row.combinedCheck.current
      ? `Documented interaction · connector ${amount(row.combinedCheck.connectorRatio)} · anchor group ${amount(row.combinedCheck.anchorRatio)} demand-to-capacity · ${row.combinedCheck.source}.`
      : `Previous interaction source · ${row.combinedCheck.source}. Reconfirm it for the current case.`] : []),
  ];
}

function savedConnectionDetail(record: FloorPostConnectionInput) {
  if (record.listedCap) return listedPostCapDetail(record.listedCap.model);
  if (record.listedBase) return listedPostBaseDetail(record.listedBase);
  return record.detail;
}

export function floorPostConnectionLines({ title, detail, uplift, evidence, cases, axes, jointKey, upliftMoments, status }: JointReview) {
  const demand = jointKey === "base" ? `${amount(uplift)} lbf modeled base uplift bound. It sums the largest upward reaction from each beam and omits resisting weight and downward reactions.`
    : `${amount(uplift)} lbf upward reaction in the recorded beam cases.`;
  const listed = evidence?.listedCap ?? evidence?.listedBase;
  const anchor = evidence?.listedBase;
  const catalogAnchor = anchor?.model === "CPT44Z" ? anchor.catalogAnchor : undefined;
  const catalogReview = catalogAnchor ? reviewCpt44CatalogAnchor(catalogAnchor) : undefined;
  const catalog = catalogReview && "row" in catalogReview ? catalogReview : undefined;
  const cpt44Anchor = anchor?.model === "CPT44Z" ? ([
    ["Uplift", catalog?.uplift ?? anchor.anchorUpliftLbf], ["F1", catalog?.f1 ?? anchor.anchorF1Lbf], ["F2", catalog?.f2 ?? anchor.anchorF2Lbf],
  ] as const).map(([direction, allowable]) => `${direction} ${allowable === null ? "unrecorded" : `${amount(allowable)} lbf`}`).join(" · ") : undefined;
  const catalogLimits = catalogAnchor?.padCenters && (status === "stale" || status === "unavailable")
    ? "catalog capacities require review" : cpt44Anchor;
  return [title, detail, ...(uplift > epsilon ? [demand] : []),
    ...(upliftMoments ? [`Off-center modeled uplift · up to ${amount(upliftMoments.x)} lbf·in about model X and ${amount(upliftMoments.z)} lbf·in about model Z.`] : []),
    ...(evidence ? [`Connection detail · ${savedConnectionDetail(evidence)}. Design basis · ${evidence.source}.`, ...axes ?? []] : []),
    ...(listed ? [`${listed.reportRevision} · 10-minute ASD · recorded minimum specific gravity ${amount(listed.specificGravity)}, maximum moisture ${amount(listed.moisturePercent)}%, maximum sustained temperature ${amount(listed.temperatureF)}°F.`] : []),
    ...(anchor?.model === "ABA44" ? [`Concrete anchor · ${amount(anchor.anchorUpliftLbf)} lbf documented uplift allowance. Design basis · ${anchor.anchorSource}. Footing resistance is checked separately.`] : []),
    ...(anchor?.model === "CPT44Z" ? catalogAnchor && catalog?.row
      ? [`CPT44Z catalog anchorage · ${catalog.row.method} · ${catalog.row.layout} · ${catalogAnchor.concrete} concrete · ${catalogAnchor.embedmentIn} in effective embedment · ${amount(catalogAnchor.edgeIn)} in recorded edge distance${catalogAnchor.padCenters ? " calculated from the recorded pad and both anchor centers" : ""} · ${catalogLimits}. ${cpt44AnchorageRevision}. Installation basis · ${anchor.anchorSource}. Footing resistance is checked separately.`]
      : [`CPT44Z documented anchorage · ${cpt44Anchor}. Design basis · ${anchor.anchorSource}. Footing resistance is checked separately.`] : []),
    ...(cases ?? []).flatMap(floorPostConnectionCaseLines)];
}

export type FloorPostConnectionReview = JointReview;
