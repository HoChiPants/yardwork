import { connectorPhysicalIntent } from "./connectorIntent";
import { dcaStair, stairDimension, stairFlightRiseMaxIn, stairHeadroomIn, stairLandingDepthIn, stairLayoutOptions,
  stairMinimumWidthIn, stairNosingExceptionIn, stairRiserMaxIn, stairSection, stairTreadMinIn } from "./deckStairLayout";
import { deckStairEvidenceSchema, deckStairInputSchema, type DeckStairInput } from "./deckStairSchema";
import { stairLandingMembers, surveyDeckStair, surveyStairHeadroom, surveyStairReceiver, type StairSurvey } from "./deckStairSurvey";
import { fastenerPhysicalIntent } from "./fastenerIntent";
import { floorBearingTolerance as epsilon } from "./floorBearingSeats";
import { bindingHash } from "./ideaBindingState";
import type { Project } from "./model";
import { partLabel } from "./partLabels";
import { pieceThroughOpenings } from "./throughOpenings";

export const stairScope = "Straight residential deck flight between two modeled finished landing edges. Compare 2021 IRC R311.5 and R311.7 layout and the separate AWC DCA 6 guide based on the 2015 IRC. Verify the locally adopted code, field dimensions and all load paths.";
export const stairKey = (upperId: string, lowerId: string) => `${upperId}/${lowerId}`;
export const stairMemberIds = (input: DeckStairInput) => [input.upperId, input.lowerId, ...(input.framing ? [input.framing.upperSupportId] : [])];

type StairSection = ReturnType<typeof stairSection>;

function stairStringerOptions(section: StairSection, runIn: number) {
  const bestThroat = dcaStair.blankDepthIn - section.notchDepthIn;
  const edgeSpan = (limit: number) => runIn > limit + epsilon ? "The modeled run exceeds this limit with end supports at the finish edges."
    : "The modeled run is within this limit with end supports at the finish edges.";
  return [
    `${dcaStair.cut.title} · DCA 6 compares up to ${dcaStair.cut.spanIn} in horizontal support span, 18 in on center and at least three stringers. ${edgeSpan(dcaStair.cut.spanIn)} Ideal 2×12 layout leaves ${stairDimension(bestThroat)} in of throat before saw overcuts and end cuts. Field minimum 5 in.`,
    `${dcaStair.solid.title} · DCA 6 compares up to ${dcaStair.solid.spanIn} in horizontal support span and 36 in on center in the solid-stringer detail. ${edgeSpan(dcaStair.solid.spanIn)} Figure 29 uses a full-depth 2×4 ledger at each side of every tread.`,
  ];
}

function framingComparison(project: Project, frame: StairSurvey, input: DeckStairInput, section: StairSection) {
  const { framing } = input;
  const comparisons = stairStringerOptions(section, frame.runIn);
  const missing: string[] = [];
  const framingIssues: string[] = [];
  if (!framing) missing.push("Record a stringer detail, structural receiver, sloped hanger allowable, bottom bearing and positive anchorage.");
  else {
    const limits = dcaStair[framing.method];
    const receiver = surveyStairReceiver(project, frame, framing.upperSupportId, input.clearWidthIn);
    comparisons.push(`${limits.title} recorded · ${stairDimension(framing.spanIn)} in horizontal support span · ${framing.count} stringers · up to ${stairDimension(framing.spacingIn)} in on center.`,
      `Upper connection at ${partLabel(project, framing.upperSupportId)} · ${framing.hangerLbf} lbf documented vertical allowable per hanger · ${framing.upperDetail}.`,
      `Bottom bearing and anchorage · ${framing.bottomDetail}. Source · ${framing.source}.`);
    if (receiver.error) framingIssues.push(receiver.error);
    else if (receiver.setbackIn !== undefined) {
      const minimumSpan = frame.runIn + receiver.setbackIn;
      comparisons.push(`Modeled receiver face offset ${stairDimension(receiver.setbackIn)} in from the finished upper edge · at least ${stairDimension(minimumSpan)} in between the lower landing and this receiver. Confirm the attachment and end cut at that offset.`);
      if (framing.spanIn < minimumSpan - epsilon)
        framingIssues.push("The recorded support span is shorter than the modeled landing-to-receiver distance. A shorter span needs a separate review of the intermediate bearing and its load path.");
    }
    if (frame.riseIn > dcaStair.riseMaxIn + epsilon) framingIssues.push("The AWC DCA 6 guide calls for an intermediate landing when total rise exceeds 144 in.");
    if (framing.blankDepthIn < dcaStair.blankDepthIn || framing.blankThicknessIn < dcaStair.blankThicknessIn)
      framingIssues.push("The recorded blank dimensions are smaller than the nominal 2×12 basis of the AWC detail.");
    if (framing.spanIn > limits.spanIn + epsilon) framingIssues.push(`The recorded horizontal support span exceeds the ${limits.spanIn} in AWC detail limit. Verify a supported intermediate bearing or use a documented alternative design.`);
    if (framing.spacingIn > limits.spacingIn + epsilon || framing.count < limits.count)
      framingIssues.push(`The AWC ${framing.method} detail calls for at least ${limits.count} stringers at no more than ${limits.spacingIn} in on center.`);
    if (framing.method === "cut") {
      const ideal = framing.blankDepthIn - section.notchDepthIn;
      comparisons.push(`Recorded minimum throat ${stairDimension(framing.throatIn)} in · ${stairDimension(ideal)} in ideal before end cuts and overcuts for this blank.`);
      if (framing.throatIn < dcaStair.cut.throatIn || ideal < dcaStair.cut.throatIn - epsilon)
        framingIssues.push("The cut stringer falls below the AWC 5 in minimum throat comparison.");
      if (framing.throatIn > ideal + epsilon) framingIssues.push("The recorded throat exceeds the ideal remainder for this size and pitch. Recheck blank depth and the perpendicular measurement.");
    }
    if (framing.hangerLbf < dcaStair.hangerLbf)
      framingIssues.push(`The hanger allowable is below the ${dcaStair.hangerLbf} lbf vertical minimum in AWC DCA 6 Figure 31.`);
  }
  return { comparisons, missing, framingIssues };
}

