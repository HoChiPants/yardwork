import type { BuildQuestionAnswer } from "./buildQuestions";
import { braceBoltLayoutSource } from "./braceBoltLayout";
import { boltGroupActionSource, usesBoltGroupAction } from "./boltGroupAction";
import { boltYieldSource, usesBoltYield } from "./boltYield";
import { steelTensionPlateSource, usesSteelTensionPlate } from "./steelTensionPlate";
import { floorBeamBracingLines, floorBeamBracingSource, reviewFloorBeamBracing } from "./floorBeamBracing";
import { beamDiagonalCompressionSource, beamDiagonalSource, beamDiagonalTensionSource } from "./floorBeamDiagonals";
import { floorBearingTolerance } from "./floorBearingSeats";
import { floorFootingConcreteSource } from "./floorFootingConcrete";
import { floorFoundationSoilCases, floorFoundationSoilLines, floorFoundationSoilSource } from "./floorFoundationSoil";
import { floorFoundationUpliftLines, reviewFloorFoundationUplift } from "./floorFoundationUplift";
import { floorLoadPathAnalyses } from "./floorLoadPaths";
import { floorPostLateralLines, floorPostLateralReviews, floorPostLateralSource } from "./floorPostLateral";
import { floorPostMomentPatternSource } from "./floorPostMomentPattern";
import { reviewUpperPostRestraint, upperPostRestraintLines } from "./floorUpperPostRestraint";
import { floorPostConnectionCaseLines, postConnectionDirections } from "./floorPostConnections";
import { lateralFootingStrengthLines, lateralFootingStrengthReviews } from "./lateralFootingStrength";
import type { Project } from "./model";
import { partLabel } from "./partLabels";

const scope = "Follows a saved post-base case. The post check uses documented member forces or a pinned-post load model. Soil checks use service reactions. Factored concrete strength comes from the cited project design. The beam bracing check is limited to the documented restraint layout. Verify global building stability separately.";
const statusLabel = { exceeded: "Limit exceeded", pending: "Review needed", within: "Within recorded limits", partial: "Review needed",
  missing: "Inputs needed", stale: "Reconfirm", unavailable: "Review needed" } as const;

