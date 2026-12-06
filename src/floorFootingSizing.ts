import { equalSquarePadBarLayouts, squarePadSteelThicknessLimit } from "./deckLandingConcreteChecks";
import { footingBarLayoutSchema, type FootingBarLayout } from "./deckLandingConcreteSchema";
import { floorFootingConcreteLines, reviewFloorFootingConcrete, trialFloorFootingConcreteDimensions } from "./floorFootingConcrete";
import { floorFoundationSoilCases, floorFoundationSoilLines, trialFoundationSoilCases, type SoilCaseReview } from "./floorFoundationSoil";
import { floorFoundationUpliftLines, reviewFloorFoundationUplift, trialFloorFoundationUplift } from "./floorFoundationUplift";
import { lateralFootingStrengthLines, lateralFootingStrengthReviews, trialLateralFootingStrength } from "./lateralFootingStrength";
import { floorFootingBearing, reviewFloorFooting } from "./floorFootingChecks";
import { reviewFloorFootingAnchorage } from "./floorFootingAnchorage";
import { floorFootingDimensionLimitIn as dimensionLimit, footingDepthSchema, type FloorFootingEvidence } from "./floorFootingSchema";
import { createFloorFootingTrial } from "./floorFootingTrial";
import { floorLoadPathAnalyses } from "./floorLoadPaths";
import { floorPostReviewTitle } from "./floorPostChecks";
import { currentConcreteBaseFooting } from "./floorPostBases";
import { formatPreciseInches } from "./measurement";
import type { Project } from "./model";
import { partLabel } from "./partLabels";

export const floorFootingThicknessScope = "The trial keeps the footing top elevation, footprint, pedestal, loads and reinforcement fixed. Soil pressure includes the change in pad weight. Confirm excavation, bearing soil at the trial depth and the developed reinforcement detail before adopting a trial.";
export const floorFootingSizingScope = "The trial keeps the footing top elevation, pedestal, loads, bar counts, sizes and layer order fixed. It varies the square pad side and thickness and recalculates concrete weight, soil pressure and the reinforcement layout checks. Confirm the new excavation, bearing soil and bar development detail before adopting a trial.";
export const floorFootingRebarScope = "The trial uses one bottom mat with the same uncoated Grade 60 bar size and count in both directions, the recorded layer order and 3 in earth cover. It checks straight development for the trial layout. Hooks or other anchorage need a documented detail for the trial bars and pad dimensions.";

export type FloorFootingSizingRequest = { partLabel: string; thicknessIn?: number } &
  ({ mode: "thickness" } | { mode: "size"; sideIn?: number } |
    { mode: "reinforcement"; sideIn?: number; bars?: { count: number; size: string } });

const postLabel = (label: string) => `P${String(Number(label.slice(1))).padStart(3, "0")}`;
const squareDimensions = String.raw`(?<side>\d+(?:\.\d+)?)\s*(?:[ -]?in(?:ch(?:es)?)?|["″]) square(?: (?:by|x|×) (?<thickness>\d+(?:\.\d+)?)\s*(?:[ -]?in(?:ch(?:es)?)?|["″])(?:[ -]thick)?)?`;
const barsEachWay = String.raw`(?<count>\d+)\s*#(?<bar>\d+) bars? each way`;
const squareFootingTrial = new RegExp(String.raw`^(?:preview|try|compare) (?:an? )?${squareDimensions} (?:concrete )?footing(?: with ${barsEachWay})? (?:under|for|at) (?<post>p\d{1,6})$`, "i");
const compareTrialRebar = new RegExp(String.raw`^compare (?:the )?footing (?:rebar|reinforcement) for (?:an? )?${squareDimensions} (?:concrete )?footing (?:under|at) (?<post>p\d{1,6})$`, "i");
const directBarTrial = new RegExp(String.raw`^(?:preview|try|compare) ${barsEachWay} (?:under|for|at) (?<post>p\d{1,6})$`, "i");

