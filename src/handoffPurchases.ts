import { drywallReferenceIssue, drywallSheetEvidence } from "./drywallProductEvidence";
import { electricalWallProductBatch } from "./electricalProductEvidence";
import { sidingWallProductBatch } from "./sidingProductEvidence";
import { electricalMaterialOrders } from "./electricalRoughIn";
import { sidingMaterialOrders, sidingReviews } from "./wallSiding";
import { drywallCompoundTakeoff, squareFeet } from "./drywallFinishTakeoff";
import { formatGlueArea, modeledGluePlan } from "./woodGlueFaces";
import { woodGlue } from "./woodGlueReference";
import { bottomPlateSealReviews, bottomPlateSealTakeoff } from "./bottomPlateSeal";
import { wallPlateSealTakeoff } from "./topPlateSeal";
import { subfloorAdhesiveTakeoff } from "./subfloorAdhesive";
import { subfloorAdhesive, subfloorNails } from "./subfloorReference";
import { subfloorCommonNailTakeoff } from "./subfloorFastening";
import { drywallCompound, drywallJointTape, drywallScrews } from "./drywallReference";
import { drywallScrewTakeoff } from "./wallDrywallScrews";
import { drywallJointTapeTakeoff } from "./wallDrywallJoints";
import { formatStockLength } from "./measurement";
import { cabinetDoorHingeTakeoff } from "./cabinetDoors";
import { libertyFlushHinge } from "./cabinetDoorsReference";
import { floorStopTakeoff } from "./doorFloorStop";
import { everbiltFloorStop } from "./doorFloorStopReference";
import { georgianPassageTakeoff } from "./doorHardware";
import { georgianPassage } from "./doorHardwareReference";
import { bottomPlateSealant } from "./bottomPlateSealReference";
import { rimEdgeSealant, rimEdgeSealPurchasePurpose, rimFoam, rimFoamPurchasePurpose } from "./rimAirSealReference";
import { reviewRimAirSeals } from "./rimAirSeals";
import { valleyPurchasePurpose, weatherWatch } from "./roofValleyReference";
import { reviewRoofValleys } from "./roofValleys";
import { oateyRoofVentBoot, roofVentPurchasePurpose } from "./roofVentFlashingReference";
import { floorRegisterBoot, floorRegisterPurchasePurpose } from "./floorRegisterReference";
import { floorRegisterBootCount } from "./floorRegister";
import { hasReviewedRoundDuctStock } from "./roundDuctSchema";
import { roundDuctPurchaseCount } from "./roundDuct";
import { roundDuctElbowCount } from "./roundDuctElbow";
import { reviewRoundDuctSeal } from "./roundDuctSeal";
import { roundDuctElbowPurchasePurpose, roundDuctElbowStock, roundDuctMastic, roundDuctMasticPurchasePurpose, roundDuctPurchasePurpose, roundDuctStock } from "./roundDuctReference";
import { roofVentFlashingCount } from "./roofVentFlashing";
import { trimSealant } from "./trimSealantReference";
import { reviewOpeningFlashings } from "./openingFlashing";
import { flexWrap } from "./openingFlashingReference";
import { greenhouseDoorSealTakeoff } from "./greenhouseDoorSeal";
import { doorSeal } from "./greenhouseDoorSealReference";
import { trimBackerRodCutPlan, trimSeamPurchaseSummary, woodJointDecisionEntries } from "./woodJointDecisions";
import { pipeAirSealBatches, reviewPipeAirSeals } from "./pipeAirSeal";
import { openingSilicone } from "./openingAirSealReference";
import { countertopSealPurchase } from "./countertopSeal";
import { countertopSealant } from "./countertopSealReference";
import { concreteAnchor } from "./concreteAnchorReference";
import { assemblyStages } from "./assemblyStages";
import { connectionPreparationItems } from "./buildPreparation";
import { connectionCoverage } from "./connectionCoverage";
import { greenhouseAnchorPurchase } from "./greenhouseFoundation";
import { floorHangerPurchases } from "./floorHangerPlans";
import { sunliteFastener } from "./sunliteFastenerReference";
import { reviewSunliteMounts, sunliteMountPurchase } from "./sunliteMounts";
import { attachmentPurchaseSummaries } from "./attachmentPurchases";
import { everbiltClosetRod, everbiltRodBracket } from "./closetRodReference";
import { connectorPurchaseSummary } from "./connectorPurchases";
import { drawerRailScrewPurchase } from "./drawerSlideMounts";
import { drawerRailScrew } from "./drawerRailScrewReference";
import { drawerSlidePurchaseReview } from "./drawerSlides";
import { bom, type BomRow } from "./engine";
import { fastenerPurchaseSummary } from "./fastenerPurchases";
import { doorKitDemand } from "./greenhouseDoors";
import { hingePurchaseSummary } from "./hingePurchases";
import { hingePurchaseAllocations } from "./hinges";
import { material, type Project } from "./model";
import { purchaseUnitLabel } from "./purchaseUnits";
import { retailerName } from "./retailers";
import { restraintPurchaseSummary } from "./restraintPurchases";
import {
  findRetailerProduct,
  referenceOffersForProduct,
  shoppingOfferForMaterial,
} from "./retailerCatalog";
import {
  everbiltRodBracketPurchases,
  rodBracketPurchases,
  rodFlangeProductId,
  rodFlangePurchases,
  rodSocketPurchases,
} from "./rodFits";
import { rodBracketProductId } from "./rodSupports";
import { harviaKit } from "./saunaHeaterReference";
import { saunaHeaterPurchases } from "./saunaHeaters";
import {
  addSupply,
  purchaseDefinition,
  supplyProducts,
  supplyRows,
} from "./supplies";
import { reviewSunliteProfiles } from "./sunliteProfiles";
import { sunliteTakeoff } from "./sunliteTakeoff";
import { reviewSunliteTape, tapePlanTitle, tapePurchasePending } from "./sunliteTapePlan";
import { sunliteTapeProductId } from "./sunliteTapeSchema";
import { edgeBandingPending, edgeBandingTitle, reviewEdgeBanding } from "./edgeBanding";
import { selectedToolsForProject } from "./toolGuide";
import { toolChecklist } from "./tools";

