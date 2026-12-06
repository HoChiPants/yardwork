import { reviewAssemblyOrder, describeAssemblyOrder } from "./assemblyOrder";
import type { BuildQuestionAnswer } from "./buildQuestions";
import type { Finding } from "./engine";
import type { Project } from "./model";
import { structuralFindingMembers } from "./structuralReview";
import { assemblyPlacementReviews } from "./assemblyApproaches";

type ReviewRow = NonNullable<BuildQuestionAnswer["rows"]>[number];

function members(finding: Finding) {
  return structuralFindingMembers(finding).sort();
}

export function changedBuildFindings(previous: readonly Finding[], current: readonly Finding[]) {
  const before = new Map(previous.map((finding) => [finding.id, finding]));
  return current.filter((finding) => {
    if (finding.severity === "info") return false;
    const prior = before.get(finding.id);
    return !prior || finding.severity !== prior.severity || finding.title !== prior.title ||
      finding.detail !== prior.detail || members(finding).join("/") !== members(prior).join("/");
  });
}

function selectParts(memberIds: string[]): ReviewRow["link"] {
  return memberIds.length
    ? { label: "Select affected parts", action: { kind: "proposal-members", memberIds } }
    : undefined;
}

function assemblyFindings(project: Project): Finding[] {
  const order: Finding[] = reviewAssemblyOrder(project).map((finding) => ({
    id: `assembly-order-${finding.current.step.id}`,
    severity: "warning",
    title: `Assembly order · ${finding.current.step.title}`,
    detail: describeAssemblyOrder(finding),
  }));
  const approaches: Finding[] = assemblyPlacementReviews(project).map(({ piece, path, label, detail }) => ({
    id: `placement-approach-${piece.id}`,
    severity: "warning",
    title: `${label} · ${path.obstruction ? "Placement approach obstructed" : "Placement needs a dry-fit"}`,
    detail,
    pieceIds: path.obstruction ? [piece.id, path.obstruction.partId] : [piece.id],
  }));
  return [...order, ...approaches];
}

export function reviewWorkshopBuild(before: Project, after: Project, previous: readonly Finding[], current: readonly Finding[],
  structural: BuildQuestionAnswer & { requiresReview: boolean }, guideError?: string) {
  const previousAssembly = assemblyFindings(before), currentAssembly = assemblyFindings(after);
  const findings = [...current, ...currentAssembly];
  const changed = changedBuildFindings([...previous, ...previousAssembly], findings);
  const structuralFindingIds = new Set(structural.rows?.map(({ id }) => id) ?? []);
  const otherRows = changed.filter(({ id }) => !structuralFindingIds.has(`finding/${id}`)).map((finding): ReviewRow => ({
    id: `build/${finding.id}`,
    title: finding.title,
    detail: finding.detail,
    link: selectParts(members(finding)),
  }));
  const unchangedCount = findings.filter(({ severity }) => severity !== "info").length - changed.length;
  const changes = changed.length
    ? `${changed.length} new or changed ${changed.length === 1 ? "finding needs" : "findings need"} review.`
    : "No new or changed model warnings.";
  const existing = unchangedCount
    ? ` ${unchangedCount} existing ${unchangedCount === 1 ? "finding remains" : "findings remain"} open.`
    : "";
  const answer: BuildQuestionAnswer = {
    title: "Whole-build review",
    detail: `Checked the full proposal for fit, support, connections, stock and assembly. ${changes}${existing}` +
      (structural.rows?.length ? ` ${structural.detail}` : ""),
    rows: [
      ...(guideError ? [{ id: "build/guide", title: "Build guide needs review", detail: guideError }] : []),
      ...otherRows,
      ...structural.rows ?? [],
    ],
    link: { label: "Open proposal checks", action: { kind: "checks" } },
  };
  return { answer, findings, changed, requiresReview: !!guideError || changed.length > 0 || structural.requiresReview };
}