export function evaluateDeckStair(project: Project, input: DeckStairInput, rateFraming = true) {
  const survey = surveyDeckStair(project, input.upperId, input.lowerId);
  if (!survey.frame) return { detail: survey.error ?? "The modeled landing geometry is unavailable.", unavailable: true,
    plan: undefined, options: undefined, comparisons: [], issues: [], missing: [], obstructions: [] };
  const frame = survey.frame;
  const { riseIn, runIn } = frame;
  const width = frame.right - frame.left;
  const section = stairSection(riseIn, runIn, input.risers);
  const options = stairLayoutOptions(riseIn, runIn);
  const { comparisons: framingLines, missing, framingIssues } = framingComparison(project, frame, rateFraming ? input : { ...input, framing: undefined }, section);
  const obstructions = input.clearWidthIn <= width + epsilon ? surveyStairHeadroom(project, frame, section.riserIn, input.clearWidthIn) : [];
  const issues: string[] = [];
  if (riseIn > stairFlightRiseMaxIn + epsilon) issues.push(`Total rise exceeds ${stairFlightRiseMaxIn} in between landings under 2021 IRC R311.7.3.`);
  if (section.riserIn > stairRiserMaxIn + epsilon) issues.push(`Each riser exceeds ${stairRiserMaxIn} in. Use at least ${options.minimumRisers} equal risers.`);
  if (section.treadIn < stairTreadMinIn - epsilon) issues.push(`Each tread is shallower than ${stairTreadMinIn} in. The selected ${section.risers}-riser layout needs at least ${section.treads * stairTreadMinIn} in of run.`);
  if (input.clearWidthIn < stairMinimumWidthIn - epsilon) issues.push(`The planned clear width is below ${stairMinimumWidthIn} in above the handrail height.`);
  if (input.clearWidthIn > width + epsilon) issues.push("The two modeled landings do not share enough width for this flight.");
  if (frame.lowerDepthIn < stairLandingDepthIn - epsilon) issues.push(`The modeled lower landing provides less than ${stairLandingDepthIn} in in the direction of travel.`);
  if (frame.upperDepthIn < stairLandingDepthIn - epsilon) issues.push(`The modeled upper landing provides less than ${stairLandingDepthIn} in in the direction of travel.`);
  if ((input.nosingIn ?? 0) > 0 || section.treadIn < stairNosingExceptionIn - epsilon) {
    if (input.nosingIn === undefined) missing.push("Record the nosing projection for treads shallower than 11 in.");
    else if (input.nosingIn < 0.75 - epsilon || input.nosingIn > 1.25 + epsilon)
      issues.push("The nosing projection is outside the ¾ to 1¼ in comparison for this layout.");
  }
  if (input.risers >= 4 && !input.handrail) missing.push("Four or more risers require a handrail on at least one side. Record the handrail detail.");
  for (const hit of obstructions) issues.push(`${partLabel(project, hit.pieceId)} ${hit.approximate ? "may intrude" : "intrudes"} into the ${stairHeadroomIn} in ${hit.location} clearance volume. Review the modeled obstruction and any applicable projection allowance.`);
  if (input.treadThicknessIn !== undefined && input.treadThicknessIn >= section.riserIn - epsilon)
    issues.push("The first calculated tread seat is at or below the lower landing. Recheck tread thickness and bottom bearing.");
  const positions = Array.from({ length: input.risers }, (_, index) => {
    const riseIn = (index + 1) * section.riserIn;
    return { stationIn: index * section.treadIn, riseIn, ...(input.treadThicknessIn !== undefined && index < section.treads &&
      { seatIn: riseIn - input.treadThicknessIn }) };
  });
  const comparisons = [
    `Finished rise ${stairDimension(riseIn)} in · run ${stairDimension(runIn)} in between landing edges · ${stairDimension(width)} in shared landing width.`,
    `Lower landing depth ${stairDimension(frame.lowerDepthIn)} in · upper ${stairDimension(frame.upperDepthIn)} in · planned flight width ${stairDimension(input.clearWidthIn)} in.`,
    `${section.risers} equal risers at ${stairDimension(section.riserIn)} in · ${section.treads} treads at ${stairDimension(section.treadIn)} in between leading edges.`,
    `Nosing-line pitch ${stairDimension(section.pitchDegrees)}° · ${stairDimension(section.nosingLineIn)} in along the line from first nosing to upper edge. Allow separately for actual cut ends and attachment offsets.`,
    ...(input.treadThicknessIn === undefined ? [] : [`Tread stock ${stairDimension(input.treadThicknessIn)} in thick. Tread seats are measured below each finished leading edge by this thickness.`]),
    ...(input.handrail ? [`Recorded handrail · ${input.handrail}.`] : []),
    ...(!obstructions.length && input.clearWidthIn <= width + epsilon ? ["No modeled obstruction in the checked 80 in flight and landing envelopes. Verify field clearance."] : []),
    ...framingLines,
  ];
  return { detail: "Compare the modeled finished surfaces and recorded framing detail.", unavailable: false,
    plan: { ...section, positions }, options, comparisons, issues: [...issues, ...framingIssues], missing, obstructions };
}