export function homeDepotStockMatch(row: Pick<BomRow, "id" | "inventory">) {
  const reference = shoppingOfferForMaterial(material(row.id), "home-depot");
  const offer = reference?.offer;
  const inventory = row.inventory;
  const path = inventory && new URL(inventory.url).pathname.replace(/\/$/, "");
  const snapshot =
    inventory &&
    path &&
    path.startsWith("/p/") &&
    path.split("/").at(-1) === inventory.internetNumber
      ? inventory
      : undefined;
  return {
    offer,
    snapshot,
    productId: snapshot?.internetNumber ?? offer?.productId,
    url: snapshot?.url ?? offer?.url,
    suggested: !snapshot && reference?.suggested,
  };
}

type PurchaseDemand = {
  id: string;
  basis: string;
  required: number | null;
  review?: string;
};

const wallPurchasePurpose = "Sourced wall estimate";
const purchasePlanNote = "Counted from the current saved plan. Confirm the delivered product and installation before building.";
const wallSupplyIds = new Set([
  drywallCompound.id, drywallScrews.id, drywallJointTape.id,
  ...electricalWallProductBatch.map(({ id }) => id), ...sidingWallProductBatch.map(({ id }) => id),
]);

export function sourcedSheetPurchaseIssue(project: Project, id: string) {
  if (!project.sections.some(({ wallDrywall }) => wallDrywall?.sheet?.id === id)) return;
  const sheet = drywallSheetEvidence(id);
  const reference = project.homeDepotReferences?.find((row) =>
    "internetNumber" in row && row.internetNumber === sheet?.listing?.internetNumber);
  return reference && drywallReferenceIssue(reference, sheet);
}