export function floorFootingSizingRequest(text: string): FloorFootingSizingRequest | undefined {
  const sizes = /^(?:compare|size|find) (?:the )?(?:concrete )?footing (?:sizes?|dimensions) (?:under|for|at) (p\d{1,6})$/i.exec(text);
  if (sizes) return { mode: "size", partLabel: postLabel(sizes[1]) };
  const trialRebar = compareTrialRebar.exec(text)?.groups;
  const square = trialRebar ?? squareFootingTrial.exec(text)?.groups;
  if (square) {
    const dimensions = { partLabel: postLabel(square.post), sideIn: Number(square.side),
      ...(square.thickness && { thicknessIn: Number(square.thickness) }) };
    if (square.bar) return { mode: "reinforcement", ...dimensions, bars: { count: Number(square.count), size: square.bar } };
    return { mode: trialRebar ? "reinforcement" : "size", ...dimensions };
  }
  const bars = directBarTrial.exec(text)?.groups;
  if (bars) return { mode: "reinforcement", partLabel: postLabel(bars.post), bars: { count: Number(bars.count), size: bars.bar } };
  const rebar = /^compare (?:the )?footing (?:rebar|reinforcement) (?:under|for|at) (p\d{1,6})$/i.exec(text);
  if (rebar) return { mode: "reinforcement", partLabel: postLabel(rebar[1]) };
  const compare = /^(?:compare (?:the )?(?:concrete )?footing thickness(?:es)?|how thick should (?:the )?(?:concrete )?footing be) (?:under|for|at) (p\d{1,6})$/i.exec(text);
  const trial = /^(?:preview|try|compare) (?:an? )?(\d+(?:\.\d+)?)\s*(?:[ -]?in(?:ch(?:es)?)?|["″])(?:[ -]thick)? (?:concrete )?footing (?:under|for|at) (p\d{1,6})$/i.exec(text);
  const label = compare?.[1] ?? trial?.[2];
  if (label) return { mode: "thickness", partLabel: postLabel(label), ...(trial && { thicknessIn: Number(trial[1]) }) };
}

const amount = (n: number) => Number(n.toPrecision(5));
const padVolume = ({ widthIn, lengthIn, thicknessIn }: FloorFootingEvidence) => widthIn * lengthIn * thicknessIn;
const padDimensions = ({ widthIn, thicknessIn }: FloorFootingEvidence) => `${formatPreciseInches(widthIn)} square × ${formatPreciseInches(thicknessIn)} thick`;
const barDescription = ({ count, size }: FootingBarLayout) => `${count} #${size} bars each way`;

function trialPad(pad: FloorFootingEvidence, thicknessIn: number, sideIn?: number) {
  const delta = thicknessIn - pad.thicknessIn;
  const { depth } = pad;
  const adjustedDepth = footingDepthSchema.safeParse(depth.type === "interior" ? depth : {
    ...depth, belowUndisturbedIn: depth.belowUndisturbedIn + delta,
    ...(depth.type === "exterior-below-frost" && { belowFinishedIn: depth.belowFinishedIn + delta }),
  });
  return adjustedDepth.success ? { ...pad, ...(sideIn === undefined ? {} : { widthIn: sideIn, lengthIn: sideIn }),
    thicknessIn, depth: adjustedDepth.data } : undefined;
}

export function compareFloorFootingSizing(project: Project, request: FloorFootingSizingRequest) {
  const rebarSizing = request.mode === "reinforcement";
  const title = `Compare footing ${rebarSizing ? "rebar" : request.mode === "size" ? "sizes" : "thickness"} under ${request.partLabel}`;
  const sideIn = request.mode === "thickness" ? undefined : request.sideIn;
  if ([request.thicknessIn, sideIn].some((value) => value !== undefined && (!(value > 0) || value > dimensionLimit)))
    return { title, detail: `Enter footing dimensions greater than 0 and at most ${dimensionLimit} inches.`, rows: [] };
  const bars = rebarSizing && request.bars ? footingBarLayoutSchema.safeParse(request.bars) : undefined;
  if (bars && !bars.success) return { title, detail: "Choose #3 through #8 bars and an integer count from 2 to 80 in each direction.", rows: [] };
  const { posts: analyzedPosts, postConnections } = floorLoadPathAnalyses(project);
  const posts = analyzedPosts.filter(({ postId }) => partLabel(project, postId) === request.partLabel);
  if (!posts.length) return { title, detail: "Model a post with a saved gravity load case before comparing footing dimensions.", rows: [] };
  const cases = posts.map((post) => {
    const footing = reviewFloorFooting(project, post);
    return { post, footing, concrete: reviewFloorFootingConcrete(project, post, footing) };
  });
  const representative = posts[0];
  const base = postConnections.get(representative.postId)?.find(({ jointKey }) => jointKey === "base");
  const recordedPad = base ? currentConcreteBaseFooting(project, base) : undefined;
  const anchorLink = { label: "Open post base comparison", action: { kind: "floor-post-loads" as const, reviewId: representative.id, connection: "base" } };
  const savedAnchor = reviewFloorFootingAnchorage(base, recordedPad);
  const foundationReview = base && reviewFloorFoundationUplift(project, base);
  const savedUplift = foundationReview && (foundationReview.demand > 0 || foundationReview.evidence) ? foundationReview : undefined;
  const upliftLink = { label: "Open foundation uplift check", action: { kind: "floor-post-loads" as const, reviewId: representative.id, connection: "foundation" } };
  const pad = cases[0].footing.evidence;
  const pending = cases.filter(({ concrete }) => !concrete.evidence || !concrete.signature || concrete.evidence.signature !== concrete.signature);
  if (!pad || pending.length) return { title, detail: "A current centered footing and reinforcement comparison is needed for each gravity case before testing different dimensions.",
    rows: [...pending.map(({ post, footing, concrete }) => ({ id: post.id, title: floorPostReviewTitle(project, post), detail: concrete.detail,
      link: { label: footing.evidence ? "Open concrete footing check" : "Open footing and soil inputs", action: { kind: "floor-post-loads" as const,
        reviewId: post.id, ...(footing.evidence ? { connection: "footing-concrete" } : { footing: true as const }) } } })),
    ...(savedAnchor ? [{ id: "saved-anchor-geometry", title: "Saved footing · CPT44Z anchor geometry", detail: savedAnchor.lines.join(" "), link: anchorLink }] : []),
    ...(savedUplift ? [{ id: "saved-foundation-uplift", title: "Saved footing · Foundation uplift", detail: floorFoundationUpliftLines(savedUplift).join(" "), link: upliftLink }] : [])],
    hasPadAnchorage: !!savedAnchor, hasFoundationUplift: !!savedUplift };

  const savedPad = pad;
  const savedLateral = base ? floorFoundationSoilCases(project, representative, base) : [];
  const savedStrength = base ? lateralFootingStrengthReviews(project, representative, base, savedLateral) : [];
  const lateralByGeometry = new WeakMap<FloorFootingEvidence, SoilCaseReview[]>();

  function evaluate(geometry: FloorFootingEvidence, trialBars?: FootingBarLayout) {
    const hypothetical = { ...project, floorFootingEvidence: project.floorFootingEvidence?.map((row) => row.postId === geometry.postId ? geometry : row) };
    let lateral = lateralByGeometry.get(geometry);
    if (!lateral) {
      lateral = trialFoundationSoilCases(savedPad, geometry, savedLateral);
      lateralByGeometry.set(geometry, lateral);
    }
    const anchorage = geometry === savedPad && !trialBars ? savedAnchor
      : reviewFloorFootingAnchorage(base, recordedPad ? geometry : undefined, true);
    const uplift = savedUplift && trialFloorFoundationUplift(savedUplift, savedPad, geometry);
    return { geometry, trialBars, lateral, anchorage, uplift, results: cases.map(({ post, footing }) => ({ post, soil: reviewFloorFooting(hypothetical, post),
      concrete: trialFloorFootingConcreteDimensions(project, post, footing, geometry, trialBars) })) };
  }
  const baseline = evaluate(pad);
  const withinRecordedLimits = ({ status }: { status: string }) => status === "within" || status === "partial";
  const lateralLimit = ({ status, response }: SoilCaseReview) => status === "exceeded" || response?.status === "partial-contact";
  const foundationUpliftFits = (uplift: typeof savedUplift) => uplift?.status !== "exceeded" &&
    (savedUplift?.status !== "exceeded" || uplift?.allowance !== undefined);
  const hasNoExceededLimit = ({ results, lateral, anchorage, uplift }: ReturnType<typeof evaluate>) => anchorage?.status !== "exceeded" &&
    !lateral.some(lateralLimit) && foundationUpliftFits(uplift) &&
    results.every(({ soil, concrete }) => withinRecordedLimits(soil) && withinRecordedLimits(concrete));
  const checked = [baseline];
  const dimensions = request.mode === "thickness" ? (geometry: FloorFootingEvidence) => formatPreciseInches(geometry.thicknessIn) : padDimensions;
  let detail: string;
  if (savedStrength.some(({ status }) => status === "exceeded") && request.thicknessIn === undefined && sideIn === undefined && !bars?.success) {
    detail = "A documented lateral footing strength ratio exceeds its limit. A revised factored design is needed before selecting a footing or reinforcement for this case.";
  } else if (rebarSizing) {
    const geometry = trialPad(pad, request.thicknessIn ?? pad.thicknessIn, sideIn);
    if (!geometry) return { title, detail: "That thickness puts the trial footing bottom outside the supported site depth.", rows: [] };
    if (bars?.success) {
      checked.push(evaluate(geometry, bars.data));
      detail = `Compared ${barDescription(bars.data)} in a ${padDimensions(geometry)} pad against the saved design.`;
    } else {
      const foundation = evaluate(geometry);
      if (foundation.anchorage?.status !== "exceeded" && !foundation.lateral.some(lateralLimit) && foundationUpliftFits(foundation.uplift) &&
        foundation.results.every(({ soil }) => withinRecordedLimits(soil))) {
        let straight: ReturnType<typeof evaluate> | undefined;
        let needsDevelopment: ReturnType<typeof evaluate> | undefined;
        for (const layout of equalSquarePadBarLayouts()) {
          const trial = evaluate(geometry, layout);
          if (hasNoExceededLimit(trial)) { straight = trial; break; }
          if (!needsDevelopment && trial.results.every(({ concrete }) => withinRecordedLimits(concrete) ||
            (concrete.issues?.length && concrete.issues.length === concrete.developmentIssues?.length))) needsDevelopment = trial;
        }
        if (needsDevelopment) checked.push(needsDevelopment);
        if (straight) checked.push(straight);
        detail = straight?.trialBars ? `${barDescription(straight.trialBars)} uses the least steel area among the equal layouts that met the checked limits with straight development.`
          : needsDevelopment?.trialBars ? `${barDescription(needsDevelopment.trialBars)} uses the least steel area among the equal layouts that met the section and spacing limits. Bar development needs a documented detail.`
            : "No equal bar layout met the concrete section and spacing limits at the requested dimensions.";
        if (!straight && !needsDevelopment && (sideIn !== undefined || request.thicknessIn !== undefined)) checked.push(foundation);
      } else {
        detail = foundation.anchorage?.status === "exceeded" ? "The CPT44Z anchor geometry governs these pad dimensions. Resolve it before selecting reinforcement."
          : !foundationUpliftFits(foundation.uplift) ? "Foundation uplift governs these pad dimensions. Resolve it before selecting reinforcement."
          : "A soil bearing, footing geometry or lateral soil limit governs these pad dimensions. Resolve it before selecting reinforcement.";
        if (sideIn !== undefined || request.thicknessIn !== undefined) checked.push(foundation);
      }
    }
  } else if (request.thicknessIn !== undefined || sideIn !== undefined) {
    const trial = trialPad(pad, request.thicknessIn ?? pad.thicknessIn, sideIn);
    if (!trial) return { title, detail: "That thickness puts the trial footing bottom outside the supported site depth. Check the thickness and grade measurements.", rows: [] };
    if (trial.widthIn !== pad.widthIn || trial.lengthIn !== pad.lengthIn || trial.thicknessIn !== pad.thicknessIn) checked.push(evaluate(trial));
    detail = checked.length > 1 ? `Compared the saved ${dimensions(pad)} pad with ${dimensions(trial)} using the same recorded load cases.`
      : `The requested ${dimensions(trial)} matches the saved footing.`;
  } else if (savedUplift?.status === "exceeded" && savedUplift.evidence?.resistance.method === "documented-resistance") {
    detail = "Uplift exceeds the documented foundation resistance. A revised foundation design is needed before sizing an enlargement for this case.";
  } else if (request.mode === "size") {
    const maxPostLoad = Math.max(...cases.map(({ footing }) => footing.loadLbf ?? 0));
    const reinforcement = cases.flatMap(({ concrete }) => concrete.evidence ?? []);
    let leastConcrete: ReturnType<typeof evaluate> | undefined;
    let leastVolume = Infinity;
    if (!hasNoExceededLimit(baseline)) {
      for (let side = Math.ceil(Math.max(pad.widthIn, pad.lengthIn)); side <= dimensionLimit; side++) {
        // At fixed side, projection sets a lower thickness and minimum distributed steel sets an upper thickness.
        const firstThickness = Math.ceil(Math.max(pad.thicknessIn, (side - Math.min(pad.contactWidthIn, pad.contactLengthIn)) / 2));
        if (side ** 2 * firstThickness >= leastVolume) break;
        const lastThickness = Math.floor(Math.min(dimensionLimit, ...reinforcement.map((mat) => squarePadSteelThicknessLimit(side, mat))));
        if (lastThickness < firstThickness) break;
        for (let thickness = firstThickness; thickness <= lastThickness; thickness++) {
          if (side ** 2 * thickness >= leastVolume) break;
          const geometry = trialPad(pad, thickness, side);
          // With width held fixed, further thickness raises gross soil pressure.
          if (!geometry || floorFootingBearing(geometry, maxPostLoad).pressurePsf > pad.grossAllowablePsf) break;
          const trial = evaluate(geometry);
          if (hasNoExceededLimit(trial)) {
            leastConcrete = trial;
            leastVolume = padVolume(geometry);
            break;
          }
        }
      }
    }
    if (leastConcrete) checked.push(leastConcrete);
    detail = hasNoExceededLimit(baseline) ? `The saved ${padDimensions(pad)} pad is within the checked limits for the recorded loads.`
      : leastConcrete ? `${padDimensions(leastConcrete.geometry)} uses the least concrete of the whole-inch enlargements within the checked limits for the recorded loads.`
        : "No whole-inch enlargement met the checked limits with the saved reinforcement and soil allowance.";
  } else {
    let firstTrial: ReturnType<typeof evaluate> | undefined;
    let firstWithin: ReturnType<typeof evaluate> | undefined;
    let lastTrial: ReturnType<typeof evaluate> | undefined;
    let soilGoverns = false;
    for (let thickness = Math.floor(pad.thicknessIn) + 1; thickness <= dimensionLimit; thickness++) {
      const geometry = trialPad(pad, thickness);
      if (!geometry) break;
      const trial = evaluate(geometry);
      firstTrial ??= trial;
      lastTrial = trial;
      if (hasNoExceededLimit(trial)) { firstWithin = trial; break; }
      soilGoverns = trial.results.some(({ soil }) => soil.bearing && soil.bearing.pressurePsf > geometry.grossAllowablePsf);
      if (soilGoverns) break;
    }
    const shown = firstWithin ?? firstTrial;
    if (shown) checked.push(shown);
    if (soilGoverns && lastTrial && lastTrial !== shown) checked.push(lastTrial);
    detail = hasNoExceededLimit(baseline) ? `The saved ${formatPreciseInches(pad.thicknessIn)} thickness is within the checked limits for the recorded loads.`
      : firstWithin ? `${formatPreciseInches(firstWithin.geometry.thicknessIn)} is the first thicker whole-inch option within the checked limits for the recorded loads.`
        : lastTrial ? `No thicker whole-inch option through ${formatPreciseInches(lastTrial.geometry.thicknessIn)} met all checked limits with the saved footprint and reinforcement.${soilGoverns ? " More thickness would add pad weight and further exceed the soil allowance." : ""}`
          : "The saved site depth leaves no thicker whole-inch option in the supported range.";
  }
  const selected = checked.at(-1)!;
  if (selected.lateral.some((soil) => !lateralLimit(soil) && soil.status !== "within"))
    detail += " Review the open lateral cases before relying on this comparison.";
  if (selected.anchorage?.status === "open")
    detail += " Reconfirm the CPT44Z anchorage for these footing dimensions.";
  if (selected.anchorage?.status === "exceeded")
    detail += " The selected CPT44Z anchor detail fails a geometry check.";
  if (selected.uplift && selected.uplift.status !== "within" && selected.uplift.status !== "exceeded")
    detail += " Verify foundation uplift for the selected footing.";
  if (selected.uplift?.status === "exceeded" && savedUplift?.evidence?.resistance.method !== "documented-resistance")
    detail += " The selected footing fails the uplift check.";
  if (savedStrength.length && (checked.length > 1 || savedStrength.some(({ status }) => status !== "within" && status !== "exceeded")))
    detail += " Confirm factored concrete strength for the lateral cases before relying on the selected footing.";
  const rows = checked.flatMap(({ geometry, results, trialBars, lateral, anchorage, uplift }, index) => [...results.map(({ post, soil, concrete }) => {
    const pressure = soil.bearing && `${amount(soil.bearing.pressurePsf)} psf gross soil pressure vs ${geometry.grossAllowablePsf} psf recorded allowable. Pad weight ${amount(soil.bearing.padWeightLbf)} lbf. Concrete volume ${amount(padVolume(geometry) / 1728)} ft³.`;
    const { depth } = geometry;
    const depthLine = depth.type === "interior" ? undefined : `Bottom ${amount(depth.belowUndisturbedIn)} in below undisturbed ground${depth.type === "exterior-below-frost" ? ` and ${amount(depth.belowFinishedIn)} in below finished grade` : ""}.`;
    return { id: `${index}/${post.id}`, title: `${index === 0 ? "Saved" : "Trial"} ${dimensions(geometry)}${trialBars ? ` · ${barDescription(trialBars)}` : ""} · ${post.load.livePsf} psf live + ${post.load.deadPsf} psf dead · ${post.load.basis}`,
      detail: [pressure, depthLine, soil.detail, ...soil.issues ?? [], ...floorFootingConcreteLines(concrete)].filter(Boolean).join(" "),
      link: index === 0 ? { label: "Open footing and soil inputs", action: { kind: "floor-post-loads" as const, reviewId: post.id, footing: true as const } }
        : { label: "Review trial in inspector", action: { kind: "floor-footing-trial" as const,
          trial: createFloorFootingTrial(project, post, pad, geometry, trialBars) } } };
  }), ...lateral.map((soil, caseIndex) => ({
    id: `${index}/lateral/${caseIndex}`, title: `${index === 0 ? "Saved" : "Trial"} ${dimensions(geometry)} · Lateral soil · ${soil.name}`,
    detail: floorFoundationSoilLines(soil).join(" "),
    link: index === 0 ? { label: "Open foundation lateral check", action: { kind: "floor-post-loads" as const,
      reviewId: representative.id, connection: "foundation-soil" } }
      : { label: "Review trial in inspector", action: { kind: "floor-footing-trial" as const,
        trial: createFloorFootingTrial(project, representative, pad, geometry, trialBars) } },
  })), ...(anchorage ? [{
    id: `${index}/anchor-geometry`, title: `${index === 0 ? "Saved" : "Trial"} ${dimensions(geometry)} · CPT44Z anchor geometry`,
    detail: anchorage.lines.join(" "),
    link: index === 0 ? anchorLink : { label: "Review trial in inspector", action: { kind: "floor-footing-trial" as const,
      trial: createFloorFootingTrial(project, representative, pad, geometry, trialBars) } },
  }] : []), ...(uplift ? [{
    id: `${index}/foundation-uplift`, title: `${index === 0 ? "Saved" : "Trial"} ${dimensions(geometry)} · Foundation uplift`,
    detail: floorFoundationUpliftLines(uplift).join(" "),
    link: index === 0 ? upliftLink : { label: "Review trial in inspector", action: { kind: "floor-footing-trial" as const,
      trial: createFloorFootingTrial(project, representative, pad, geometry, trialBars) } },
  }] : []), ...savedStrength.map((review, caseIndex) => ({
    id: `${index}/lateral-strength/${caseIndex}`, title: `${index === 0 ? "Saved" : "Trial"} ${dimensions(geometry)} · Factored concrete strength · ${review.name}`,
    detail: lateralFootingStrengthLines(index === 0 ? review : trialLateralFootingStrength(review)).join(" "),
    link: index === 0 ? { label: "Open factored footing design", action: { kind: "floor-post-loads" as const,
      reviewId: representative.id, connection: "lateral-footing-strength", caseName: review.name } }
      : { label: "Review trial in inspector", action: { kind: "floor-footing-trial" as const,
        trial: createFloorFootingTrial(project, representative, pad, geometry, trialBars) } },
  }))]);
  return { title, detail, rows, hasLateralCases: savedLateral.length > 0, hasPadAnchorage: !!savedAnchor, hasFoundationUplift: !!savedUplift };
}