function stairSignature(project: Project, input: DeckStairInput) {
  const ids = new Set(stairMemberIds(input));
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

type Review = {
  status: "missing" | "measure" | "exceeded" | "evidence" | "within" | "stale";
  detail: string;
  evidence?: NonNullable<Project["deckStairFlights"]>[number];
  result?: ReturnType<typeof evaluateDeckStair>;
};

export function reviewDeckStair(project: Project, upperId: string, lowerId: string): Review {
  const evidence = project.deckStairFlights?.find((row) => row.upperId === upperId && row.lowerId === lowerId);
  if (!evidence) return { status: "missing", detail: "Select the two finished landing surfaces to lay out a straight flight." };
  const { signature, ...input } = evidence;
  const current = signature === stairSignature(project, input);
  const result = evaluateDeckStair(project, input, current);
  if (!current) return { evidence, result, status: "stale", detail: "The modeled landings, receiver or project code changed. Recheck the layout and reconfirm the detail." };
  if (result.unavailable) return { evidence, result, status: "measure", detail: result.detail };
  if (result.issues.length) return { evidence, result, status: "exceeded", detail: "The planned flight has unresolved layout or framing checks." };
  if (result.missing.length) return { evidence, result, status: "evidence", detail: "The layout comparisons are within the reference. Installation details are still needed." };
  return { evidence, result, status: "within", detail: "The recorded layout and framing values are within the selected reference comparisons." };
}

export function saveDeckStair(project: Project, upperId: string, lowerId: string, input: DeckStairInput | null): Project {
  const rows = (project.deckStairFlights ?? []).filter((row) => row.upperId !== upperId || row.lowerId !== lowerId);
  if (input) {
    const parsed = deckStairInputSchema.parse(input);
    const candidates = new Set(stairLandingMembers(project).map(({ id }) => id));
    if (upperId !== parsed.upperId || lowerId !== parsed.lowerId || !candidates.has(upperId) || !candidates.has(lowerId))
      throw Error("Choose the current finished landing surfaces.");
    rows.push({ ...parsed, signature: stairSignature(project, parsed) });
  }
  return { ...project, deckStairFlights: deckStairEvidenceSchema.parse(rows), guideFingerprint: null };
}

export function stairReviewLines({ detail, result }: Review) {
  return [detail, ...result?.comparisons ?? [], ...result?.issues ?? [], ...result?.missing ?? []];
}

export function stairGuideLines(project: Project) {
  if (!project.deckStairFlights?.length) return [];
  return [stairScope, ...project.deckStairFlights.flatMap(({ upperId, lowerId }) => {
    const review = reviewDeckStair(project, upperId, lowerId);
    const plan = review.result?.plan;
    return [`Deck stair from ${partLabel(project, lowerId)} to ${partLabel(project, upperId)}.`, ...stairReviewLines(review),
      ...(review.status !== "stale" && plan && plan.positions.length <= 30 ? [
        "Leading-edge marks measured along the run and above the lower landing.",
        ...plan.positions.map(({ stationIn, riseIn, seatIn }, index) =>
          `${index === plan.treads ? "Upper edge" : `Tread ${index + 1}`} · station ${stairDimension(stationIn)} in · elevation ${stairDimension(riseIn)} in${seatIn === undefined ? "" : ` · seat ${stairDimension(seatIn)} in`}.`),
      ] : [])];
  })];
}