export function wallPurchaseDemands(project: Project) {
  const demand: PurchaseDemand[] = [];
  const include = (id: string, basis: string, required: number | null, review?: string) => {
    demand.push({ id, basis, required, review });
  };
  if (project.electricalRoughIn) for (const { product, basis, required, issue } of electricalMaterialOrders(project)) {
    include(product.id, basis, required, issue);
  }
  for (const { product, basis, required, issue } of sidingMaterialOrders(sidingReviews(project), project.homeDepotReferences)) {
    include(product.id, basis, required, issue);
  }
  const drywallBoxes = drywallScrewTakeoff(project);
  if (drywallBoxes) include(drywallScrews.id, drywallBoxes.marks === null ? "Drywall screw layout"
    : `${drywallBoxes.marks} planned drywall screws · estimated at ${drywallScrews.estimatedBoxCount} per 1-lb box`,
    drywallBoxes.required, drywallBoxes.required === null ? "Review backing and screw paths before estimating boxes." : undefined);
  const jointCompound = drywallCompoundTakeoff(project);
  if (jointCompound) include(drywallCompound.id, jointCompound.netArea === null ? "Drywall joint compound"
    : `${squareFeet(jointCompound.netArea)} of installed gypsum · USG finishing estimate plus 10% · 3.5 qt per tub`,
    jointCompound.required, jointCompound.required === null ? "Review changed drywall layouts before estimating compound." : undefined);
  const jointTape = drywallJointTapeTakeoff(project);
  if (jointTape) include(drywallJointTape.id, jointTape.length === null ? "Drywall joint tape"
    : formatStockLength(jointTape.length) + " of flat drywall joints · 250 ft per roll",
    jointTape.required, jointTape.required === null ? "Review changed drywall layouts before counting tape rolls." : undefined);
  return demand;
}

export function wallPurchaseHold(supply: ReturnType<typeof supplyRows>[number], demands: readonly PurchaseDemand[]) {
  if (!wallSupplyIds.has(supply.productId)) return;
  const matches = ({ purpose, note }: ReturnType<typeof supplyRows>[number]["selections"][number]) =>
    purpose === wallPurchasePurpose || note === purchasePlanNote;
  const linked = supply.selections.filter(matches).reduce((total, { quantity }) => total + quantity, 0);
  if (!linked) return;
  const demand = demands.find(({ id }) => id === supply.productId);
  const target = demand?.required ?? 0;
  const manual = supply.quantity - linked;
  const withheld = linked - Math.max(0, target - manual);
  if (withheld <= 0) return;
  return {
    matches, withheld, name: supply.name,
    reason: `Review ${withheld} previously selected ${purchaseUnitLabel(supply.purchaseUnit, withheld)}. ${demand?.review ?? `The current wall estimate calls for ${target}.`}`,
  };
}

export function homeDepotPurchaseNeeds(
  project: Project,
  rows = bom(project),
  supplies = supplyRows(project),
) {
  return project.retailer === "lowes" ? [] : plannedRetailPurchases(project, rows, supplies);
}

