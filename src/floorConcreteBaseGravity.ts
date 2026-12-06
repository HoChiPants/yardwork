import { concretePostBaseForMaterial, type ConcretePostBase } from "./concretePostBaseReference";
import { floorBearingTolerance as epsilon } from "./floorBearingSeats";
import { floorConcreteBaseGravityEvidenceListSchema, type FloorConcreteBaseGravityInput } from "./floorConcreteBaseGravitySchema";
import type { FloorPostReview } from "./floorPostChecks";
import { reviewFloorPostBases } from "./floorPostBases";
import { bindingHash } from "./ideaBindingState";
import type { Piece, Project } from "./model";

export const floorConcreteBaseGravityScope = "Compares centered ASD compression for a recorded floor live-load case against the listed connector and documented concrete transfer limits. The CPT44Z also requires the allowable compression of the wood at the connection. Verify permanent-load combinations, post buckling, footing and soil bearing, and lateral restraint separately.";

type ConcreteBaseGravityReview = {
  evidence?: NonNullable<Project["floorConcreteBaseGravityEvidence"]>[number];
  status: FloorPostReview["status"];
  detail: string;
  baseId?: string;
  signature?: string;
  demand?: number;
  allowance?: number;
  reference?: ConcretePostBase;
};

function gravitySignature(project: Project, post: FloorPostReview, base: Piece, reference: ConcretePostBase) {
  const { projectCode: site } = project;
  const footing = project.floorFootingEvidence?.find(({ postId }) => postId === post.postId);
  return bindingHash([post.signature, post.caseKey, post.baseLoad, base.id, base.position, base.rotation,
    site && [site.region, site.siteReference, site.buildingAuthority, site.codePath, site.projectDate],
    footing && [footing.widthIn, footing.lengthIn, footing.thicknessIn, footing.contactWidthIn, footing.contactLengthIn,
      footing.bearingOffset, footing.siteSource],
    ...(reference.model === "CPT44Z" ? [base.material, footing && [footing.depth, footing.concretePcf]] : [])]);
}

const compressionRevision = (reference: ConcretePostBase) => reference.model === "CPT44Z" ? reference.compressionRevision : reference.revision;

export function reviewFloorConcreteBaseGravity(project: Project, post: FloorPostReview): ConcreteBaseGravityReview | undefined {
  const evidence = project.floorConcreteBaseGravityEvidence?.find(({ postId, caseKey }) => postId === post.postId && caseKey === post.caseKey);
  const base = project.pieces.find(({ id }) => id === post.baseId);
  const reference = concretePostBaseForMaterial(base?.material);
  if (!reference && !evidence) return;
  const row = { evidence, reference, baseId: reference && base?.id, demand: post.baseLoad?.force };
  if (!base || !reference) return { ...row, status: "stale", detail: "Restore the modeled concrete post base or record its replacement." };
  if (!post.signature || !post.baseLoad)
    return { ...row, status: "unavailable", detail: `Resolve the incoming floor reactions before comparing ${reference.model} compression.` };
  const installation = reviewFloorPostBases(project, { jointKey: "base", postId: post.postId, otherId: base.id, signature: post.signature });
  if ("problem" in installation) return { ...row, status: evidence ? "stale" : "unavailable", detail: installation.problem };
  if (post.load.livePsf === 0)
    return { ...row, status: "unavailable", detail: `${reference.compressionReport} has no permanent-load download value at CD = 0.9. Use a documented base design for this dead-only case.` };
  if (post.baseLoad.eccentric)
    return { ...row, status: "unavailable", detail: "The modeled post reaction is eccentric. Use a documented base and concrete transfer design for compression with moment." };
  const { force, complete } = post.baseLoad;
  const signature = gravitySignature(project, post, base, reference);
  const current = { ...row, signature, demand: force };
  if (evidence?.signature !== signature || evidence.baseId !== base.id || evidence.reportRevision !== compressionRevision(reference) ||
    (evidence.model ?? "ABA44") !== reference.model) {
    if (force > reference.download + epsilon)
      return { ...current, allowance: reference.download, status: "exceeded",
        detail: `The modeled compression exceeds the ${reference.model} connector limit in ${reference.compressionReport}.` };
    return evidence ? { ...current, status: "stale", detail: "The gravity load, base installation, site or listing changed. Reconfirm the concrete transfer comparison." }
      : { ...current, status: "missing", detail: `Confirm the ${reference.model} installation and document the ${reference.model === "CPT44Z" ? "post and " : ""}concrete transfer allowances for this gravity case.` };
  }
  const limits = [{ allowance: reference.download, label: `${reference.model} connector limit in ${reference.compressionReport}` },
    { allowance: evidence.concreteAllowableLbf, label: "documented concrete transfer allowance" },
    ...(evidence.model === "CPT44Z" ? [{ allowance: evidence.postAllowableLbf, label: "documented post compression allowance at the connection" }] : [])];
  const { allowance, label } = limits.reduce((governing, limit) => limit.allowance < governing.allowance ? limit : governing);
  if (force > allowance + epsilon) return { ...current, allowance, status: "exceeded", detail: `The modeled compression exceeds the ${label}.` };
  if (!complete)
    return { ...current, allowance, status: "partial", detail: "The recorded compression is within the entered limits. Resolve the remaining upstream loads and self-weight before relying on the comparison." };
  return { ...current, allowance, status: "within", detail: "The centered compression is within the listed connector and documented transfer limits for this case." };
}

export function saveFloorConcreteBaseGravity(project: Project, post: FloorPostReview, input: FloorConcreteBaseGravityInput | null) {
  const rows = (project.floorConcreteBaseGravityEvidence ?? []).filter(({ postId, caseKey }) => postId !== post.postId || caseKey !== post.caseKey);
  if (input) {
    const review = reviewFloorConcreteBaseGravity(project, post);
    if (!review?.signature || !review.baseId || (input.model ?? "ABA44") !== review.reference?.model)
      throw Error("Resolve the modeled base and centered gravity reaction before saving a transfer detail for that connector.");
    rows.push({ ...input, postId: post.postId, baseId: review.baseId, caseKey: post.caseKey, signature: review.signature,
      reportRevision: compressionRevision(review.reference) });
  }
  return { ...project, floorConcreteBaseGravityEvidence: floorConcreteBaseGravityEvidenceListSchema.parse(rows), guideFingerprint: null };
}

export function floorConcreteBaseGravityLines({ detail, evidence, demand, allowance, signature, reference }: ConcreteBaseGravityReview) {
  const amount = (value: number) => Number(value.toPrecision(5));
  return [detail,
    ...(demand === undefined ? [] : [`${amount(demand)} lbf modeled post-base compression.`]),
    ...(signature && reference ? [`${reference.download.toLocaleString("en-US")} lbf ${reference.model} connector limit ${reference.model === "CPT44Z" ? "at CD = 1.0" : "at the listed load durations"}.`] : []),
    ...(allowance === undefined ? [] : [`${amount(allowance)} lbf governing compression limit in this comparison.`]),
    ...(evidence ? [`Recorded concrete transfer · ${evidence.concreteAllowableLbf} lbf allowable at CD = ${evidence.durationFactor} · ${evidence.source}.`] : []),
    ...(evidence?.model === "CPT44Z" ? [`Recorded wood compression at the connection · ${evidence.postAllowableLbf} lbf allowable.`] : []),
  ];
}