export function answerFloorLateralCasePath(project: Project, label: string, caseName?: string): BuildQuestionAnswer {
  const title = `Trace post-base load path at ${label}`;
  const { posts, postConnections } = floorLoadPathAnalyses(project);
  const post = posts.find(({ postId }) => partLabel(project, postId) === label);
  const connections = post ? postConnections.get(post.postId) ?? [] : [];
  const base = connections.find(({ jointKey }) => jointKey === "base");
  if (!post || !base) return { title, scope, detail: "Choose a modeled post with a floor load case and a post-base connection." };
  const action = { kind: "floor-post-loads" as const, reviewId: post.id };
  const soil = floorFoundationSoilCases(project, post, base);
  const strength = lateralFootingStrengthReviews(project, post, base, soil);
  const members = floorPostLateralReviews(project, post, base);
  const saved = base.evidence?.cases.filter(({ demand }) => Math.hypot(demand.width, demand.depth) > floorBearingTolerance) ?? [];
  const cases = saved.filter(({ name }) => !caseName || name.toLowerCase() === caseName.toLowerCase());
  if (!cases.length) return { title, scope, detail: saved.length ? `No saved lateral case is named “${caseName}”. Available cases are ${saved.map(({ name }) => `“${name}”`).join(", ")}.`
    : "Save a signed lateral action at the post base to trace it to the footing.", rows: [{ id: "base", title: "Post base cases", detail: base.detail,
    link: { label: "Open post base check", action: { ...action, connection: "base" } } }] };
  const rows: NonNullable<BuildQuestionAnswer["rows"]> = cases.flatMap(({ name, demand }, index) => {
    const joint = base.cases?.find((row) => row.name === name);
    const member = members.find((row) => row.name === name)!;
    const upper = reviewUpperPostRestraint(project, post, member, connections);
    const bracing = reviewFloorBeamBracing(project, post, member, upper);
    const contact = soil.find((row) => row.name === name)!;
    const concrete = strength.find((row) => row.name === name)!;
    const make = (key: string, stage: string, status: keyof typeof statusLabel, detail: string[], label: string, connection: string) => ({
      id: `${index}/${key}`, title: `${name} · ${stage}`, detail: [`${statusLabel[status]}.`, ...detail].join(" "),
      link: { label, action: { ...action, connection, caseName: name } },
    });
    const actions = postConnectionDirections.filter(([axis]) => demand[axis] !== 0).map(([axis, label]) => `${label} · ${demand[axis]} lbf`).join(" · ");
    return [
      make("post", "Post compression and bending", member.status, floorPostLateralLines(member), "Open lateral post member check", "lateral-post"),
      ...(upper ? [make("upper-restraint", "Upper restraint demand", upper.status, upperPostRestraintLines(project, upper),
        "Open upper restraint check", "upper-post-restraint")] : []),
      ...(bracing ? [make("beam-bracing", "Receiving beam to bracing", bracing.status, floorBeamBracingLines(bracing),
        "Open beam bracing check", "beam-bracing")] : []),
      make("joint", "Connector and anchors", joint?.state ?? base.status,
        [`${actions}.`, ...(joint ? floorPostConnectionCaseLines(joint) : [base.detail])], "Open post base check", "base"),
      make("concrete", "Factored concrete strength", concrete.status, lateralFootingStrengthLines(concrete), "Open factored footing design", "lateral-footing-strength"),
      make("soil", "Soil contact and sliding", contact.status, floorFoundationSoilLines(contact), "Open foundation lateral check", "foundation-soil"),
    ];
  });
  if (cases.some(({ demand }) => demand.uplift > floorBearingTolerance)) {
    const uplift = reviewFloorFoundationUplift(project, base);
    rows.push({ id: "uplift-envelope", title: "Governing foundation uplift", detail: [`${statusLabel[uplift.status]}.`, ...floorFoundationUpliftLines(uplift)].join(" "),
      link: { label: "Open foundation uplift check", action: { ...action, connection: "foundation" } } });
  }
  return { title, scope, detail: cases.length === 1 ? `Follow “${cases[0].name}” through the post base and footing.` : `Follow ${cases.length} saved lateral cases through the post base and footing.`, rows,
    sources: [{ label: "2021 IBC lateral soil resistance reference", url: floorFoundationSoilSource },
      { label: "ACI 318-19 concrete footing reference", url: floorFootingConcreteSource },
      { label: "AWC 2018 NDS beam-column reference", url: floorPostLateralSource },
      ...(members.some(({ patternResult }) => patternResult) ? [{ label: "University of Colorado simply supported beam equations", url: floorPostMomentPatternSource },
        { label: "AWC SDPWS wood lateral system design reference", url: floorBeamBracingSource }] : []),
      ...(members.some(({ evidence }) => evidence?.beamBracing?.nearBrace || evidence?.beamBracing?.farBrace)
        ? [{ label: "Two-force member equilibrium", url: beamDiagonalSource }] : []),
      ...(members.some(({ evidence }) => [evidence?.beamBracing?.nearBrace, evidence?.beamBracing?.farBrace]
        .some((brace) => brace && "compression" in brace))
        ? [{ label: "AWC 2018 NDS solid columns, Appendices G and H", url: beamDiagonalCompressionSource }] : []),
      ...(members.some(({ evidence }) => [evidence?.beamBracing?.nearBrace, evidence?.beamBracing?.farBrace]
        .some((brace) => brace && "tension" in brace))
        ? [{ label: "AWC 2018 NDS net tension and row tear-out, Appendix E", url: beamDiagonalTensionSource }] : []),
      ...(members.some(({ evidence }) => evidence?.beamBracing?.nearBrace?.boltLayouts || evidence?.beamBracing?.farBrace?.boltLayouts)
        ? [{ label: "AWC 2018 NDS dowel installation and geometry", url: braceBoltLayoutSource }] : []),
      ...(members.some(({ evidence }) => [evidence?.beamBracing?.nearBrace?.boltLayouts, evidence?.beamBracing?.farBrace?.boltLayouts].some(usesBoltGroupAction))
        ? [{ label: "AWC 2018 NDS bolt group action", url: boltGroupActionSource }] : []),
      ...(members.some(({ evidence }) => [evidence?.beamBracing?.nearBrace?.boltLayouts, evidence?.beamBracing?.farBrace?.boltLayouts].some(usesBoltYield))
        ? [{ label: "AWC 2018 NDS bolt yield limits", url: boltYieldSource }] : []),
      ...(members.some(({ evidence }) => [evidence?.beamBracing?.nearBrace?.boltLayouts, evidence?.beamBracing?.farBrace?.boltLayouts].some(usesSteelTensionPlate))
        ? [{ label: "AISC 360-16 steel connection plates", url: steelTensionPlateSource }] : [])] };
}