export function plannedRetailPurchases(project: Project, rows = bom(project), supplies = supplyRows(project)) {
  const demand: PurchaseDemand[] = [];
  const include = (
    id: string,
    basis: string,
    required: number | null,
    review?: string,
  ) => {
    if (required === null || required > 0) demand.push({ id, basis, required, review });
  };
  const sameMembers = (a: string, b: string, kind?: "screw") =>
    project.joints.some(
      (joint) =>
        (!kind || joint.kind === kind) &&
        ((joint.a === a && joint.b === b) || (joint.a === b && joint.b === a)),
    );
  if (project.fastenerPlans.length)
    for (const row of fastenerPurchaseSummary(project).products) {
      const overlap = row.planRows.some(
        ({ included, planId }) =>
          included > 0 &&
          project.fastenerPlans.some(
            ({ id, head, receiver }) =>
              id === planId &&
              sameMembers(head.pieceId, receiver.pieceId, "screw"),
          ),
      );
      include(
        row.productId,
        "Wood fastener locations",
        row.requiredPacks,
        overlap
          ? "Recorded screws also connect these parts. Check whether the quantities overlap in List."
          : undefined,
      );
    }
  if (project.connectorPlans.length)
    for (const row of connectorPurchaseSummary(project).products) {
      const overlap = row.planRows.some(
        ({ included, planId }) =>
          included &&
          project.connectorPlans.some(
            ({ id, base, post }) =>
              id === planId &&
              sameMembers(base.pieceId, post.pieceId),
          ),
      );
      include(
        row.productId,
        "Connector schedules",
        row.requiredPacks,
        overlap
          ? "Recorded connections also join these parts. Check whether the quantities overlap in List."
          : row.planRows.some(
                ({ included, state }) => included && state !== "paths-reviewed",
              )
            ? "Review the connector entries and paths before adding this budget."
            : undefined,
      );
    }
  for (const row of attachmentPurchaseSummaries(project))
    include(row.productId, "Shelf support locations", row.requiredPacks);
  for (const row of floorHangerPurchases(project))
    include(row.productId, "Floor base hanger plan", row.required);
  if (project.restraintPlans.length) {
    const row = restraintPurchaseSummary(project);
    include(row.productId, "Furniture restraint locations", row.requiredKits);
  }
  if (project.lidHingePlans.length) {
    const row = hingePurchaseSummary(
      project,
      hingePurchaseAllocations(project),
    );
    include(row.productId, "Allocated physical lid hinges", row.requiredHinges);
  }
  if (project.subfloorAdhesivePlans?.length) {
    const { required } = subfloorAdhesiveTakeoff(project);
    include(subfloorAdhesive.id, "Measured subfloor framing bead routes", required,
      required === null ? "Review changed or incomplete subfloor sheets to finish the adhesive estimate." : undefined);
  }
  const subfloorNailBoxes = subfloorCommonNailTakeoff(project);
  if (subfloorNailBoxes) {
    const { marks, required } = subfloorNailBoxes;
    include(subfloorNails.id,
      marks === null ? "Subfloor fastening plans" : `${marks} planned subfloor nails · about ${subfloorNails.estimatedBoxCount} per 1-lb box`,
      required, required === null ? "Review changed or incomplete nail paths to finish the box estimate." : undefined);
  }
  for (const { id, basis, required, review } of wallPurchaseDemands(project)) include(id, basis, required, review);
  const cabinetHinges = cabinetDoorHingeTakeoff(project);
  if (cabinetHinges.required || cabinetHinges.review) include(libertyFlushHinge.id,
    cabinetHinges.hinges ? `${cabinetHinges.hinges} flush cabinet door hinges` : "Fitted cabinet door hinges",
    cabinetHinges.required || null, cabinetHinges.review ? "Review changed cabinet door fits before counting their hinges." : undefined);
  const floorStops = floorStopTakeoff(project);
  if (floorStops.required || floorStops.review) include(everbiltFloorStop.id, "Fitted interior floor stops",
    floorStops.required || null, floorStops.review ? "Review changed or obstructed stop layouts before counting those stops." : undefined);
  const knobs = georgianPassageTakeoff(project);
  if (knobs.required || knobs.review) include(georgianPassage.id, "Fitted interior passage hardware",
    knobs.required || null, knobs.review ? "Review both faces of the measured knob installation before including that set." : undefined);
  if (project.topPlateSeals?.length || project.drywallBottomPlateSeals?.length) {
    const { required, needsReview } = wallPlateSealTakeoff(project);
    include(bottomPlateSealant.id, "Wall plate bead runs by work session", required || null,
      needsReview ? "Review changed or interrupted seams to finish the cartridge estimate." : undefined);
  } else if (project.bottomPlateSeals?.length) {
    const seals = bottomPlateSealReviews(project);
    const { required } = bottomPlateSealTakeoff(project, seals);
    include(bottomPlateSealant.id, "Clear bottom plate bead runs by work session", required || null,
      required ? undefined : "Review changed or interrupted seams to establish cartridge use.");
  }
  if (project.rimAirSeals?.length || project.rimFoamCutRecords?.length) {
    const { sheets, needsReview, edgeSealant } = reviewRimAirSeals(project);
    include(rimFoam.id, rimFoamPurchasePurpose, needsReview ? null : sheets.length,
      needsReview ? "Remeasure changed or blocked bays before choosing the sheet quantity." : undefined);
    if (edgeSealant) include(rimEdgeSealant.id, rimEdgeSealPurchasePurpose, edgeSealant.required, edgeSealant.issue);
  }
  if (project.roofValleys?.length) {
    const { rolls, needsReview } = reviewRoofValleys(project);
    include(weatherWatch.id, valleyPurchasePurpose, needsReview ? null : rolls.length,
      needsReview ? "Review changed valley edges and measurements before choosing the roll quantity." : undefined);
  }
  if (project.roofVentFlashings?.length) {
    const count = roofVentFlashingCount(project);
    include(oateyRoofVentBoot.id, roofVentPurchasePurpose, count,
      count === null ? "Review changed deck geometry and overlapping flashing footprints before choosing a quantity." : undefined);
  }
  if (project.floorRegisterPlans?.some(({ purchaseModel }) => purchaseModel === floorRegisterBoot.model)) {
    const count = floorRegisterBootCount(project);
    include(floorRegisterBoot.id, floorRegisterPurchasePurpose, count,
      count === null ? "Recheck the selected floor register cut and boot clearance before ordering." : undefined);
  }
  if (project.roundDuctRuns?.some(({ input }) => hasReviewedRoundDuctStock(input))) {
    const count = roundDuctPurchaseCount(project);
    include(roundDuctStock.id, roundDuctPurchasePurpose, count,
      count === null ? "Recheck clearance, cut lengths and offcut reservations on the saved straight runs." : undefined);
  }
  if (project.roundDuctElbows?.length) {
    const count = roundDuctElbowCount(project);
    include(roundDuctElbowStock.id, roundDuctElbowPurchasePurpose, count,
      count === null ? "Recheck elbow endpoints, mates and clearances before ordering." : undefined);
  }
  const ductSeal = reviewRoundDuctSeal(project);
  if (ductSeal) include(roundDuctMastic.id, roundDuctMasticPurchasePurpose, ductSeal.tubes ?? null, ductSeal.issue);
  if (project.woodJointDecisions?.some(({ trimSeam }) => trimSeam) || project.sections.some(({ doorCasing }) => doorCasing?.seal)) {
    const details = woodJointDecisionEntries(project);
    const trim = trimSeamPurchaseSummary(project, details);
    if (trim) include(trimSealant.id, "Measured trim seams by work session", trim.required,
      trim.required === null ? "Review measured seams and cartridge coverage." : undefined);
  }
  const glue = modeledGluePlan(project);
  if (project.countertopSeals?.length) {
    const countertop = countertopSealPurchase(project);
    include(countertopSealant.id, "Measured countertop splash seams by work session", countertop.count,
      countertop.count === null ? "Review the measured countertop seams and coverage." : undefined);
  }
  if (glue) include(woodGlue.id, `${formatGlueArea(glue.area)} of selected wood glue faces`,
    glue.required, glue.quantityIssue);
  if (project.greenhouseDoorSeals?.length) {
    const seal = greenhouseDoorSealTakeoff(project);
    include(doorSeal.id, "Reviewed greenhouse door weatherseal cuts", seal.required,
      seal.required === null ? "Review the saved door weatherseal plans before adding packs." : undefined);
  }
  if (project.pipeAirSeals?.length || project.countertopSeals?.length || project.woodJointDecisions?.some(({ trimSeam }) => trimSeam?.backerRodId) ||
      project.openingFlashings?.some(({ measurements }) => measurements.airSeal?.method === "silicone")) {
    for (const { product, rolls, hasAirSeal, hasCountertop, hasPipeSeal } of trimBackerRodCutPlan(project))
      include(product.id, hasPipeSeal ? "Measured pipe seal and matching backing cuts" : hasCountertop ? "Measured countertop and matching backing cuts" :
        hasAirSeal ? "Measured interior seal and matching trim backing cuts" : "Measured wood trim backing cuts", rolls.length);
  }
  const airSealUnits = new Map<string, number>();
  if (project.openingFlashings?.length) {
    const { groups, tapeGroups, airSealBatches } = reviewOpeningFlashings(project);
    const retail = groups.find(({ width }) => width === flexWrap.retailWidth);
    if (retail) include(flexWrap.id, "Checked rough opening sill cuts", retail.rolls.length);
    for (const { product, boxes } of tapeGroups)
      include(product.id, "Checked jamb and head tape cuts", boxes);
    for (const { material, units: count } of airSealBatches)
      airSealUnits.set(material.id, (airSealUnits.get(material.id) ?? 0) + count);
  }
  const pipeSeals = reviewPipeAirSeals(project);
  const pipeCartridges = pipeAirSealBatches(pipeSeals).reduce((sum, { count }) => sum + count, 0);
  if (pipeCartridges) airSealUnits.set(openingSilicone.id, (airSealUnits.get(openingSilicone.id) ?? 0) + pipeCartridges);
  if (pipeSeals.some(({ issue }) => issue) && !airSealUnits.has(openingSilicone.id))
    include(openingSilicone.id, "Pipe air seal estimate", null, "Recheck changed pipe seals before counting cartridges.");
  for (const [id, count] of airSealUnits) include(id, id === openingSilicone.id && pipeCartridges
    ? "Reviewed pipe and interior air seal work sessions" : "Interior air seal estimates by work session", count);
  if (project.motionPlans?.length) {
    const slideReview = drawerSlidePurchaseReview(project);
    for (const { productId, needed } of slideReview.products) {
      if (needed) include(productId, "Reviewed drawer slide fit", needed);
      else if (slideReview.conflicts.some(({ productIds }) => productIds.includes(productId)))
        include(productId, "Drawer slide alternatives", null,
          "Choose one slide size for the drawer before adding its hardware.");
    }
    if (project.drawerSlideMounts?.some(({ cabinet, drawer }) =>
      cabinet.fasteners?.source === drawerRailScrew.id || drawer.fasteners?.source === drawerRailScrew.id)) {
      const screws = drawerRailScrewPurchase(project);
      include(drawerRailScrew.id,
        screws.screws === null ? "Drawer rail screws" : `${screws.screws} checked drawer rail screw locations`,
        screws.required, screws.issue);
    }
    const kit = "everbilt-24417-gate-kit";
    include(
      kit,
      "Greenhouse door hardware",
      doorKitDemand(project, kit).needed,
    );
  }
  include(
    everbiltClosetRod.socketProductId,
    "Closet rod end sockets",
    rodSocketPurchases(project).needed,
  );
  if (project.rodFitPlans?.length) {
    include(
      rodFlangeProductId,
      "Measured closet rod flanges",
      rodFlangePurchases(project).needed,
    );
    include(
      rodBracketProductId,
      "Closet rod center support locations",
      rodBracketPurchases(project).needed,
    );
    include(everbiltRodBracket.productId, "Measured Everbilt closet rod supports", everbiltRodBracketPurchases(project).needed);
  }
  if (project.saunaHeaterPlans?.length)
    include(
      harviaKit.productId,
      "Sauna heater candidate",
      saunaHeaterPurchases(project, harviaKit.productId).needed,
      harviaKit.installationReview,
    );
  if (project.greenhouseFoundations?.length) include(
    concreteAnchor.productId,
    "Reviewed concrete anchor layouts",
    greenhouseAnchorPurchase(project).required,
  );
  if (project.sunliteMounts?.length) include(
    sunliteFastener.productId,
    "Reviewed SUNLITE drill marks",
    Math.ceil(sunliteMountPurchase(project, reviewSunliteMounts(project)).ready / sunliteFastener.pack),
  );
  const estimate = sunliteTakeoff(project);
  const measured = reviewSunliteProfiles(project, estimate);
  for (const row of estimate?.quantities ?? []) {
    const profile = measured?.groups.find((group) => group.id === row.id);
    if (
      profile?.rows.length &&
      profile.rows.every(({ state }) => state === "ready") &&
      !profile.removed.length
    )
      include(row.id, "Measured glazing profile cuts", profile.sticks.length);
    else
      include(
        row.id,
        "Glazing accessory estimate",
        row.packs,
        "Review glazing measurements, allowances and accessory counts in List.",
      );
  }
  if (project.sunliteTapeCuts?.length) {
    const tape = reviewSunliteTape(project, estimate);
    if (tape)
      include(
        sunliteTapeProductId,
        tapePlanTitle,
        tape.required,
        tape.required === null ? tapePurchasePending : undefined,
      );
  }
  for (const banding of reviewEdgeBanding(project))
    include(
      banding.productId,
      edgeBandingTitle,
      banding.required,
      banding.required === null ? edgeBandingPending : undefined,
    );

  if (!demand.length) return [];
  const modeledPurchaseRows = rows.filter((row) => row.quantity > 0);
  const retailer = project.retailer;
  const purchasable = new Set(supplyProducts(retailer).map(({ id }) => id));
  return [...new Set(demand.map(({ id }) => id))].flatMap((id) => {
    const sources = demand.filter((row) => row.id === id);
    const { required, review } = sources[0];
    const basis = sources.map((row) => row.basis).join(" · ");
    const selected =
      supplies.find((row) => row.productId === id)?.quantity ?? 0;
    const missing = required === null ? null : Math.max(0, required - selected);
    if (missing === 0 && sources.length === 1) return [];
    const product = findRetailerProduct(id);
    const offer =
      product &&
      referenceOffersForProduct(product).find(
        (row) => row.retailer === retailer,
      );
    const canBuy = purchasable.has(id) && !!offer && (retailer === "lowes" || offer.seller === "The Home Depot");
    const sameSku =
      !!offer &&
      (modeledPurchaseRows.some(
        (row) =>
          material(row.id).productReference === id ||
          (row.inventory?.internetNumber ?? shoppingOfferForMaterial(material(row.id), retailer)?.offer.productId) === offer.productId,
      ) ||
        supplies.some(
          (row) =>
            row.productId !== id &&
            row.quantity > 0 &&
            row.offer?.productId === offer.productId,
        ));
    const ambiguous = sources.length > 1 || sameSku;
    const issue = ambiguous
      ? "This product appears in multiple purchase sources. Check the combined quantity in List."
      : !canBuy
        ? `An exact direct ${retailerName(retailer)} listing is needed for this purchase.`
        : review;
    const unit = purchaseDefinition(id)?.purchaseUnit ?? "purchase unit";
    return [
      {
        id,
        name: product?.name ?? id,
        basis,
        required,
        selected,
        missing: ambiguous ? null : missing,
        issue,
        canAdd: missing !== null && missing > 0 && !issue,
        quantityText: missing === null ? "" : `${missing} ${purchaseUnitLabel(unit, missing)}`,
      },
    ];
  });
}

export function addHomeDepotPurchaseNeed(project: Project, id: string) {
  const row = homeDepotPurchaseNeeds(project).find((need) => need.id === id);
  if (!row) return project;
  if (!row.canAdd || row.missing == null)
    throw Error(row.issue ?? "Review this purchase in List.");
  return addSupply(
    project,
    id,
    row.missing,
    wallSupplyIds.has(id) ? wallPurchasePurpose : row.basis,
    wallSupplyIds.has(id) ? `${row.basis}. Confirm the delivered product and installation before building.` : purchasePlanNote,
  );
}

export function homeDepotToolReview(project: Project) {
  const tools = toolChecklist(project, selectedToolsForProject(project).tools);
  const unknown = tools.requirements.filter(({ status }) => status === "unknown");
  return {
    required: unknown.filter(({ necessity }) => necessity === "required"),
    conditional: unknown.filter(({ necessity }) => necessity === "conditional"),
  };
}

export function homeDepotAssemblyPurchaseReview(project: Project) {
  const stages = assemblyStages(project);
  const scopeNotes = [...new Set(stages.flatMap(({ ownerReview }) => ownerReview ? [ownerReview] : []))];
  const coverage = connectionCoverage(project, { stages });
  const assembly = coverage.stages.filter(({ ownerId, memberIds, key, intentIds }) =>
    ownerId !== project.id || intentIds.length > 0 ||
    (key.startsWith("assembly:") && key !== "assembly:Loose parts" && memberIds.length > 1),
  );
  const stageKeys = new Set(assembly.map(({ ownerId, key }) => `${ownerId}/${key}`));
  const gaps = coverage.gaps.filter(({ ownerId, stageKey }) =>
    stageKeys.has(`${ownerId}/${stageKey}`) || stageKey === "unassigned-intents",
  );
  return {
    scopeNotes,
    connections: connectionPreparationItems({ stages: assembly, gaps }),
    incomplete: scopeNotes.length > 0 || gaps.some(({ kind }) => kind !== "legacy-unlocated"),
  };
}
