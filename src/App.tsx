import { WallSidingPanel } from "./WallSidingPanel";
import { refreshSourcedDrywall } from "./wallDrywall";
import { fastenerStepsByStage } from "./timelineFasteners";
import { guideReadingSteps } from "./guideReadingSteps";
import { GuideFastenerSchedule } from "./GuideFastenerSchedule";
import { assemblyPlacementReviews } from "./assemblyApproaches";
import { BinMeasurements, MeasuredShelfForm, WorkshopChecks, WorkshopMaterialList } from "./WorkshopInspectorOverview";
import { binShelfGuideLines } from "./binShelving";
import { ShoppingChecklist } from "./ShoppingChecklist";
import { PaintingPanel } from "./PaintingPanel";
import { paintGuideLines, savePaintPlan } from "./painting";
import { AssemblyDiagram } from "./AssemblyDiagram";
import { PartitionFramingPanel } from "./PartitionFramingPanel";
import { FloorBearingPartitionPanel } from "./FloorBearingPartitionPanel";
import { bearingPartitionScope, bearingPartitionSource, floorBearingPartitionLines, floorBearingPartitionReviews, saveFloorBearingPartition } from "./floorBearingPartitions";
import { floorJoistCutContext, floorJoistCutGuideLines, floorJoistCutReviews, floorJoistRestraintGuideLines, floorLoadPathAnalyses, floorLoadPathLines, floorPathStageId, floorPostConnectionGuideLines, floorReviewPanels } from "./floorLoadPaths";
import { floorPostCapSource } from "./floorPostCaps";
import { floorPostBaseSource } from "./floorPostBases";
import { aba44Standoff, cpt44Standoff, concretePostBaseForModel } from "./concretePostBaseReference";
import { cpt44AnchorageRevision, cpt44AnchorageSource } from "./cpt44Anchorage";
import { floorJoistCutSource, joistCutHold, reviewJoistCuts } from "./floorJoistCuts";
import { JoistCutSummary } from "./JoistCutSummary";
import { floorJoistRestraintChecks, floorJoistRestraintSource, saveFloorJoistRestraint } from "./floorJoistRestraint";
import { FloorReceiverLoadPanel } from "./FloorReceiverLoadPanel";
import { DeckGuardPanel } from "./DeckGuardPanel";
import { DeckGuardBayPanel } from "./DeckGuardBayPanel";
import { DeckStairPanel } from "./DeckStairPanel";
import { DeckStairLandingPanel } from "./DeckStairLandingPanel";
import { deckGuardGuideLines, saveDeckGuard } from "./deckGuardChecks";
import { guardBayGuideLines, saveGuardBay } from "./deckGuardBayReview";
import { saveDeckStair, stairGuideLines } from "./deckStairChecks";
import { saveStairLanding, stairLandingGuideLines } from "./deckStairLandingChecks";
import { FloorOpeningPanel } from "./FloorOpeningPanel";
import { floorOpeningCheckId, floorOpeningGuideLines, floorOpeningHold, floorOpeningHoldIds, floorOpeningReviews, floorOpeningSource } from "./floorOpeningFraming";
import { saveFloorOpeningAllowance, saveFloorOpeningLoad } from "./floorOpeningLoads";
import { partitionGuideRows, partitionIrcSource, partitionMethods, partitionNailingCheckId, partitionSiteReview } from "./partitionFraming";
import { partitionFloorFasteningId } from "./partitionFloorFastening";
import { backingNailFindingId } from "./partitionBackingNails";
import { backingBlockLoadId } from "./partitionBackingLoads";
import { backingTransferId } from "./partitionBackingTransfer";
import { BuildBooklet, PrintableBuildBooklet } from "./BuildBooklet";
import { BuildTimeline } from "./BuildTimeline";
import { DesignTests } from "./DesignTests";
import { AduWorkflowPanel, AduWorkflowPrint, type AduWorkflowView } from "./AduWorkflowPanel";
import { AduUtilitiesPanel } from "./AduUtilitiesPanel";
import { aduUtilityRecordId, aduUtilityTrade, saveAduUtilities } from "./aduUtilities";
import { addAduWorkflow, detachedAduStarter, reopenAduEvidence, reviewAduWorkflow, saveAduDrawingRevision, saveAduEvidence } from "./aduWorkflow";
import { addAduGap, saveAduGap } from "./aduGaps";
import { WorkshopChat } from "./WorkshopChat";
import { modelMeasurements, modelDimensionText } from "./modelMeasurements";
import { newWorkspaceThread, saveWorkspaceThread } from "./workspaceChat";
import { cabinetGridProposal, partitionBackingTurn, restorableProposalPlacements, restoreWorkshopProposal, sameWorkshopSource, shelfRepairProposal, shelfSelectionAfterSizing, shelfSizingProposal, workshopProposalReview, workshopTurn, type ShelfDimensions, type WorkshopAnswer, type WorkshopProposal, type WorkshopTarget } from "./workshopPlanning";
import { CabinetGridForm } from "./CabinetGridForm";
import { CabinetElevation, isCabinetElevationPart } from "./CabinetElevation";
import type { CabinetGridInput } from "./cabinetGrid";
import type { ShelfBins } from "./recipeSchemas";
import type { FloorNailLayout } from "./partitionFloorFasteningSchema";
import { BuildQuestionResult } from "./BuildQuestionResult";
import { ConnectionQuestionResult } from "./ConnectionQuestionResult";
import { useMotionPlayback } from "./useMotionPlayback";
import type { ChatMessage, WorkspaceChat as SavedWorkshopChat } from "./workspaceChatSchema";
import type { PlannerImage } from "./plannerImages";
import { ElectricalRoughInEditor, type ElectricalEntry, type RoughInPointPick } from "./ElectricalRoughInEditor";
import { RoughInPanel } from "./RoughInPanel";
import { electricalGuideLines } from "./electricalRoughIn";
import { roughInKey, type RoughInFocus } from "./roughIn";
import { roughInOverlapGuideLines } from "./roughInRecords";
import { useRoughInWorkspace } from "./useRoughInWorkspace";
import { trimSealant } from "./trimSealantReference";
import { DrawingReferencePanel } from "./DrawingReferencePanel";
import { DrawerCabinetPanel } from "./DrawerCabinetPanel";
import type { DrawerCabinetRequest } from "./drawerCabinet";
import { drawingPlanLines, drawingReferenceDescription, type DrawingReference } from "./drawingReference";
import { WallTracePanel } from "./WallTracePanel";
import { detectPlanOutlines, outlineAtPoint } from "./planOutlines";
import { emptyWallTrace, reviewWallOutline, reviewWallTrace, snapWallTracePoint, wallTraceFromDimensions, type OutlineFace, type WallTracePoint } from "./wallTrace";
import { BuildPreparationPanel, PrintBuildPreparation } from "./BuildPreparationPanel";
import { ProjectImportReviewPanel } from "./ProjectImportReviewPanel";
import { isSingleProjectFile, readProjectImports, type ProjectImportReview } from "./projectImport";
import { reviewModeledWoodContacts } from "./modeledWoodContacts";
import { clearWoodJointDecision, saveTrimSeam, saveWoodJointDecision, trimBackerRodCutPlan, trimBackerRodGuideLines, trimSealantGuideLines, trimSeamPurchaseSummary, woodJointDecisionEntries, woodJointDecisionLine, woodJointDecisionScope } from "./woodJointDecisions";
import { trimBackerRodInstructions, trimBackerRodScope } from "./trimBackerRodReference";
import { reviewSillGaskets, sillGasketGuideLines } from "./sillGaskets";
import { sillGasketScope } from "./sillGasketReference";
import type { SubfloorBlockingPreview } from "./subfloorBlocking";
import { SubfloorPanel } from "./SubfloorPanel";
import { reviewSubfloorAdhesive, saveSubfloorAdhesive, subfloorAdhesiveReport } from "./subfloorAdhesive";
import { reviewSubfloorFastening, saveSubfloorFastening, subfloorFasteningReport, type SubfloorNailSchedule } from "./subfloorFastening";
import { floorJoistCaseMemberKey, floorJoistSeatConflicts, floorJoistSeatSource, saveFloorJoistSeatEvidence } from "./floorJoistSeatChecks";
import { saveFloorJoistUplift } from "./floorJoistUplift";
import { floorJoistDesignSource, saveFloorJoistDesign } from "./floorJoistDesign";
import { reviewSubfloorJoists, saveSubfloorJoists, subfloorJoistReport, subfloorJoistReviews } from "./subfloorJoists";
import { continuousJoistSource, floorJoistLoadSource } from "./floorJoistLoads";
import { floorFootingPressureSource, floorFootingSource } from "./floorFootingChecks";
import { floorFootingConcreteSource } from "./floorFootingConcrete";
import { floorFoundationSoilSource } from "./floorFoundationSoil";
import { prepareFloorFootingTrial, saveFloorFootingTrial, type FloorFootingTrial } from "./floorFootingTrial";
import { prepareCpt44AnchorTrial, type Cpt44AnchorTrial } from "./cpt44AnchorTrial";
import { createFloorPostWindDraft, type FloorPostWindDraft } from "./floorPostWindDraft";
import { postWindDescription } from "./postConnectionWind";
import { floorPostConnectionSource } from "./floorPostConnections";
import { floorPostLateralSource } from "./floorPostLateral";
import { floorPostMomentPatternSource } from "./floorPostMomentPattern";
import { floorPostSource } from "./floorPostChecks";
import { floorPostEccentricSource } from "./floorPostEccentric";
import { floorSeatDesignSource } from "./floorSeatChecks";
import { floorBeamDeflectionSource, floorBeamDesignSource } from "./floorBeamChecks";
import { floorReceiverBearingSource, floorServiceCaseKey } from "./floorReceiverLoads";
import type { SubfloorJoistSpanInput } from "./subfloorSchema";
import { floorJoistReference } from "./floorJoistReference";
import { subfloorReport, subfloorReviews, trackSubfloorPanel, uniqueSubfloorJoints } from "./subfloor";
import { subfloorAdhesive, subfloorJointReference, subfloorNails, subfloorReference } from "./subfloorReference";
import { BottomPlateSealPanel } from "./BottomPlateSealPanel";
import { TopPlateSealPanel } from "./TopPlateSealPanel";
import type { DrywallPlateFace } from "./topPlateSealSchema";
import { drywallPlateDetails, topPlateSealFieldGuide, topPlateSealGuide, topPlateSealReviews } from "./topPlateSeal";
import { bottomPlateSealGuide, bottomPlateSealReviews, removeBottomPlateSeal } from "./bottomPlateSeal";
import { bottomPlateSealant } from "./bottomPlateSealReference";
import { SillGasketPanel } from "./SillGasketPanel";
import { RimAirSealPanel } from "./RimAirSealPanel";
import { RoofValleyPanel } from "./RoofValleyPanel";
import { modeledRoofValleys, removeRoofValley, roofValleyGuideLines, saveRoofValley } from "./roofValleys";
import { valleyFieldGuide, valleyScope, weatherWatch } from "./roofValleyReference";
import { FloorRegisterPanel } from "./FloorRegisterPanel";
import { HvacLayoutPanel } from "./HvacLayoutPanel";
import { applyHvacLayout, hvacGuideLines, hvacLayoutScope } from "./hvacLayout";
import { hvacRoughInRecords, type HvacRoughInRecord } from "./hvacRoughInAdapter";
import { hasReviewedRoundDuctStock } from "./roundDuctSchema";
import { floorRegisterGuideLines, floorRegisterReviews, isFloorRegisterPanel, recordFloorRegisterCutout, removeFloorRegister,
  saveFloorRegister, type FloorRegisterPreview } from "./floorRegister";
import { floorRegisterBoot, floorRegisterScope } from "./floorRegisterReference";
import { RoundDuctPanel } from "./RoundDuctPanel";
import { RoundDuctElbowPanel } from "./RoundDuctElbowPanel";
import { RoundDuctSealPanel } from "./RoundDuctSealPanel";
import { availableRoundDuctOffcuts, previewRoundDuct, removeRoundDuct, roundDuctGuideLines, saveRoundDuct } from "./roundDuct";
import { previewRoundDuctElbow, roundDuctElbowGuideLines, saveRoundDuctElbow } from "./roundDuctElbow";
import { roundDuctSealGuidance, saveRoundDuctSeal } from "./roundDuctSeal";
import { roundDuctElbowScope, roundDuctElbowStock, roundDuctMastic, roundDuctScope, roundDuctSealScope, roundDuctStock } from "./roundDuctReference";
import { RoofVentFlashingPanel } from "./RoofVentFlashingPanel";
import { removeRoofVentFlashing, roofVentFlashingGuideLines, roofVentFlashingReviews, saveRoofVentFlashing } from "./roofVentFlashing";
import { oateyRoofVentBoot, roofVentFlashingScope } from "./roofVentFlashingReference";
import { reviewRimAirSeals, rimAirSealGuideLines, rimAirSealKey, removeRimAirSeal, saveRimAirSeal, uncutRimFoamOffcuts } from "./rimAirSeals";
import { recordRimFoamCuts } from "./rimFoamOffcuts";
import { RimFoamCutMap } from "./RimFoamCutMap";
import { rimEdgeSealant, rimFoam, rimSealGuide, rimSealScope } from "./rimAirSealReference";
import type { RimSide } from "./rimAirSealSchema";
import { OpeningFlashingPanel } from "./OpeningFlashingPanel";
import { WindowWallFields, windowWallExample } from "./WindowWallFields";
import { doorAndWindowExample } from "./wallOpenings";
import { DoorOpeningFields, DoorwayPanel, doorwayExample } from "./DoorwayPanel";
import { DoorCasingPanel } from "./DoorCasingPanel";
import { TrimKitsPanel } from "./TrimKitsPanel";
import type { CabinetDoorsInput } from "./cabinetDoorsSchema";
import { CabinetDoorsPanel } from "./CabinetDoorsPanel";
import { DoorFloorStopPanel } from "./DoorFloorStopPanel";
import { DoorHardwarePanel } from "./DoorHardwarePanel";
import { CasingSealPanel } from "./CasingSealPanel";
import { casingSealLines } from "./casingSeal";
import { CountertopSealPanel } from "./CountertopSealPanel";
import { PipeAirSealPanel } from "./PipeAirSealPanel";
import { pipeAirSealGuideLines, pipeAirSealReference, pipeAirSealScope } from "./pipeAirSeal";
import { openingSilicone } from "./openingAirSealReference";
import { countertopSealGuideLines } from "./countertopSeal";
import { countertopSealScope, countertopSealant } from "./countertopSealReference";
import { WallDrywallPanel } from "./WallDrywallPanel";
import type { WallDrywallStart } from "./wallDrywallRequests";
import { drywallScrewReport } from "./wallDrywallScrews";
import { drywallJointTapeReport } from "./wallDrywallJoints";
import { drywallInstallation, drywallJointTape, drywallSpecification, drywallScrews } from "./drywallReference";
import { WallWaterPanel } from "./WallWaterPanel";
import { WaterFittingPanel } from "./WaterFittingPanel";
import { WaterStopPanel } from "./WaterStopPanel";
import { SinkDrainPanel } from "./SinkDrainPanel";
import { PlumbingRoughInPanel } from "./PlumbingRoughInPanel";
import { plumbingGuideLines, plumbingPreviewPaths } from "./plumbingRoughIn";
import { inspectFixtureMounting } from "./plumbingFixtureCatalog";
import { removeSinkDrain, sinkDrainGuide } from "./sinkDrain";
import { sinkTrap } from "./sinkDrainReference";
import { WaterPressurePanel } from "./WaterPressurePanel";
import { WaterSupportPanel } from "./WaterSupportPanel";
import { removeWaterRun, waterRunGuide } from "./wallWater";
import { removeWaterFitting, waterFittingGuide } from "./waterFittings";
import { removeWaterStop, waterStopGuide } from "./waterStops";
import { waterStop } from "./waterStopReference";
import { reviewWaterPressure, waterPressureGuideStep, waterPressureObservations } from "./waterPressure";
import { waterSupportGuideLines, waterSupportNetwork } from "./waterSupportNetwork";
import { waterSupportReference } from "./waterSupportReference";
import { maxInsertionChart, maxFittingInstructions } from "./waterFittingReference";
import { pexInstallation, pipeProtectionSource, studBoreSource } from "./wallWaterReference";
import { previewDoorway } from "./doorwayPreview";
import { generatedWindowMembers, windowFramingSource, windowWallScope } from "./windowWall";
import { homeDepotFraming } from "./homeDepotFramingReference";
import { openingFlashingGuideLines, reviewGeneratedWindowWalls, reviewOpeningFlashings, type OpeningFlashingPreview } from "./openingFlashing";
import { windowFlashingPhaseKinds } from "./windowFlashingGuide";
import { flexWrap, openingAirSealGuide, openingFlashingScope } from "./openingFlashingReference";
import { browserWorkshop, workshopAsset, workshopRequest } from "./workshopTransport";
import { CutListImportPanel } from "./CutListImportPanel";
import { cutListTemplate, exportCutList } from "./cutListCsv";
import { ZodError } from "zod";
import { FloorBaseFields } from "./FloorBaseFields";
import { fittingBaseBoards } from "./homeDepotTreatedLumber";
import { assemblyOrderPreparation, buildPreparation, driverAccessPreparation, type BuildPreparationAction } from "./buildPreparation";
import { reviewAssemblyOrder } from "./assemblyOrder";
import { homeDepotShoppingList } from "./handoff";
import { PrintSunliteMounts, SunliteMountPanel } from "./SunliteMountPanel";
import { reviewSunliteMounts } from "./sunliteMounts";
import type { Finding } from "./engine";
import { reviewGreenhouseVentBacking, ventBackingGuideLines, ventBackingScope, ventBackingSource, ventBackingSummary } from "./greenhouseVentBacking";
import { concreteAnchor, concreteAnchorScope } from "./concreteAnchorReference";
import {
  Component,
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUpFromLine,
  Box,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  ClipboardList,
  Copy,
  Cuboid,
  Download,
  DoorOpen,
  DraftingCompass,
  Expand,
  Eye,
  FlaskConical,
  FolderOpen,
  Hammer,
  Layers3,
  Leaf,
  Link2,
  Loader2,
  Magnet,
  MousePointer2,
  MessageSquare,
  PanelRight,
  PanelBottom,
  Maximize2,
  Minimize2,
  BookOpen,
  Play,
  Move3D,
  MoveVertical,
  Package,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Ruler,
  Save,
  Scissors,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Undo2,
  X,
  Wrench,
  AlertTriangle,
  Info,
  ExternalLink,
} from "lucide-react";
import * as THREE from "three";
import { Scene, type MaterialDropMarkerHandle } from "./Scene";
import { BlueprintSheet } from "./BlueprintSheet";
import { blueprintDimensionsSchema, type BlueprintDimension } from "./blueprintDimensions";
import { useInspectorFocus } from "./useInspectorFocus";
import { PlannerConnection } from "./PlannerConnection";
import type { ConnectionQuestionAction } from "./ConnectionQuestionResult";
import type { BuildQuestionAction } from "./buildQuestions";
import { AppliedDesignsPanel } from "./AppliedDesignsPanel";
import { GreenhouseFoundationsPanel } from "./GreenhouseFoundationsPanel";
import { greenhouseFoundationGuide, greenhouseFoundationReviews, greenhouseFoundationScope } from "./greenhouseFoundation";
import { SiteClearancesPanel } from "./SiteClearancesPanel";
import { reviewSiteClearance, siteClearanceText } from "./siteClearance";
import { lidSiteAngle } from "./lidSiteClearance";
import { lidSiteGuideRows } from "./lidSiteGuide";
import { lidMomentReference, lidStayScope, lidWeightGuideRows, lidWeightScope } from "./lidWeight";
import { everbiltLidSupport, springLidStay } from "./lidStayReference";
import { lidStayFitGuideRows, lidStayFitScope } from "./lidStayFit";
import { adoptLegacyRecipe, detachIdeaBinding } from "./ideaBindings";
import { WorkZoneForm } from "./WorkZoneForm";
import { CutStudio } from "./CutStudio";
import { ScribeFillerPanel } from "./ScribeFillerPanel";
import { FurnitureBracePanel } from "./FurnitureBracePanel";
import { CabinetBackingPanel } from "./CabinetBackingPanel";
import { cabinetBackingGuideLines, cabinetBackingReference, cabinetBackingScope, cabinetBackingTitle, cabinetBackingWalls } from "./cabinetBacking";
import { cabinetScrewReference } from "./cabinetScrewReach";
import { furnitureBraceGuideLines, furnitureBracePosts, furnitureBraceReference, furnitureBraceScope, furnitureBraceTitle } from "./furnitureBrace";
import { scribeFillerGuideLines, scribeFillerTitle, scribeInstallation, scribeScope, scribeSidePanels } from "./scribeFiller";
import { openingCutoutGuideLines, openingCutoutInstructions, openingCutoutReference, openingCutoutTitle } from "./openingCutouts";
import { canEditThroughOpenings } from "./throughOpeningCuts";
import { ToolsPanel } from "./ToolsPanel";
import { OwnedToolsSettings } from "./OwnedToolsSettings";
import { GuideConnectionSchedule, type ConnectionReviewScope } from "./GuideConnections";
import { FittedStockPanel } from "./FittedStockPanel";
import { commitFittedStock, type FittedFaceRef, type FittedStockPreview } from "./fittedStock";
import { pickRenderedFittedStockFace } from "./fittedStockPicking";
import { assemblyPartForOffcut } from "./sceneVisibility";
import { GuidePlacementEditor } from "./GuidePlacementEditor";
import { copySavedRevision } from "./recoverSavedRevision";
import { planBoardCutGroups, planDedicatedBoardCuts, recordStockCutLayouts, saveTubeCutLoss } from "./recordStockCutLayout";
import { GuidePartLabels, PrintAssemblyPartLabels } from "./GuidePartLabels";
import { assemblyPartLabels, type AssemblyPartLabel } from "./assemblyPartLabels";
import { ConnectionReviewPanel } from "./ConnectionReviewPanel";
import { previewGreenhouseRailFit, type GreenhouseRailFit } from "./greenhouseBaseConnections";
import { EaveBlockPanel } from "./EaveBlockPanel";
import type { EaveFitPreview } from "./eaveStockFit";
import { BanquetteConstructionAppendix } from "./BanquetteConstructionReview";
import { connectionCoverage, type ConnectionIntent } from "./connectionCoverage";
import { LidHingesPanel } from "./LidHingesPanel";
import { MotionPanel } from "./MotionPanel";
import { RemovalMotionPanel } from "./RemovalMotionPanel";
import { clearBearingRemovalPath, saveBearingRemovalPath } from "./recordedRemoval";
import { doorDrawerOrderSetup, independentlyMovingContact, inspectMotionApproach, inspectMotionStop, motionDirectionLimit, motionDistance, motionReviewLines, motionReviewTravel, motionTestFindings, projectMotionReviews, runMotionTest, shorterMotionTrial, type MotionPreview, type MotionTestSelection } from "./mechanismMotion";
import { heldInteractionTest } from "./motionInteractionAudit";
import { everbiltLatch, greenhouseLatchGuideLines } from "./greenhouseLatch";
import { greenhouseDoorStopGuideLines } from "./greenhouseDoorStops";
import { greenhouseDoorSealGuideLines } from "./greenhouseDoorSeal";
import { doorSeal } from "./greenhouseDoorSealReference";
import { LidMotionPanel } from "./LidMotionPanel";
import { AttachmentsPanel } from "./AttachmentsPanel";
import { RestraintsPanel } from "./RestraintsPanel";
import { FastenersPanel } from "./FastenersPanel";
import { ConnectorsPanel } from "./ConnectorsPanel";
import { retainConnectorLabelHistory, type ConnectorReview } from "./connectors";
import { connectorPurchaseSummary } from "./connectorPurchases";
import { connectorGuideText } from "./connectorGuide";
import { connectorScheduleCsv } from "./connectorCsv";
import { PricingSummary } from "./PricingSummary";
import { addMissingFastenerPacks } from "./fastenerPurchases";
import { fastenerGuideText } from "./fastenerGuide";
import { fastenerScheduleCsv } from "./fastenerCsv";
import { hingeScheduleCsv } from "./hingeCsv";
import { connectionCoverageCsv } from "./connectionCsv";
import { ConnectionSummary } from "./ConnectionSummary";
import { reviewDriverAccess, type DriverAccessLocation } from "./fastenerAccess";
import type { FastenerLayoutMarkerPreview, FastenerSurfaceView } from "./FastenerMarkers";
import { hingeGuideText } from "./hingeGuide";
import { fastenerReviews, retainFastenerLabelHistory } from "./fastenings";
import { retainHingeLabelHistory } from "./hingeHistory";
import { pickFastenerSurface } from "./fastenerPicking";
import { restraintGuideText } from "./restraintGuide";
import {
  restraintPurchaseSummary,
  addMissingRestraintKits,
} from "./restraintPurchases";
import { attachmentGuideText } from "./attachmentGuide";
import {
  ensurePartLabels,
  partLabel,
  retainPartLabelHistory,
} from "./partLabels";
import { attachmentScheduleCsv } from "./attachmentCsv";
import {
  attachmentPurchaseSummaries,
  addMissingAttachmentPinPacks,
} from "./attachmentPurchases";
import {
  CURRENT_DRAFT_KEY as DRAFT_KEY,
  PREVIOUS_DRAFT_KEY,
  readInitialBrowserDrafts,
  writeBrowserDraft,
  browserDraftRecoveries,
  type BrowserDraft,
} from "./drafts";
import { SuppliesPanel } from "./SuppliesPanel";
import type { TrimSeamMarker } from "./trimSeamGeometry";
import { TrimSealantPanel } from "./TrimSealantPanel";
import { WoodGluePanel } from "./WoodGluePanel";
import { PrintWoodGlueFaces } from "./WoodGlueFacesPanel";
import type { GlueFaceMarker } from "./woodGlueFaces";
import { PrintSunliteProfiles, SunliteProfilePanel } from "./SunliteProfilePanel";
import { reviewSunliteProfiles } from "./sunliteProfiles";
import { SunliteTakeoffPanel } from "./SunliteTakeoffPanel";
import { PrintSunliteTape, SunliteTapePanel } from "./SunliteTapePanel";
import { EdgeBandingPanel, PrintEdgeBanding } from "./EdgeBandingPanel";
import { isBandingPanel, reviewEdgeBanding, type BandingEdge } from "./edgeBanding";
import { reviewSunliteTape } from "./sunliteTapePlan";
import { PrintSunliteThermal, SunliteThermalPanel } from "./SunliteThermalPanel";
import { sunliteThermalReview } from "./sunliteThermal";
import { ProjectCodePanel, ProjectCodeRows } from "./ProjectCodePanel";
import { dryerExhaustGuideLines } from "./dryerExhaust";
import { shingleRoofGuideLines } from "./shingleRoof";
import { reviewProjectCode } from "./projectCode";
import { ventLayoutGuideLines } from "./plumbingVentLayout";
import { CaseworkTipUpPanel } from "./CaseworkTipUpPanel";
import { DrawerBalancePanel } from "./DrawerBalancePanel";
import { drawerBalanceCabinets, drawerBalanceGuideLines, drawerBalanceReference, drawerBalanceScope, drawerBalanceTitle } from "./drawerBalance";
import { caseworkTipUpGuideLines } from "./caseworkTipUp";
import { InstallationRoutePanel } from "./InstallationRoutePanel";
import { installationRouteGuideLines, installationRouteReference } from "./installationRoute";
import { SaunaBenchTravelPanel } from "./SaunaBenchTravelPanel";
import { saunaBenchTravelGuideLines } from "./saunaBenchTravel";
import { SaunaHeaterPanel } from "./SaunaHeaterPanel";
import { SaunaVentilationPanel } from "./SaunaVentilationPanel";
import { saunaVentilationGuideLines, saunaVentilationReview, saunaVentReference, saunaVentScope } from "./saunaVentilation";
import { saunaBenchGuideLines } from "./saunaBenches";
import { cedarbrookBenchInstructions } from "./saunaBenchReference";
import { foilBlankSize, foilReturnText } from "./saunaFoil";
import { saunaCeilingGuideLines } from "./saunaCeilingCoverage";
import { saunaLiningGuideLines, saunaLiningScope, saunaLiningSources, saunaLiningTools } from "./saunaLiningBacking";
import { SaunaLiningPurchasePanel } from "./SaunaLiningPurchasePanel";
import { saunaWallCoverageScope, saunaWallGuideLines } from "./saunaWallCoverage";
import { orientedStockSize, stockAxes } from "./stockAxes";
import { purchaseUnitLabel } from "./purchaseUnits";
import { addMissingSaunaHeaters, saunaHeaterGuideLines, saunaHeaterGuideSources, saunaHeaterPurchases, saunaHeaterReview, saunaHeaterScope } from "./saunaHeaters";
import { harviaKit } from "./saunaHeaterReference";
import { RodFitsPanel } from "./RodFitsPanel";
import { addMissingEverbiltRodBrackets, addMissingRodSockets, everbiltRodBracketPurchases, rodBracketPurchases, rodFitGuideLines, rodFlangePurchases, rodSocketPurchases } from "./rodFits";
import { addEstimatedSunlitePurchases, sunliteTakeoff } from "./sunliteTakeoff";
import { reviewSunliteRoofBacking, roofBackingGuideLines, roofBackingScope, roofBackingSummary, sunliteRoofDetail } from "./sunliteRoofBacking";
import { isHorizontalPanel, panelBearingGuideLines, panelBearingScope, panelFloorBearing, reviewPanelBearing } from "./panelBearing";
import { PanelSupportBlockFields } from "./PanelSupportBlockFields";
import { RoofDeckBlockingPanel } from "./RoofDeckBlockingPanel";
import { previewRoofDeckBlockingPlan, type RoofDeckBlockingPreview } from "./roofDeckBlocking";
import { stationarySupportStops, type PanelSupportBlockPreview } from "./panelSupportBlock";
import { beamSource, shelfSagGuideLines, shelfSagScope, stiffnessSource } from "./shelfSag";
import { ShelfSagPanel } from "./ShelfSagPanel";
import { shelfDividerGuideLines, shelfDividerReference, type ShelfDividerPreview } from "./shelfDivider";
import { WoodSupportPanel } from "./WoodSupportPanel";
import { GravityBearingPanel } from "./GravityBearingPanel";
import { bearingUpliftScope } from "./bearingUplift";
import { twoSeatBearingScope, twoSeatBearingSource } from "./twoSeatBearing";
import { bearingMemberScope, bearingMemberSource } from "./bearingMemberDesign";
import { seatRestraintScope, seatRestraintSource } from "./bearingSeatRestraint";
import { hasSeatAttachmentScrews } from "./bearingBlockAttachment";
import { elasticFastenerGroupScope, elasticFastenerGroupSource } from "./elasticFastenerGroup";
import { beamLateralStabilityScope, beamLateralStabilitySource } from "./beamLateralStability";
import { sdwsStrengthReport } from "./sdwsFramingReference";
import { bearingTransferScope, bearingTransferSource, gravityBearingFindingId, gravityBearingGuideLines, gravityBearingScope, gravityBearingSource, saveGravityBearing } from "./gravityBearing";
import { woodBearingPressureScope, woodBearingPressureSource } from "./woodBearingPressure";
import { bearingConnectionGuideLines, bearingConnections, bearingConnectionScope, fittedSupportBlockJoints } from "./bearingConnections";
import { clearBearingDecision, saveBearingDecision } from "./bearingDecisions";
import { reviewWoodSupport, woodSupportBreaks, woodSupportGuideLines, woodSupportScope, woodSupportTrace } from "./woodSupport";
import { rafterBearingGuideLines, rafterBearingScope, reviewGreenhouseRafterBearing } from "./greenhouseRafterBearing";
import { greenhouseAttachmentScope, greenhouseRoofAttachmentLines, greenhouseRoofAttachments } from "./greenhouseRoofAttachments";
import { greenhouseBaseConnections, greenhouseBaseGuideLines, greenhouseBaseScope } from "./greenhouseBaseConnections";
import { floorBaseConnections, floorBaseConnectionGuideLines, floorBaseConnectionScope } from "./floorBaseConnections";
import { floorHangerGuideLines, saveFloorHangerCapacity, saveFloorHangerPlan } from "./floorHangerPlans";
import { floorHangerReport, floorHangerScope } from "./floorHangerReference";
import { supplyRows, formatSupplyContent } from "./supplies";
import { shoppingOfferForMaterial } from "./retailerCatalog";
import { CatalogReferences } from "./CatalogReferences";
import { HomeDepotStoreChooser } from "./HomeDepotStoreChooser";
import { homeDepotProjectReferences, homeDepotReferenceKey, type HomeDepotProjectReference } from "./homeDepotCatalogSchema";
import BuildStudies from "./BuildStudies";
import { ProjectIdeas } from "./ProjectIdeas";
import type { ProjectIdeaTool } from "./homeProjectCatalog";
import type { BuildFixtureId } from "./buildFixtures";
import { SheetLayouts, sheetPlansMarkdown } from "./SheetLayouts";
import { PrintStockCutSequences, StockCutSequenceList, WoodStockKerf } from "./StockCutSequenceList";
import { StepStockPanel } from "./StepStockPanel";
import { stockPreparationByStep } from "./stepStockPreparation";
import { OffcutCutOrder } from "./OffcutCutOrder";
import { PrintStockCutOrders } from "./PlannedStockCutOrder";
import { completeOffcutCut, offcutCutRows, unavailableOffcutLines } from "./offcutCutGuide";
import { offcutAvailability } from "./offcutAvailability";
import { stockCutSequences, type StockCutLayout } from "./stockCutSequence";
import { PartStockPlan } from "./PartStockPlan";
import { StockGroupComparison } from "./StockGroupComparison";
import { assignPartStockOffcut, partOffcutOptions, previewGroupStockReplacement, previewPartStockReplacement } from "./partStockReplacement";
import { CutStockLayout } from "./CutStockLayoutView";
import { completeStockCutSource, plannedStockCutOrders, recordedStockCutOrderView } from "./plannedCutSources";
import { cutStockLayoutMarkdown } from "./cutStockLayout";
import { formatCoverageArea } from "./depthCoverage";
import { fieldTreatmentGeometry } from "./treatedWood";
import "./CutStockLayout.css";
import { cutInstructions, cutInstructionsText } from "./cutInstructions";
import { pieceThroughOpenings, throughOpeningProblem } from "./throughOpenings";
import { guideStepsForTools, toolGuideMarkdown, selectedToolsForProject } from "./toolGuide";
import { toolChecklist } from "./tools";
import { readWorkshopTools, saveWorkshopTools, toolOnHand, workshopToolsKey, type WorkshopTools } from "./workshopTools";
import { retailerName } from "./retailers";
import {
  measureBetween,
  formatMeasurement,
  formatPreciseInches,
  formatStockLength,
} from "./measurement";
import { SavedDimensions } from "./SavedDimensions";
import { canLinkDimensionPoint, resolveWorkspaceDimension, workspaceDimensionForCut, workspaceDimensionSummary, workspaceDimensionsScope, workspaceDimensionsTitle } from "./workspaceDimensions";
import { generateBuildGuide, guideIsCurrent } from "./guide";
import {
  SAVED_PROJECT_NOTES_CONTEXT,
  SAVED_PROJECT_NOTES_TITLE,
} from "./projectNotes";
import { snapPlacement, snapSurfacePoint, surfacePlacement } from "./editing";
import { createWoodSlide, placeWood, previewPartElevation, separateWood, woodSlideStopLabel, type PartElevationPreview } from "./placement";
import { createSectionWoodSlide, type SectionTranslationPreview } from "./sectionTranslation";
import { copyObjects, pasteObjects, type ObjectClipboard } from "./editorClipboard";
import { MaterialLibrary } from "./MaterialLibrary";
import { boardPlacementPositions, MaterialPlacement, type BoardPlacement, type MaterialOrientation } from "./MaterialPlacement";
import { previewBoardAlongDimension } from "./dimensionBoardPlacement";
import { maxRepeatedBoards } from "./repeatedBoardCuts";
import { BoardCutListReview } from "./BoardCutListReview";
import type { BoardCutPlan } from "./mixedBoardCuts";
import { groupedMaterials, lumberCutGroups, materialStockDisplayName, materialPlacementName, materialPlacementOptions, type MaterialGroup } from "./materialGroups";
import { CutPool } from "./CutPool";
import { MeasuredOffcutForm } from "./MeasuredOffcutForm";
import { PanelOffcutForm } from "./PanelOffcutForm";
import { UsableOffcutForm } from "./UsableOffcutForm";
import { OffcutSplitForm } from "./OffcutSplitForm";
import type { OffcutSplitPreset } from "./offcutSplit";
import { addMeasuredOffcut } from "./measuredOffcuts";
import { assignOffcutToPart, boardBlankAtLength } from "./offcutAssignment";
import { OffcutReleaseReview, type OffcutReleasePreview } from "./OffcutReleaseReview";
import { planOffcutRelease, type UncutStockRelease } from "./offcutReleasePlan";
import { OffcutReuseReview } from "./OffcutReuseReview";
import { planOffcutReuse, type OffcutReusePlan } from "./offcutReusePlan";
import { isDrywall } from "./drywallReference";
import { ObjectMovement } from "./ObjectMovement";
import { PartFacePlacement } from "./PartFacePlacement";
import { canPlaceWoodFace, type WoodFacePlacement } from "./facePlacement";
import { InventoryForm } from "./InventoryForm";
import { HomeDepotHandoff } from "./HomeDepotHandoff";
import { recordHomeDepotPickup } from "./homeDepotInStore";
import { recordHomeDepotCatalogPickup, recordHomeDepotStoreSnapshots } from "./homeDepotStoreSnapshots";
import { mergeStoreSnapshots, recordMaterialObservation, storeSnapshotFile } from "./storeSnapshotFiles";
import { nextStoreCheckChange } from "./storeSnapshotTime";
import { addHomeDepotPurchaseNeed } from "./handoffPurchases";
import { SectionPartPicker, SectionsPanel } from "./SectionsPanel";
import type { SeatLidTestStart } from "./seatLidMotions";
import type { LidPreview } from "./lidMotion";
import { inspectLidTravel, lidTravelPose, projectLidTravelChecks, type LidTravelInspection } from "./lidTravelFindings";
import {
  createSection,
  looseSectionParts,
  reconcileSections,
  previewSectionCommand,
  sectionContext,
  movingSectionIds,
  transformSection,
  snapSectionOrigin,
  ungroupSection,
} from "./sections";
import { composeRotation, rotate } from "./spatial";
import {
  addMaterial,
  bom,
  bounds,
  connect,
  distance,
  driverAccessFindings,
  guideMarkdown,
  inspectCutStock,
  pieceCutKerf,
  parseDxf,
  parseInventory,
  recordChanges,
  projectPricingCoverage,
  shoppingCsv,
  validate,
} from "./engine";
import { setCutSourceOnHand } from "./cutStock";
import {
  applyCommand,
  blank,
  catalog,
  commandSchema,
  format,
  isBatt,
  material,
  projectSchema,
  step,
  uid,
  type SectionCommand,
  type Command,
  type MaterialId,
  type Piece,
  type Project,
  type V3,
  type WorkspaceDimension,
  type WorkspaceDimensionAnchor,
} from "./model";
type Modal =
  | "drawer-cabinet"
  | "drawer-balance"
  | "cabinet-doors"
  | "wall-drywall"
  | "wall-siding"
  | "door-casing"
  | "trim-kits"
  | "scribe-filler"
  | "cabinet-backing"
  | "furniture-brace"
  | "door-hardware"
  | "floor-door-stop"
  | "casing-seal"
  | "zone"
  | "cut"
  | "part-stock"
  | "place-material"
  | "measured-offcut"
  | "panel-offcut"
  | "offcut-split"
  | "offcut-cut-order"
  | "usable-offcut"
  | "offcut-reuse"
  | "board-cut-list"
  | "offcut-release"
  | "catalog"
  | "studies"
  | "project-ideas"
  | "handoff"
  | "shopping-checklist"
  | "start-measured-shelf"
  | "shelf-dimensions"
  | "painting"
  | "inventory"
  | "projects"
  | "settings"
  | "owned-tools"
  | "import"
  | "drawing"
  | "doorway"
  | "wall-water"
  | "water-fitting"
  | "water-pressure"
  | "water-stop"
  | "plumbing-rough-in"
  | "sink-drain"
  | "subfloor-support"
  | "bottom-plate-seal"
  | "top-plate-seal"
  | "drywall-bottom-plate-seal"
  | "rim-air-seal"
  | "roof-valley"
  | "floor-register"
  | "round-duct"
  | "hvac-layout"
  | "round-duct-elbow"
  | "round-duct-seal"
  | "roof-vent-flashing"
  | "water-support"
  | "assistant"
  | "base"
  | "step"
  | "help"
  | null;
type Summary = {
  id: string;
  name: string;
  updatedAt: string;
  pieces: number;
  revision: number;
  loadError?: string;
  originalAvailable?: boolean;
  earlierRevisions?: number[];
};

function EarlierProjectSaves({ project, onOpen }: {
  project: Summary;
  onOpen: (revision: number) => void;
}) {
  if (!project.earlierRevisions?.length) return null;
  return (
    <details className="project-earlier-saves" data-earlier-saves-for={project.id}>
      <summary>Earlier saves · {project.earlierRevisions.length}</summary>
      <ul>
        {project.earlierRevisions.map((revision) => (
          <li key={revision}>
            <button className="text-button" type="button"
              aria-label={`Open revision ${revision} of ${project.name} as a copy`}
              onClick={() => onOpen(revision)}>
              Open revision {revision} as a copy
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}
const money = (n: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  }).format(n);
type WorkshopChatDraft = { source: Project; threadId: string; value: WorkshopProposal };

function draftWorkspace(project: Project, draft?: BrowserDraft | null) {
  const view = draft?.view;
  const threadId = view?.threadId === null ? null :
    project.workspaceChats?.find(({ id }) => id === view?.threadId)?.id ?? project.workspaceChats?.at(-1)?.id ?? null;
  const selectedSectionId = project.sections.find(({ id }) => id === view?.selectedSectionId)?.id ?? null;
  const selectedPartIds = (view?.selectedPartIds ?? []).filter((id) => project.pieces.some((piece) => piece.id === id));
  let chatDraft: WorkshopChatDraft | undefined;
  if (draft?.proposal) {
    try {
      const { threadId, value } = draft.proposal;
      chatDraft = { source: project, threadId, value: restoreWorkshopProposal(project, value) };
    } catch {
      // A preview that can't be checked with this build never replaces the draft.
    }
  }
  const previewPartIds = (view?.previewPartIds ?? []).filter((id) => chatDraft?.value.project.pieces.some((piece) => piece.id === id));
  return { threadId, selectedSectionId, selectedPartIds, previewPartIds, chatDraft, showModelMeasurements: view?.showModelMeasurements ?? false };
}
function initial() {
  let drafts: ReturnType<typeof readInitialBrowserDrafts> = {
    resume: null,
    previous: null,
  };
  try {
    drafts = readInitialBrowserDrafts(localStorage);
  } catch {
    /* Storage may be disabled by the browser. */
  }
  const project = drafts.resume?.project ?? blank();
  return { ...drafts, ...draftWorkspace(project, drafts.resume), project, revision: drafts.resume?.revision ?? 0 };
}
function recoverableDrafts() {
  try {
    return browserDraftRecoveries(localStorage);
  } catch {
    return [];
  }
}
async function api(url: string, options?: RequestInit) {
  const response = await workshopRequest(url, options);
  const data = await response.json();
  if (!response.ok) throw Error(data.error || "Request failed");
  return data;
}
function download(name: string, body: string | Blob, type: string) {
  const url = URL.createObjectURL(body instanceof Blob ? body : new Blob([body], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function Num({
  label,
  value,
  onChange,
  min = -12000,
  max = 12000,
  unit = "in",
  disabled = false,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  unit?: string;
  disabled?: boolean;
}) {
  const numberText=(n:number)=>String(Number(n.toFixed(8)));
  const [draft, setDraft] = useState(numberText(value));
  const edited = useRef(false);
  useEffect(() => {setDraft(numberText(value));edited.current=false;}, [value]);
  const commit = () => {
    if(!edited.current)return;
    edited.current=false;
    const n = Number(draft);
    if (draft.trim() && Number.isFinite(n) && n >= min && n <= max) {
      if (n !== value) onChange(n);
    }
    setDraft(numberText(value));
  };
  return (
    <label className="number-field">
      <span>{label}</span>
      <div>
        <input
          aria-label={label}
          type="number"
          disabled={disabled}
          step="0.125"
          min={min}
          max={max}
          value={draft}
          onChange={(e) => {edited.current=true;setDraft(e.target.value);}}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
        />
        <small>{unit}</small>
      </div>
    </label>
  );
}
function ZipInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <input
      aria-label="Store ZIP"
      inputMode="numeric"
      value={draft}
      maxLength={5}
      onChange={(e) => setDraft(e.target.value.replace(/\D/g, ""))}
      onBlur={() => {
        if (/^\d{5}$/.test(draft)) {
          if (draft !== value) onChange(draft);
        } else setDraft(value);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
    />
  );
}
class SceneBoundary extends Component<
  { children: ReactNode; fallback?: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback ?? (
      <div className="empty">
        <Cuboid size={40} />
        <h3>3D rendering is unavailable</h3>
        <p>
          Enable WebGL or try another browser. Your plan and exports remain
          available.
        </p>
        <button onClick={() => this.setState({ failed: false })}>
          Try again
        </button>
      </div>
    ) : (
      this.props.children
    );
  }
}
type WorkshopPanel = "adu" | "rough-in" | "prep" | "part" | "checks" | "materials" | "step" | "sections" | "tools" | "attachments" | "restraints" | "fasteners" | "connections" | "hinges" | "connectors" | "fit-stock" | "motion" | "lid-travel" | "site-clearances" | "opening-flashing";
export function App() {
  const [boot] = useState(initial);
  const draftTouched = useRef(!!boot.resume);
  const latestBrowserDraft = useRef<BrowserDraft | null>(null);
  const pendingBrowserWrite = useRef(false);
  const [previousDraft, setPreviousDraft] = useState(boot.previous);
  const [draftRecoveries, setDraftRecoveries] = useState(recoverableDrafts);
  const [project, setProject] = useState<Project>(boot.project);
  const [ownedTools, setOwnedTools] = useState(readWorkshopTools);
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === workshopToolsKey || event.key === null) setOwnedTools(readWorkshopTools());
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  const inspectorFocus = useInspectorFocus(project.id);
  const inspectorLauncher = useRef<HTMLButtonElement>(null);
  const enterDockedInspector = useRef(false);
  const enterEmptyChat = useRef(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [studyId, setStudyId] = useState<BuildFixtureId>("storage-banquette");
  const [chatStarter, setChatStarter] = useState<{ text: string }>();
  const [chatOpen, setChatOpen] = useState(() => window.innerWidth >= 940);
  const [detailsOpen, setDetailsOpen] = useState(() => window.innerWidth >= 940);
  const projectHeading = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const heading = projectHeading.current;
    const shell = heading?.closest<HTMLElement>(".app-shell");
    if (!heading || !shell) return;
    const size = () => shell.style.setProperty("--project-heading-height", `${heading.offsetHeight}px`);
    const observer = new ResizeObserver(size);
    size();
    observer.observe(heading);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 939px)");
    const compact = (event: MediaQueryListEvent) => {
      if (event.matches) setDetailsOpen(false);
    };
    media.addEventListener("change", compact);
    return () => media.removeEventListener("change", compact);
  }, []);
  const [bottomOpen, setBottomOpen] = useState(() => window.innerWidth > 720);
  const [focusWorkspace, setFocusWorkspace] = useState(false);
  useLayoutEffect(() => {
    if (!enterEmptyChat.current || !chatOpen || focusWorkspace) return;
    enterEmptyChat.current = false;
    document.querySelector<HTMLTextAreaElement>("#workshop-chat textarea")?.focus({ preventScroll: true });
  }, [chatOpen, focusWorkspace]);
  useLayoutEffect(() => {
    if (!enterDockedInspector.current || !detailsOpen || focusWorkspace) return;
    enterDockedInspector.current = false;
    const aside = inspectorFocus.inspectorRef.current;
    const tab = aside?.querySelector<HTMLButtonElement>('.inspector-tabs [aria-pressed="true"]');
    (tab ?? aside)?.focus({ preventScroll: true });
  }, [detailsOpen, focusWorkspace, inspectorFocus.inspectorRef]);
  const [bookletOpen, setBookletOpen] = useState<boolean | "cut-list">(false);
  const [timelineLaunch, setTimelineLaunch] = useState<{ stepId?: string; partId?: string; returnToBooklet: boolean } | null>(null);
  const [designTestsOpen, setDesignTestsOpen] = useState(false);
  const [threadId, setThreadId] = useState<string | null>(boot.threadId);
  const [pendingChat, setPendingChat] = useState<SavedWorkshopChat | null>(null);
  const [chatDraft, setChatDraft] = useState<WorkshopChatDraft | undefined>(boot.chatDraft);
  const [chatAnswer, setChatAnswer] = useState<{ threadId: string; value: WorkshopAnswer }>();
  const [footingTrial, setFootingTrial] = useState<{ nonce: string; trial: FloorFootingTrial }>();
  const [anchorTrial, setAnchorTrial] = useState<{ nonce: string; trial: Cpt44AnchorTrial }>();
  const [postWindDrafts, setPostWindDrafts] = useState<FloorPostWindDraft[]>([]);
  const [chatTarget, setChatTarget] = useState<WorkshopTarget>();
  const [draftPicked, setDraftPicked] = useState<string[]>(boot.previewPartIds);
  const activeChatDraft = chatDraft?.threadId === threadId ? chatDraft : undefined;
  const shownProposal = activeChatDraft && sameWorkshopSource(activeChatDraft.source, project) ? activeChatDraft.value : undefined;
  const [chatPicked, setChatPicked] = useState<string[]>(boot.selectedPartIds);
  const [showModelMeasurements, setShowModelMeasurements] = useState(boot.showModelMeasurements);
  const chatRequest = useRef<AbortController | null>(null);
  useEffect(() => {
    if (!libraryOpen) return;
    const onPointer = (event: PointerEvent) => {
      if (document.querySelector("dialog:modal")) return;
      if (event.target instanceof Element && !event.target.closest("#workshop-library, .workshop-add"))
        setLibraryOpen(false);
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || document.querySelector("dialog:modal")) return;
      event.preventDefault();
      setLibraryOpen(false);
      document.querySelector<HTMLElement>(".workshop-add")?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onEscape);
    };
  }, [libraryOpen]);
  const [connectorDraftDirty, setConnectorDraftDirty] = useState(false);
  const connectorDraftDirtyRef = useRef(false);
  const onConnectorDirtyChange = useCallback((dirty:boolean) => { connectorDraftDirtyRef.current = dirty; setConnectorDraftDirty(dirty); }, []);
  const [fittedDraftDirty, setFittedDraftDirty] = useState(false);
  const fittedDraftDirtyRef = useRef(false);
  const onFittedDirtyChange = useCallback((dirty:boolean) => { fittedDraftDirtyRef.current = dirty; setFittedDraftDirty(dirty); }, []);
  const current = useRef(project);
  current.current = project;
  const earlierSaveRequest = useRef<AbortController | null>(null);
  const revision = useRef(boot.revision),
    undoStack = useRef<Project[]>([]),
    redoStack = useRef<Project[]>([]);
  const [, force] = useState(0);
  const objectClipboard = useRef<ObjectClipboard | null>(null);
  const [hasObjectClipboard, setHasObjectClipboard] = useState(false);
  const [moveIncrement, setMoveIncrement] = useState(1);
  const [shownSaunaHeaterId, setShownSaunaHeaterId] = useState<string | null>(null);
  const [shownSaunaVentilationId, setShownSaunaVentilationId] = useState<string | null>(null);
  const [shownProfileRunId, setShownProfileRunId] = useState<string | null>(null);
  const [reviewStockId, setReviewStockId] = useState<MaterialId | null>(null);
  const [reviewFinishPanel, setReviewFinishPanel] = useState<"sunlite-tape-plan" | "edge-banding-plan" | null>(null);
  const [glueFaceMark, setGlueFaceMark] = useState<{ project: Project; marker: GlueFaceMarker } | null>(null);
  const [glueReview, setGlueReview] = useState<{ projectId: string; jointId: string; nonce: number } | null>(null);
  const [bandingMark, setBandingMark] = useState<{ project: Project; edge: BandingEdge } | null>(null);
  const [offcutReuseReview, setOffcutReuseReview] = useState<{ plan: OffcutReusePlan; offcutId?: string; onHandOnly?: true } | null>(null);
  const [boardCutDraft, setBoardCutDraft] = useState<{
    source: Project; next: Project; name: string; plan: BoardCutPlan; parts: Piece[];
  } | null>(null);
  const [offcutReleasePreview, setOffcutReleasePreview] = useState<OffcutReleasePreview | null>(null);
  const [returnToPreparation, setReturnToPreparation] = useState(false);
  const [sunliteMountPanelId, setSunliteMountPanelId] = useState("");
  const [shownDrawerMountId, setShownDrawerMountId] = useState<string | null>(null);
  const [shownLatchId, setShownLatchId] = useState<string | null>(null);
  const [shownRodSupportId, setShownRodSupportId] = useState<string | null>(null);
  const [shownFoundationId, setShownFoundationId] = useState<string | null>(null);
  const [shownTrimSeam, setShownTrimSeam] = useState<{ project: Project; pair: string; marker: TrimSeamMarker } | null>(null);
  const [shownPipeSeal, setShownPipeSeal] = useState<{ project: Project; marker: TrimSeamMarker } | null>(null);
  const [pipeAirSealFocus, setPipeAirSealFocus] = useState<{ projectId: string; planId?: string; nonce: number }>();
  const [shownCountertopSeam, setShownCountertopSeam] = useState<{ project: Project; marker: TrimSeamMarker } | null>(null);
  const [countertopSealFocus, setCountertopSealFocus] = useState<{ projectId: string; planId?: string; topId?: string; nonce: number }>();
  const [subfloorBlockDraft, setSubfloorBlockDraft] = useState<{ project: Project; fit: SubfloorBlockingPreview } | null>(null);
  const [shownSubfloor, setShownSubfloor] = useState<{ projectId: string; panelId: string; view: "support" | "adhesive" | "joists" | "joint" | SubfloorNailSchedule; joists?: SubfloorJoistSpanInput | null; jointKey?: string } | null>(null);
  const [subfloorTarget, setSubfloorTarget] = useState<string>();
  const [subfloorSeatTarget, setSubfloorSeatTarget] = useState<string>();
  const [subfloorDesignTarget, setSubfloorDesignTarget] = useState<string>();
  const [bearingWallTarget, setBearingWallTarget] = useState<{ id?: string; nonce: number }>({ nonce: 0 });
  const [guardPostTarget, setGuardPostTarget] = useState<{ id?: string; nonce: number }>({ nonce: 0 });
  const [guardBayTarget, setGuardBayTarget] = useState<{ id?: string; nonce: number }>({ nonce: 0 });
  const [deckStairTarget, setDeckStairTarget] = useState<{ upperId?: string; lowerId?: string; risers?: number; widthIn?: number; nonce: number }>({ nonce: 0 });
  const [stairLandingTarget, setStairLandingTarget] = useState<{ upperId?: string; landingId?: string; lowerId?: string; nonce: number }>({ nonce: 0 });
  const [subfloorRestraintTarget, setSubfloorRestraintTarget] = useState<string>();
  const [shownPlateSeal, setShownPlateSeal] = useState<{ projectId: string; id: string; drywallFace?: DrywallPlateFace } | null>(null);
  const [bottomPlateTarget, setBottomPlateTarget] = useState<string>();
  const [topPlateTarget, setTopPlateTarget] = useState<string>();
  const [shownSillGasketId, setShownSillGasketId] = useState<string | null>(null);
  const [sillGasketFocus, setSillGasketFocus] = useState<{ projectId: string; partId?: string; nonce: number }>();
  const [shownRimSeal, setShownRimSeal] = useState<{ projectId: string; key: string }>();
  const [shownRoofValley, setShownRoofValley] = useState<{ projectId: string; id: string }>();
  const [floorRegisterDraft, setFloorRegisterDraft] = useState<FloorRegisterPreview>();
  const [hvacPreview, setHvacPreview] = useState<{ source: Project; records: HvacRoughInRecord[]; focus?: string }>();
  const [shownHvac, setShownHvac] = useState<{ projectId: string; focus?: string }>();
  const [roundDuctDraft, setRoundDuctDraft] = useState<ReturnType<typeof previewRoundDuct>>();
  const [shownRoundDuct, setShownRoundDuct] = useState<{ projectId: string; id: string }>();
  const [ductElbowDraft, setDuctElbowDraft] = useState<ReturnType<typeof previewRoundDuctElbow>>();
  const [shownDuctElbow, setShownDuctElbow] = useState<{ projectId: string; id: string }>();
  const [shownFloorRegister, setShownFloorRegister] = useState<{ projectId: string; id: string }>();
  const [shownRoofVent, setShownRoofVent] = useState<{ projectId: string; id: string }>();
  const [rimSealTarget, setRimSealTarget] = useState<{ sectionId?: string; side?: RimSide }>();
  const [openingFlashingTarget, setOpeningFlashingTarget] = useState<{ projectId: string; sillId?: string } | null>(null);
  const [openingFlashingPreview, setOpeningFlashingPreview] = useState<{ project: Project; value: OpeningFlashingPreview } | null>(null);
  const [shownSiteClearanceId, setShownSiteClearanceId] = useState<string | null>(null);
  const [ventDatumProjectId, setVentDatumProjectId] = useState<string | null>(null);
  const [dryerDuctProjectId, setDryerDuctProjectId] = useState<string | null>(null);
  const [siteReturnPanel, setSiteReturnPanel] = useState<"checks" | "sections" | "motion" | "connections">("checks");
  const [shownAreaFinding, setShownAreaFinding] = useState<{ project: Project; id: string } | null>(null);
  const [shownFieldTreatment, setShownFieldTreatment] = useState<{ projectId: string; pieceId: string } | null>(null);
  const [supportBlockDraft, setSupportBlockDraft] = useState<{ project: Project; fit: PanelSupportBlockPreview } | null>(null);
  const [roofDeckBlockDraft, setRoofDeckBlockDraft] = useState<{ project: Project; fit: RoofDeckBlockingPreview } | null>(null);
  const [eaveBlockDraft, setEaveBlockDraft] = useState<{ project: Project; fit: EaveFitPreview } | null>(null);
  const [shelfDividerDraft, setShelfDividerDraft] = useState<{ project: Project; fit: ShelfDividerPreview } | null>(null);
  const [shelfSagFocus, setShelfSagFocus] = useState<string>();
  const [baseRailDraft, setBaseRailDraft] = useState<{
    project: Project; entryId: string; sideId: string; fit: GreenhouseRailFit;
  } | null>(null);
  const [guidePartFocus, setGuidePartFocus] = useState<{
    project: Project; row: AssemblyPartLabel; isolated: boolean;
  } | null>(null);
  const [stockPlanPartId, setStockPlanPartId] = useState<string | null>(null);
  const [stockPlanOffcutId, setStockPlanOffcutId] = useState<string>();
  const [labelPrint, setLabelPrint] = useState<{ title: string; labels: AssemblyPartLabel[] } | null>(null);
  const [bookletPrint, setBookletPrint] = useState<Project | null>(null);
  const [printingGuide, setPrintingGuide] = useState(false);
  const hasOpeningLid = project.sections.some(({ recipe }) => recipe?.openingLid);
  useEffect(() => {
    if (labelPrint || bookletPrint || bookletOpen) return;
    const prepareGuide = () => flushSync(() => setPrintingGuide(true));
    const endPrint = () => setPrintingGuide(false);
    window.addEventListener("beforeprint", prepareGuide);
    window.addEventListener("afterprint", endPrint);
    return () => {
      window.removeEventListener("beforeprint", prepareGuide);
      window.removeEventListener("afterprint", endPrint);
    };
  }, [labelPrint, bookletPrint, bookletOpen]);
  useEffect(() => {
    if (!bookletPrint && !labelPrint) return;
    const reset = () => {
      setBookletPrint(null);
      setLabelPrint(null);
    };
    const frame = requestAnimationFrame(() => window.print());
    window.addEventListener("afterprint", reset);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("afterprint", reset);
    };
  }, [bookletPrint, labelPrint]);
  const objectActions = useRef<{copy?:()=>void;paste?:()=>void;duplicate?:()=>void;nudge?:(direction:number)=>void}>({});
  const [selected, setSelected] = useState<string | null>(boot.selectedPartIds.at(-1) ?? null),
    [mode, setMode] = useState<
      "select" | "move" | "lift" | "rotate" | "screw" | "measure" | "fastener" | "fit-face" | "trace-wall"
    >("select");
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(
    boot.selectedSectionId,
  );
  const [facePlacement, setFacePlacement] = useState<{ project: Project; value: WoodFacePlacement } | null>(null);
  const [partElevation, setPartElevation] = useState<PartElevationPreview | null>(null);
  const [sectionTranslation, setSectionTranslation] = useState<SectionTranslationPreview | null>(null);
  const [supportTraceFocus, setSupportTraceFocus] = useState<{ project: Project; pieceId: string } | null>(null);
  const [gravityBearingFocus, setGravityBearingFocus] = useState<{ projectId: string; pieceId: string; caseName: string; nonce: number }>();
  const [sectionPartPick, setSectionPartPick] = useState<{
    project: Project;
    ids: ReadonlySet<string>;
  } | null>(null);
  const [lidMotionPreview, setLidMotionPreview] = useState<{
    project: Project;
    value: LidPreview;
  } | null>(null);
  const [lidTravelInspection, setLidTravelInspection] = useState<(LidTravelInspection & { project: Project }) | null>(null);
  const [sectionMotionPreview, setSectionMotionPreview] = useState<{ project: Project; value: MotionPreview; target: "bench" | "casework" | "route" | "banding" } | null>(null);
  const [activeDrawerBalance, setActiveDrawerBalance] = useState<string>();
  const [installationRouteFocus, setInstallationRouteFocus] = useState<{ projectId: string; routeId?: string; nonce: number }>();
  const [motionPreview, setMotionPreview] = useState<{ project: Project; value: MotionPreview } | null>(null);
  const [quickMotion, setQuickMotion] = useState<{ project: Project; planId: string; value: MotionPreview; opening: boolean; moving: boolean }>();
  const quickPlayback = useMotionPlayback(project, true);
  const quickMotionPlan = project.motionPlans?.find(({ mechanism, memberIds, label }) =>
    selected && memberIds.includes(selected) && (mechanism.kind === "slide" ? !!mechanism.drawerSlide
      : !!(mechanism.doorway || mechanism.greenhouseDoor || mechanism.saunaDoor ||
        /\bdoor\b/i.test(label) || project.pieces.some(({ id, name }) => id === selected && /\bdoor\b/i.test(name)))));
  const movingPart = quickMotionPlan?.mechanism.kind === "slide" ? "drawer" : "door";
  const cabinetMotions = project.motionPlans?.filter(({ label }) => /^Cabinet \d+\.\d+ · (Door|Drawer)/.test(label)) ?? [];
  const activeQuickMotion = quickMotion?.project === project && quickMotion.planId === quickMotionPlan?.id ? quickMotion : undefined;
  useEffect(() => {
    setQuickMotion(undefined);
    return quickPlayback.cancel;
  }, [project, quickMotionPlan?.id]);

  const [seatLidTestRequest, setSeatLidTestRequest] = useState<(SeatLidTestStart & { projectId: string }) | null>(null);
  const [drawerBoxRequest, setDrawerBoxRequest] = useState<{
    projectId: string;
    panelIds: [string, string];
    spacers?: Extract<BuildQuestionAction, { kind: "drawer-box" }>["spacers"];
    barPull?: boolean;
  } | null>(null);
  const [suggestedCabinetDoors, setSuggestedCabinetDoors] = useState<{ leaves?: CabinetDoorsInput["leaves"]; barPull?: boolean }>();
  const [cabinetPullEdit, setCabinetPullEdit] = useState<{ sectionId: string; inset?: number }>();
  const [initialScribePanel, setInitialScribePanel] = useState<string | null>(null);
  const [backingHeight, setBackingHeight] = useState<number>();
  const [backingFocus, setBackingFocus] = useState<{ wallId: string; planId: string }>();
  const [braceStart, setBraceStart] = useState<{ sectionId?: string; firstId?: string; secondId?: string }>({});
  const [drawerCabinet, setDrawerCabinet] = useState<{ projectId: string; request: DrawerCabinetRequest } | null>(null);
  const [askedDrywall, setAskedDrywall] = useState<{ projectId: string; request: WallDrywallStart }>();
  const [motionTestSelection, setMotionTestSelection] = useState<(MotionTestSelection & { project: Project }) | null>(null);
  const [clearanceRetest, setClearanceRetest] = useState<{
    projectId: string;
    target: { kind: "motion" } & NonNullable<MotionPreview["focusTest"]> | { kind: "lid"; sectionId: string };
  } | null>(null);
  useEffect(() => setClearanceRetest(null), [project.id]);
  const [removalTarget, setRemovalTarget] = useState<{ projectId: string; topId: string; baseId: string } | null>(null);
  const [selectionScope, setSelectionScope] = useState<"part" | "section">(
    boot.selectedSectionId ? "section" : "part",
  );
  const [dimensionDraft, setMeasurement] = useState<{
    a: V3 | null;
    b: V3 | null;
    anchors?: WorkspaceDimension["anchors"];
    followParts?: boolean;
  }>({ a: null, b: null });
  const [activeDimensionId, setActiveDimensionId] = useState<string | null>(null);
  const activeDimension = project.workspaceDimensions?.find(({ id }) => id === activeDimensionId);
  const activeDimensionPoints = useMemo(() => activeDimension && resolveWorkspaceDimension(project, activeDimension),
    [project, activeDimension]);
  const measurement = useMemo(() => dimensionDraft.followParts ? resolveWorkspaceDimension(project, dimensionDraft)
    : { a: dimensionDraft.a, b: dimensionDraft.b, issues: [] }, [project, dimensionDraft]);
  const [wallTrace, setWallTrace] = useState(emptyWallTrace);
  const [outlineTrace, setOutlineTrace] = useState<{ index: number; face: OutlineFace; source: "pdf" | "dxf" } | null>(null);
  useEffect(() => {
    setWallTrace(emptyWallTrace());
    setOutlineTrace(null);
    setMode((previous) => previous === "trace-wall" ? "select" : previous);
  }, [project.id]);
  const readingOutline = mode === "trace-wall" && outlineTrace !== null;
  const pdfPlanLines = useMemo(() => drawingPlanLines(project.drawingReference), [project.drawingReference]);
  const hasDxfLines = project.planLines.length > 0, hasPdfLines = pdfPlanLines.length > 0;
  const canFrameOutline = hasDxfLines || hasPdfLines;
  const outlineSourceName = hasDxfLines && hasPdfLines ? "plan" : hasPdfLines ? "PDF" : "DXF";
  const selectedPlanLines = outlineTrace?.source === "pdf" ? pdfPlanLines : project.planLines;
  const planOutlines = useMemo(() => {
    if (!readingOutline) return { entries: [] };
    try { return { entries: detectPlanOutlines(selectedPlanLines) }; }
    catch (error) { return { entries: [], error: error instanceof Error ? error.message : "Could not read this plan." }; }
  }, [readingOutline, selectedPlanLines]);
  const outlineIndex = outlineTrace?.index === -1 && planOutlines.entries.length === 1 ? 0 : outlineTrace?.index ?? -1;
  const selectedOutline = planOutlines.entries[outlineIndex];
  const wallTraceReview = useMemo(() => {
    if (mode !== "trace-wall" || (outlineTrace ? !selectedOutline : !wallTrace.a || !wallTrace.b)) return {};
    try {
      return { value: outlineTrace && selectedOutline
        ? reviewWallOutline(project, wallTrace, selectedOutline, outlineTrace.face)
        : reviewWallTrace(project, wallTrace) };
    } catch (error) {
      return { error: error instanceof Error ? error.message : "Could not preview this wall." };
    }
  }, [mode, project, wallTrace, outlineTrace, selectedOutline]);
  const measured =
    measurement.a && measurement.b
      ? measureBetween(measurement.a, measurement.b)
      : null;
  const [assistantTarget, setAssistantTarget] = useState("");
  const [waterRunTarget, setWaterRunTarget] = useState<string>();
  const [waterFittingTarget, setWaterFittingTarget] = useState<string>();
  const [waterPressureTarget, setWaterPressureTarget] = useState<string>();
  const [waterStopTarget, setWaterStopTarget] = useState<string>();
  const [sinkDrainTarget, setSinkDrainTarget] = useState<string>();
  const [shownPlumbing, setShownPlumbing] = useState<string>();
  const [plumbingDraft, setPlumbingDraft] = useState<{ basis: Project; preview: Project }>();
  const [waterFittingTee, setWaterFittingTee] = useState(false);
  const [snap, setSnap] = useState(true),
    [explode, setExplode] = useState(false),
    [xray, setXray] = useState(false),
    [fastenerSurfaceView, setFastenerSurfaceView] = useState<FastenerSurfaceView>("finished"),
    [showOffcuts, setShowOffcuts] = useState(false),
    [blueprint, setBlueprint] = useState(false),
    [view, setView] = useState({ preset: "iso", nonce: 0 });
  const [panel, setPanelState] = useState<WorkshopPanel>("checks"),
    [library, setLibrary] = useState<"parts" | "assemblies" | "cuts">("parts"),
    [filter, setFilter] = useState("All"),
    [search, setSearch] = useState("");
  const roughIn = useRoughInWorkspace(project, panel === "rough-in");
  const [aduView, setAduView] = useState<AduWorkflowView>("milestones");
  const pickingRoughIn = panel === "rough-in" && mode === "measure" ? roughIn.pick : undefined;
  const { pick: pendingRoughInPick, setPick: setRoughInPick } = roughIn;
  useEffect(() => {
    if (mode !== "measure" && pendingRoughInPick) setRoughInPick();
  }, [mode, pendingRoughInPick, setRoughInPick]);
  const shownVentDatums = panel === "checks" && project.id === ventDatumProjectId &&
    project.projectCode?.trades.includes("plumbing") && project.projectCode.wallVent.inScope === "yes"
    ? project.projectCode.wallVent.layout : undefined;
  const shownDryerDuct = panel === "checks" && project.id === dryerDuctProjectId &&
    project.projectCode?.trades.includes("hvac") && project.projectCode.dryerExhaust?.appliance === "ducted"
    ? project.projectCode.dryerExhaust.layout : undefined;
  const [stepId, setStepId] = useState(project.steps[0].id);
  const [stage, setStage] = useState<number | null>(null);
  const activeLidPreview = lidMotionPreview?.project === project &&
    (panel === "sections" || panel === "hinges" || panel === "lid-travel") && selectedSectionId === lidMotionPreview.value.sectionId
    ? lidMotionPreview.value : null;
  const inspectedLidSection = panel === "lid-travel"
    ? project.sections.find(({ id }) => id === selectedSectionId)
    : undefined;
  const activeSectionMotion = sectionMotionPreview?.project === project &&
    panel === (sectionMotionPreview.target === "banding" ? "materials" : "sections") ? sectionMotionPreview : null;
  const activeMotionPreview = activeQuickMotion?.value ?? (motionPreview?.project === project && panel === "motion" ? motionPreview.value : activeSectionMotion?.value ?? null);
  const activeBaseRailDraft = baseRailDraft?.project === project && panel === "connections" ? baseRailDraft : null;
  const baseRailPreview = activeBaseRailDraft?.fit.kind === "move" ? activeBaseRailDraft.fit.piece : null;
  const facePlacementPreview = panel === "part" && mode === "select" && stage === null && !explode &&
    facePlacement?.project === project && facePlacement.value.part.id === selected ? facePlacement.value : null;
  const partElevationPreview = panel === "part" && mode === "select" && stage === null && !explode &&
    partElevation?.source === project && partElevation.part.id === selected ? partElevation : null;
  const sectionTranslationPreview = panel === "sections" && mode === "select" && stage === null && !explode &&
    sectionTranslation?.source === project && sectionTranslation.sectionId === selectedSectionId ? sectionTranslation : null;
  useEffect(() => {
    if (facePlacement && !facePlacementPreview) setFacePlacement(null);
  }, [facePlacement, facePlacementPreview]);
  useEffect(() => {
    if (partElevation && !partElevationPreview) setPartElevation(null);
  }, [partElevation, partElevationPreview]);
  useEffect(() => {
    if (sectionTranslation && !sectionTranslationPreview) setSectionTranslation(null);
  }, [sectionTranslation, sectionTranslationPreview]);
  useEffect(() => {
    setBaseRailDraft(null);
  }, [project]);
  const activeRemoval = panel === "motion" && removalTarget?.projectId === project.id ? removalTarget : null;
  const travelPreviewActive = !!(activeMotionPreview || activeLidPreview);
  const pickingSectionParts = sectionPartPick?.project === project &&
    panel === "sections" && mode === "select" && stage === null && !explode && !travelPreviewActive
    ? sectionPartPick : null;
  const looseParts = useMemo(() => panel === "sections" ? looseSectionParts(project) : [], [panel, project]);
  const loosePartIds = useMemo(() => new Set(looseParts.map(({ id }) => id)), [looseParts]);
  useEffect(() => {
    if (sectionPartPick && !pickingSectionParts) setSectionPartPick(null);
  }, [pickingSectionParts, sectionPartPick]);
  useEffect(() => {
    setLidMotionPreview((preview) =>
      panel === "lid-travel" && preview?.project === project && preview.value.sectionId === selectedSectionId
        ? preview
        : null,
    );
  }, [project, panel, selectedSectionId]);
  useEffect(() => {
    setSectionMotionPreview(null);
  }, [project]);
  const [selectedAttachmentPlanId, setSelectedAttachmentPlanId] = useState<
    string | null
  >(null);
  const [selectedFastenerPlanId, setSelectedFastenerPlanId] = useState<string | null>(null);
  const [focusedFastenerLocation, setFocusedFastenerLocation] = useState<{projectId:string;planId:string;locationId:string|null}|null>(null);
  const onFocusFastenerLocation = useCallback((locationId:string|null, planId:string) => {
    setFocusedFastenerLocation({projectId:current.current.id,planId,locationId});
  }, []);
  const [selectedConnectorPlanId, setSelectedConnectorPlanId] = useState<string | null>(null);
  const [focusedConnectorEntryId, setFocusedConnectorEntryId] = useState<string | null>(null);
  const [connectorPreview, setConnectorPreview] = useState<{project:Project;review:ConnectorReview}|null>(null);
  const onConnectorPreview = useCallback((review:ConnectorReview|null) => setConnectorPreview(review ? {project:current.current,review} : null), []);
  // The editor owns its preview, including null for invalid inputs. A parent
  // clearing effect would erase the child's initial review when opening a saved plan.
  const activeConnectorPreview = connectorPreview?.project === project && panel === "connectors" &&
    (!selectedConnectorPlanId || connectorPreview.review.plan.id === selectedConnectorPlanId) &&
    !explode && stage === null && mode !== "fastener" ? connectorPreview.review : null;
  const [fittedPreview, setFittedPreview] = useState<{project:Project;value:FittedStockPreview}|null>(null);
  const onFittedPreview = useCallback((value:FittedStockPreview|null) => setFittedPreview(value ? {project:current.current,value} : null), []);
  const activeFittedPreview = fittedPreview?.project === project && panel === "fit-stock" && !explode && stage === null && mode !== "fit-face" ? fittedPreview.value : null;
  const [fittedFaces, setFittedFaces] = useState<{project:Project;first:FittedFaceRef|null;second:FittedFaceRef|null}|null>(null);
  const onFittedFacesChange = useCallback((faces:{first:FittedFaceRef|null;second:FittedFaceRef|null}) => setFittedFaces({project:current.current,...faces}), []);
  const activeFittedFaces = fittedFaces?.project === project && panel === "fit-stock" ? fittedFaces : undefined;
  const [initialFittedPair, setInitialFittedPair] = useState<{projectId:string;firstId:string;secondId:string;nonce:number}|null>(null);
  const [fittedFacePick, setFittedFacePick] = useState<{project:Project;which:"first"|"second";pieceId:string}|null>(null);
  const [pickedFittedFace, setPickedFittedFace] = useState<{which:"first"|"second";pieceId:string;ref:FittedFaceRef;nonce:number}|null>(null);
  const fittedPickNonce = useRef(0);
  const [fittedConnectionEnds, setFittedConnectionEnds] = useState<{projectId:string;blockId:string;endpoints:[string,string]}|null>(null);
  const cancelFittedPick = useCallback(() => { setFittedFacePick(null); setPickedFittedFace(null); setMode((previous) => previous === "fit-face" ? "select" : previous); }, []);
  const [driverPreview, setDriverPreview] = useState<{ project: Project; planId: string | null; value: DriverAccessLocation } | null>(null);
  const activeDriverPreview = driverPreview?.project === project && driverPreview.planId === selectedFastenerPlanId &&
    panel === "fasteners" && !explode && stage === null && mode !== "fastener"
    ? driverPreview.value : null;
  const [fastenerLayoutPreview, setFastenerLayoutPreview] = useState<{project:Project;value:FastenerLayoutMarkerPreview}|null>(null);
  const onFastenerLayoutPreview = useCallback((value:FastenerLayoutMarkerPreview|null) => {
    if (value) setDriverPreview(null);
    setFastenerLayoutPreview(value ? {project:current.current,value} : null);
  }, []);
  const activeFastenerLayoutPreview = fastenerLayoutPreview?.project === project && panel === "fasteners" && !explode && stage === null && mode !== "fastener"
    ? fastenerLayoutPreview.value : null;
  const centeredEntryPreview = activeFastenerLayoutPreview?.kind === "centered-entry";
  const contactRowPreview = activeFastenerLayoutPreview?.kind === "contact-row";
  useEffect(() => {
    setFastenerLayoutPreview(null);
    setDriverPreview((preview) =>
      panel === "fasteners" && preview?.project === project && preview.planId === selectedFastenerPlanId
        ? preview : null,
    );
  }, [project,panel,selectedFastenerPlanId]);
  const [entrancePick, setEntrancePick] = useState<{projectId:string;panel:"fasteners"|"connectors";planId:string;locationId:string;headPieceId:string} | null>(null);
  const [pickedEntrance, setPickedEntrance] = useState<{projectId:string;panel:"fasteners"|"connectors";planId:string;locationId:string;entranceLocal:V3;driveLocal:V3;nonce:number} | null>(null);
  const entrancePickNonce = useRef(0);
  const [connectionContext, setConnectionContext] = useState<{projectId:string;scope:ConnectionReviewScope;backPanel:"part"|"checks"|"step"|"sections"|"prep";constructionEntryId?:string}|null>(null);
  const [returnToConnections, setReturnToConnections] = useState(false);
  const [initialFastenerPair, setInitialFastenerPair] = useState<{projectId:string;headId:string;receiverId:string;nonce:number;compareSides?:boolean;layoutRow?:"single"|"staggered"|"compare"}|null>(null);
  const [initialConnectorPair, setInitialConnectorPair] = useState<{projectId:string;baseId:string;postId:string;nonce:number}|null>(null);
  const connectionNavigationNonce = useRef(0);
  const [hingeRequest, setHingeRequest] = useState<{planId:string;nonce:number}|null>(null);
  const [displayedHingePlanId, setDisplayedHingePlanId] = useState<string|null>(null);
  const [reviewedRestraintPlanId, setReviewedRestraintPlanId] = useState<string|null>(null);
  const liveConnectionContext = connectionContext?.projectId === project.id ? connectionContext : null;
  const displayedHingePlan = project.lidHingePlans.find((plan) => plan.id === displayedHingePlanId);
  const displayedHingeSection = project.sections.find((section) => section.id === displayedHingePlan?.sectionId && section.recipe?.openingLid);
  useEffect(() => {
    if (panel === "hinges") setSelectedSectionId(displayedHingeSection?.id ?? null);
  }, [panel, project.id, displayedHingeSection?.id]);
  useEffect(() => {
    setConnectionContext(null); setReturnToConnections(false); setInitialFastenerPair(null); setHingeRequest(null); setDisplayedHingePlanId(null);
    setShowOffcuts(false);
  }, [project.id]);
  const [modal, setModalState] = useState<Modal>(null),
    [toast, setToast] = useState<{ text: string; error?: boolean; aboveWorkflow?: boolean } | null>(
      null,
    ),
    [busy, setBusy] = useState(false),
    [saved, setSaved] = useState(boot.resume?.saved ?? boot.revision > 0),
    [projects, setProjects] = useState<Summary[]>([]);
  const workshopWindow = useRef<HTMLDialogElement>(null);
  const shelfFormInvoker = useRef<HTMLButtonElement>(null);
  const shelfPreviewInvoker = useRef<HTMLButtonElement>(null);
  const exportWindow = useRef<HTMLDialogElement>(null);
  const exportTrigger = useRef<HTMLButtonElement>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const nativePopover = typeof HTMLElement !== "undefined" && "popover" in HTMLElement.prototype;
  useLayoutEffect(() => {
    const dialog = workshopWindow.current;
    if (!modal || !dialog) return;
    const needsModal = modal !== "plumbing-rough-in";
    if (dialog.open && dialog.matches(":modal") !== needsModal) dialog.close();
    if (!dialog.open) {
      if (needsModal) dialog.showModal();
      else dialog.show();
    }
    if (modal === "start-measured-shelf" || modal === "shelf-dimensions")
      dialog.querySelector<HTMLInputElement>('[name="shelf-width"]')?.focus({ preventScroll: true });
    else if (document.activeElement === dialog || !dialog.contains(document.activeElement))
      dialog.querySelector<HTMLButtonElement>(".modal-close")?.focus({ preventScroll: true });
  }, [modal]);
  useEffect(() => {
    if (nativePopover || !exportOpen) return;
    exportWindow.current?.querySelector<HTMLButtonElement>(".modal-close")?.focus({ preventScroll: true });
    const dismiss = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Element && !exportWindow.current?.contains(target) && !target.closest('[aria-controls="workshop-export"]'))
        setExportOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [nativePopover, exportOpen]);
  function closeExport(restoreFocus = false) {
    exportWindow.current?.hidePopover?.();
    setExportOpen(false);
    if (restoreFocus) exportTrigger.current?.focus({ preventScroll: true });
  }
  const [inventoryTick, setInventoryTick] = useState(0);
  const [inventoryTarget, setInventoryTarget] = useState<MaterialId>();
  useEffect(() => {
    if (!project.store) return;
    const checks = [...project.inventory, ...project.supplyInventory].filter((entry) =>
      (entry.retailer ?? "home-depot") === project.retailer &&
      entry.store === project.store &&
      entry.zip === project.zip
    );
    if (!checks.length) return;
    let timer: number | undefined;
    const schedule = () => {
      window.clearTimeout(timer);
      const now = Date.now();
      const next = nextStoreCheckChange(checks, now);
      if (next !== null)
        timer = window.setTimeout(refresh, Math.min(next - now, 60000));
    };
    const refresh = () => {
      setInventoryTick((n) => n + 1);
      schedule();
    };
    const onVisibility = () => {
      if (!document.hidden) refresh();
    };
    schedule();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [project.store, project.zip, project.retailer, project.inventory, project.supplyInventory]);
  const [health, setHealth] = useState<{ ai: string; catalog: boolean } | null>(
      null,
    ),
    [prompt, setPrompt] = useState(
      "Build a wall 8 ft wide and 6 ft tall, 16 inches on center",
    ),
    [proposal, setProposal] = useState<{
      command: SectionCommand;
      provider: string;
      message: string;
      targetSectionId?: string;
      reuseWindowOffcuts?: boolean;
    } | null>(null);
  const [importKind, setImportKind] = useState("project"),
    [dxfScale, setDxfScale] = useState(1),
    [newStep, setNewStep] = useState(""),
    [newStepNotes, setNewStepNotes] = useState(""),
    [hardware, setHardware] = useState<MaterialId>("screw"),
    [connectionTarget, setConnectionTarget] = useState(""),
    [screws, setScrews] = useState(2),
    [screwLength, setScrewLength] = useState(3);
  const [projectImports, setProjectImports] = useState<ProjectImportReview | null>(null);
  const [readingProjectFiles, setReadingProjectFiles] = useState(false);
  const [savingProjectCopies, setSavingProjectCopies] = useState(false);
  const [draggingProjectFiles, setDraggingProjectFiles] = useState(false);
  const importRequest = useRef(0);
  const importSaveActive = useRef(false);
  const [pendingMaterial, setPendingMaterial] = useState<{
    projectId: string;
    group: MaterialGroup;
    position?: V3;
    dropPoint?: { x: number; y: number };
    finishedLength?: number;
    measuredLength?: number;
    offcutId?: string;
    quantity?: number;
    stock?: MaterialId;
    dimension?: ReturnType<typeof workspaceDimensionForCut>;
  }>();
  const dimensionLumberGroups = useMemo(lumberCutGroups, []);
  useLayoutEffect(() => {
    const backdrop = workshopWindow.current;
    const picker = backdrop?.querySelector<HTMLElement>("[data-material-placement]");
    const drop = pendingMaterial?.dropPoint;
    if (modal !== "place-material" || !backdrop || !picker) return;
    const previousFocus = document.activeElement;
    const firstChoice = picker.querySelector<HTMLElement>('input[type="radio"]:checked') ??
      picker.querySelector<HTMLElement>(".modal-close");
    firstChoice?.focus({ preventScroll: true });

    const dockPicker = () => {
      const scene = viewport.current?.getBoundingClientRect();
      if (!scene || window.innerWidth <= 720) {
        delete backdrop.dataset.materialAnchor;
        return;
      }
      const x = drop?.x ?? scene.left + scene.width / 2;
      const y = drop?.y ?? scene.top + scene.height / 2;
      const right = Math.min(scene.right, window.innerWidth) - 12;
      const left = Math.max(scene.left, 0) + 12;
      const top = Math.max(12, scene.top);
      const beside = x + picker.offsetWidth + 24 < right ? x + 18 : x - picker.offsetWidth - 18;
      const maxTop = Math.min(scene.bottom - picker.offsetHeight, window.innerHeight - picker.offsetHeight - 12);
      backdrop.dataset.materialAnchor = "true";
      backdrop.style.setProperty("--picker-left", `${Math.max(left, Math.min(beside, right - picker.offsetWidth))}px`);
      backdrop.style.setProperty("--picker-top", `${Math.max(top, Math.min(y - 54, maxTop))}px`);
    };
    dockPicker();
    const sizeObserver = new ResizeObserver(dockPicker);
    sizeObserver.observe(backdrop);
    sizeObserver.observe(picker);
    window.addEventListener("scroll", dockPicker, true);
    return () => {
      sizeObserver.disconnect();
      window.removeEventListener("scroll", dockPicker, true);
      delete backdrop.dataset.materialAnchor;
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected &&
          (document.activeElement === document.body || picker.contains(document.activeElement))) {
        previousFocus.focus({ preventScroll: true });
      }
    };
  }, [modal, pendingMaterial]);
  const viewport = useRef<HTMLDivElement>(null),
    workspaceCamera = useRef<{ camera: THREE.Camera; getTarget: () => THREE.Vector3 } | null>(null),
    file = useRef<HTMLInputElement>(null);
  const materialDropMarker = useRef<MaterialDropMarkerHandle | null>(null);
  const [panelOffcutDraft, setPanelOffcutDraft] = useState<{
    projectId: string;
    offcutId: string;
    width?: number;
    length?: number;
    center: V3;
  }>();
  const panelOffcut = panelOffcutDraft?.projectId === project.id
    ? project.pieces.find(({ id, offcut }) => id === panelOffcutDraft.offcutId && offcut)
    : undefined;
  const [usableOffcutDraft, setUsableOffcutDraft] = useState<{ projectId: string; offcutId: string }>();
  const usableOffcut = usableOffcutDraft?.projectId === project.id
    ? project.pieces.find(({ id, offcut }) => id === usableOffcutDraft.offcutId && offcut)
    : undefined;
  const [offcutSplitDraft, setOffcutSplitDraft] = useState<{ projectId: string; offcutId: string; preset?: OffcutSplitPreset }>();
  const [offcutOrderIds, setOffcutOrderIds] = useState<ReadonlySet<string>>();
  const splitOffcut = offcutSplitDraft?.projectId === project.id
    ? project.pieces.find(({ id, offcut }) => id === offcutSplitDraft.offcutId && offcut)
    : undefined;
  const previewOffcutPanel = useCallback((panel: Piece | null) => {
    materialDropMarker.current?.(panel ? [panel.position[0], 0, panel.position[2]] : null, panel ? [panel] : undefined);
  }, []);
  const onCamera = useCallback((camera: THREE.Camera, getTarget: () => THREE.Vector3) => {
    workspaceCamera.current = { camera, getTarget };
  }, []);
  const inspectWorkspace = useCallback(() => {
    setBlueprint(false);
    inspectorFocus.suspend();
    requestAnimationFrame(() => viewport.current?.scrollIntoView({behavior:"smooth",block:"center"}));
  }, [inspectorFocus.suspend]);
  function showLidMotion(value: LidPreview | null) {
    setLidMotionPreview(value ? { project, value } : null);
    if (value?.focusPair) inspectWorkspace();
  }
  function startSectionMotionPreview() {
    setLidMotionPreview(null);
    setStage(null);
    setExplode(false);
    inspectWorkspace();
  }
  const notify = (text: string, error = false) => setToast({ text, error });
  function updateOwnedTools(update: (inventory: WorkshopTools) => WorkshopTools) {
    try {
      const next = update(readWorkshopTools());
      saveWorkshopTools(next);
      setOwnedTools(next);
      return true;
    } catch {
      notify("The browser could not save your workshop tool list.", true);
      return false;
    }
  }
  function canLeaveWorkingDraft() {
    if (connectorDraftDirtyRef.current) {
      notify("Save or discard the connector draft before leaving or saving the project.", true);
      return false;
    }
    if (fittedDraftDirtyRef.current) {
      notify("Add or cancel the fitted-stock draft before leaving or saving the project.", true);
      return false;
    }
    return true;
  }
  function setModal(next: Modal) {
    if (next !== "import" && importSaveActive.current) return;
    if (next !== null && !["help", "projects", "import"].includes(next) && !canLeaveWorkingDraft()) return;
    if (next === null) workshopWindow.current?.close();
    else closeExport();
    if (next !== "import") clearProjectImports();
    if (next !== "projects") earlierSaveRequest.current?.abort();
    if (modal === "place-material" && next !== "place-material") {
      setPendingMaterial(undefined);
      materialDropMarker.current?.(null);
    }
    if (next !== "drawer-cabinet") setDrawerCabinet(null);
    if (next !== "wall-drywall") setAskedDrywall(undefined);
    if (next !== "offcut-reuse") setOffcutReuseReview(null);
    if (next !== "panel-offcut") setPanelOffcutDraft(undefined);
    if (next !== "usable-offcut") setUsableOffcutDraft(undefined);
    if (next !== "offcut-split") setOffcutSplitDraft(undefined);
    if (next !== "offcut-cut-order") setOffcutOrderIds(undefined);
    if (next !== "board-cut-list") setBoardCutDraft(null);
    if (next !== "plumbing-rough-in") setPlumbingDraft(undefined);
    if (next !== "floor-register") setFloorRegisterDraft(undefined);
    if (next !== "round-duct") setRoundDuctDraft(undefined);
    if (next !== "hvac-layout") setHvacPreview(undefined);
    if (next !== "round-duct-elbow") setDuctElbowDraft(undefined);
    if (next !== "offcut-release") setOffcutReleasePreview(null);
    if (next !== "inventory") setInventoryTarget(undefined);
    setModalState(next);
  }
  function setPanel(next:WorkshopPanel) {
    if ((panel === "connectors" || panel === "fit-stock") && next !== panel && !canLeaveWorkingDraft()) return;
    if (next !== "sections" && mode === "trace-wall") setMode("select");
    if (next !== "motion") {
      setMotionPreview(null);
      setMotionTestSelection(null);
      setShownLatchId(null);
      setRemovalTarget(null);
    }
    if (next !== "sections") setSectionMotionPreview(null);
    if (next !== "lid-travel") setLidTravelInspection(null);
    if (next !== "checks") setShownAreaFinding(null);
    if (next !== "connections") setBaseRailDraft(null);
    if (panel === "rough-in" && next !== "rough-in") {
      if (pickingRoughIn) setMode("select");
      roughIn.close();
    }
    if (next !== "opening-flashing") setOpeningFlashingPreview(null);
    if (next !== "step" && guidePartFocus) exitGuidePartView();
    setPanelState(next);
  }
  function exitGuidePartView() {
    setGuidePartFocus(null);
    setStage(null);
  }
  function openOpeningFlashing(sillId?: string) {
    setReturnToConnections(false);
    setOpeningFlashingTarget({ projectId: project.id, sillId });
    setOpeningFlashingPreview(null);
    setPanel("opening-flashing");
    inspectorFocus.scrollRef.current?.scrollTo(0, 0);
  }
  function showFindingArea(finding: Finding) {
    if (!finding.area) return;
    setPanel("checks");
    setSupportBlockDraft(null);
    setRoofDeckBlockDraft(null);
    setEaveBlockDraft(null);
    setShownAreaFinding({ project, id: finding.id });
    setStage(null);
    setExplode(false);
    const perspective = finding.area.kind === "rafter-eave" || finding.area.kind === "rafter-ridge" || finding.area.kind === "glazing-hole-layout" || finding.area.kind === "roof-plane" || finding.area.kind === "roof-deck-joint" || finding.area.kind === "roof-deck-end";
    setView((previous) => ({ preset: perspective ? "iso" : "top", nonce: previous.nonce + 1 }));
    inspectWorkspace();
  }
  function openReceivingMemberCheck(reviewId: string, focus?: "beam" | "ledger" | "interior-ledger" | "lateral" | "roll" | { supportId: string }) {
    setPanel("checks");
    inspectorFocus.expand();
    requestAnimationFrame(() => {
      const details = document.getElementById(`floor-receiver-${reviewId}`);
      if (details instanceof HTMLDetailsElement) details.open = true;
      const target = focus === "beam" ? details?.querySelector(".floor-beam-check")
        : focus === "roll" ? details?.querySelector(".floor-beam-roll-check")
        : focus === "ledger" ? details?.querySelector(".deck-ledger-check")
        : focus === "interior-ledger" ? details?.querySelector(".interior-ledger-check")
        : focus === "lateral" ? details?.querySelector(".deck-lateral-check")
        : focus ? document.getElementById(`floor-seat-${reviewId}/${focus.supportId}`) : undefined;
      if (target instanceof HTMLDetailsElement) target.open = true;
      (target ?? details ?? document.getElementById("floor-receiver-loads"))?.scrollIntoView({ block: "start" });
    });
  }
  function openInteriorLedgerHistory() {
    setPanel("checks");
    inspectorFocus.expand();
    requestAnimationFrame(() => {
      const target = document.getElementById("interior-ledger-history");
      if (target instanceof HTMLDetailsElement) target.open = true;
      target?.scrollIntoView({ block: "start" });
    });
  }
  function openFloorPostCheck(reviewId: string, footing = false, connection?: string, showListed = false, caseName?: string) {
    setPanel("checks");
    inspectorFocus.expand();
    requestAnimationFrame(() => {
      const details = document.getElementById(`floor-post-${reviewId}`);
      if (details instanceof HTMLDetailsElement) details.open = true;
      const subcheck = connection ? document.getElementById(`floor-post-connection-${reviewId}/${connection}`)
        : footing ? document.getElementById(`floor-footing-${reviewId}`) : undefined;
      if (subcheck instanceof HTMLDetailsElement) subcheck.open = true;
      const listing = showListed && subcheck ? document.getElementById(`${subcheck.id}/${connection === "base" ? "bases" : "caps"}`) : undefined;
      if (listing instanceof HTMLDetailsElement) listing.open = true;
      const loadCase = caseName && subcheck ? Array.from(subcheck.querySelectorAll<HTMLElement>("[data-load-case]"))
        .find((element) => element.dataset.loadCase === caseName) : undefined;
      (loadCase ?? listing ?? subcheck ?? details ?? document.getElementById("floor-post-loads"))?.scrollIntoView({ block: "start" });
    });
  }
  function footingTrialPost(model: Project, trial: FloorFootingTrial) {
    return floorLoadPathAnalyses(model).posts.find(({ postId, caseKey }) => postId === trial.postId && caseKey === trial.caseKey);
  }
  function openFloorRollBacking(reviewId: string) {
    setPanel("checks");
    inspectorFocus.expand();
    requestAnimationFrame(() => {
      const detail = document.getElementById(`floor-roll-backing-${reviewId}`);
      if (detail instanceof HTMLDetailsElement) detail.open = true;
      detail?.scrollIntoView({ block: "start" });
    });
  }
  function openSubfloorReview(panelId?: string, joists = false, seat?: string, restraint?: string, comparison = false, design?: string) {
    setSubfloorTarget(panelId);
    setSubfloorSeatTarget(seat);
    setSubfloorRestraintTarget(restraint);
    setSubfloorDesignTarget(design);
    setModal("subfloor-support");
    if (joists || seat || restraint || comparison || design) requestAnimationFrame(() => {
      const bearing = document.querySelector<HTMLDetailsElement>("details[data-joist-bearing]");
      const loads = bearing?.querySelector<HTMLDetailsElement>("details[data-joist-loads]");
      const seats = seat ? loads?.querySelector<HTMLDetailsElement>("details[data-joist-seats]") : undefined;
      if (bearing) bearing.open = true;
      if (loads) loads.open = true;
      if (seats) seats.open = true;
      const restraints = restraint ? bearing?.querySelector<HTMLDetailsElement>("details[data-joist-restraint]") : undefined;
      if (restraints) restraints.open = true;
      const options = comparison ? loads?.querySelector<HTMLDetailsElement>("details[data-joist-comparison]") : undefined;
      if (options) options.open = true;
      const member = design ? loads?.querySelector<HTMLDetailsElement>("details[data-joist-design]") : undefined;
      if (member) member.open = true;
      (member ?? options ?? restraints ?? seats ?? bearing)?.scrollIntoView({ block: "start" });
    });
  }
  function openBearingWallReview(sectionId?: string) {
    setPanel("checks");
    setBearingWallTarget(({ nonce }) => ({ id: sectionId, nonce: nonce + 1 }));
    inspectorFocus.expand();
    requestAnimationFrame(() => document.getElementById("floor-bearing-partitions")?.scrollIntoView({ block: "start" }));
  }
  function openPartitionNailing(sectionId: string, floor?: true) {
    setPanel("checks");
    inspectorFocus.expand();
    requestAnimationFrame(() => {
      const plan = document.getElementById(floor ? partitionFloorFasteningId(sectionId) : partitionNailingCheckId(sectionId));
      if (!(plan instanceof HTMLDetailsElement)) return;
      const panel = plan.parentElement?.closest("details");
      if (panel) panel.open = true;
      plan.open = true;
      plan.scrollIntoView({ block: "start" });
    });
  }
  function openWoodSupportReview(id: string, bearing = false, caseName?: string) {
    if (bearing)
      setGravityBearingFocus((previous) => ({ projectId: project.id, pieceId: id, caseName: caseName ?? "", nonce: (previous?.nonce ?? 0) + 1 }));
    inspectStock(id);
    requestAnimationFrame(() => {
      const details = inspectorFocus.scrollRef.current?.querySelector<HTMLDetailsElement>("details.wood-support");
      if (!details) return;
      details.open = true;
      const loads = bearing ? details.querySelector<HTMLDetailsElement>("details[data-gravity-bearing]") : null;
      if (loads) loads.open = true;
      (loads ?? details).scrollIntoView({ block: "nearest" });
    });
  }
  function showAduWorkflow(view: AduWorkflowView) {
    if (!canLeaveWorkingDraft()) return;
    setDetailsOpen(true);
    setFocusWorkspace(false);
    setReturnToConnections(false);
    setReturnToPreparation(false);
    setAduView(view);
    setPanel("adu");
    inspectorFocus.expand();
    requestAnimationFrame(() => inspectorFocus.scrollRef.current?.scrollTo(0, 0));
  }
  function openAduWorkflow() { showAduWorkflow("milestones"); }
  function openProjectCodeReferences() {
    setPanel("checks");
    inspectorFocus.expand();
    requestAnimationFrame(() => {
      const references = document.getElementById("project-code-references");
      if (!(references instanceof HTMLDetailsElement)) return;
      const advanced = references.closest<HTMLDetailsElement>("details.workshop-advanced");
      if (advanced) advanced.open = true;
      references.open = true;
      references.querySelector("summary")?.focus({ preventScroll: true });
      references.scrollIntoView({ block: "start" });
    });
  }
  function openRoughIn(entry?: ElectricalEntry, focus?: RoughInFocus) {
    if (!canLeaveWorkingDraft()) return;
    if (shownProposal) {
      notify("Apply or discard the Workshop proposal before editing rough-in.", true);
      return;
    }
    setDetailsOpen(true);
    setFocusWorkspace(false);
    setBlueprint(false);
    setReturnToConnections(false);
    setReturnToPreparation(false);
    roughIn.open(entry);
    setPanel("rough-in");
    inspectorFocus.scrollRef.current?.scrollTo(0, 0);
    showRoughInFocus(focus ?? (entry?.routeId ? { routeKeys: [roughInKey({ trade: "electrical", id: entry.routeId })] } : undefined));
    inspectorFocus.expand();
  }
  function showRoughInFocus(focus?: RoughInFocus) {
    roughIn.select(focus);
    if (focus) {
      setView((previous) => ({ preset: "iso", nonce: previous.nonce + 1 }));
      inspectWorkspace();
    }
    setMode("select");
    setStage(null);
    quickPlayback.cancel();
    setQuickMotion(undefined);
    setExplode(false);
  }
  function pickRoughInPoint(pick?: RoughInPointPick) {
    roughIn.setPick(pick);
    setMode(pick ? "measure" : "select");
    if (pick) {
      setStage(null);
      quickPlayback.cancel();
      setQuickMotion(undefined);
      setExplode(false);
      inspectWorkspace();
    }
  }
  function openWorkspaceFinding(finding: Finding, toggle = true) {
    if (finding.hvacRecordId) {
      setShownHvac({ projectId: project.id, focus: finding.hvacRecordId });
      setStage(null); setExplode(false); setPanel("checks");
      setSelected(finding.pieceId ?? null);
      inspectWorkspace();
      return;
    }
    if (finding.paintPlanId) {
      setModal("painting");
      return;
    }
    const [blockId, joistId] = finding.pieceIds ?? [];
    if (blockId && joistId && finding.id === backingNailFindingId(blockId, joistId)) {
      openAskedBuildReview({ kind: "backing-nails", blockId, joistId });
      return;
    }
    if (finding.pieceId && finding.id === backingTransferId(finding.pieceId)) {
      openAskedBuildReview({ kind: "backing-block-load", blockId: finding.pieceId, transfer: true });
      return;
    }
    if (finding.id.startsWith("wood-support-bearing-load-") && finding.pieceId) {
      const bearing = project.gravityBearingCases?.find((entry) => gravityBearingFindingId(entry) === finding.id);
      openWoodSupportReview(finding.pieceId, true, bearing?.caseName);
      return;
    }
    if (finding.id.startsWith("deck-stair-landing-")) {
      const [upperId, landingId, lowerId] = finding.id.slice("deck-stair-landing-".length).split("/");
      openStairLanding(upperId, lowerId, landingId);
      return;
    }
    if (finding.id.startsWith("deck-stair-")) {
      const [upperId, lowerId] = finding.id.slice("deck-stair-".length).split("/");
      openDeckStair(upperId, lowerId);
      return;
    }
    if (finding.id.startsWith("deck-guard-bay-") && finding.pieceId) {
      openDeckGuardBay(finding.pieceId);
      return;
    }
    if (finding.id.startsWith("deck-guard-") && finding.pieceId) {
      openDeckGuardCheck(finding.pieceId);
      return;
    }
    if (finding.id.startsWith("floor-bearing-partition-")) {
      openBearingWallReview(finding.id.slice("floor-bearing-partition-".length));
      return;
    }
    if (finding.id.startsWith("floor-joist-design-")) {
      const [panelId, joistId] = finding.id.slice("floor-joist-design-".length).split("/");
      openSubfloorReview(panelId, true, undefined, undefined, false, joistId);
      return;
    }
    if (finding.id.startsWith("floor-opening-")) {
      openFloorOpeningCheck(finding.id);
      return;
    }
    if (finding.id.startsWith("floor-joist-cut-") && finding.pieceId) {
      openJoistCutReview(finding.pieceId);
      return;
    }
    if (finding.id.startsWith("floor-joist-restraint-")) {
      const [panelId, ...restraint] = finding.id.slice("floor-joist-restraint-".length).split("/");
      openSubfloorReview(panelId, true, undefined, restraint.join("/"));
      return;
    }
    if (/^subfloor-joist-(?:seat|uplift)-/.test(finding.id)) {
      const [panelId, ...seat] = finding.id.replace(/^subfloor-joist-(?:seat|uplift)-/, "").split("/");
      openSubfloorReview(panelId, true, seat.join("/"));
      return;
    }
    if (finding.id.startsWith("floor-post-connection-")) {
      const [reviewId, ...connection] = finding.id.slice("floor-post-connection-".length).split("/");
      openFloorPostCheck(reviewId, false, connection.join("/"));
      return;
    }
    if (finding.id.startsWith("floor-footing-load-")) {
      openFloorPostCheck(finding.id.slice("floor-footing-load-".length), true);
      return;
    }
    if (finding.id.startsWith("floor-post-load-")) {
      openFloorPostCheck(finding.id.slice("floor-post-load-".length));
      return;
    }
    if (finding.id.startsWith("floor-receiver-seat-")) {
      const [reviewId, supportId] = finding.id.slice("floor-receiver-seat-".length).split("/");
      openReceivingMemberCheck(reviewId, { supportId });
      return;
    }
    if (finding.id.startsWith("floor-receiver-beam-")) {
      openReceivingMemberCheck(finding.id.slice("floor-receiver-beam-".length), "beam");
      return;
    }
    if (finding.id.startsWith("floor-receiver-roll-")) {
      openReceivingMemberCheck(finding.id.slice("floor-receiver-roll-".length), "roll");
      return;
    }
    if (finding.id.startsWith("floor-roll-backing-")) {
      openFloorRollBacking(finding.id.slice("floor-roll-backing-".length));
      return;
    }
    if (finding.id.startsWith("floor-receiver-interior-ledger-")) {
      openReceivingMemberCheck(finding.id.slice("floor-receiver-interior-ledger-".length), "interior-ledger");
      return;
    }
    if (finding.id.startsWith("interior-ledger-detached-")) {
      openInteriorLedgerHistory();
      return;
    }
    if (finding.id.startsWith("floor-receiver-ledger-")) {
      openReceivingMemberCheck(finding.id.slice("floor-receiver-ledger-".length), "ledger");
      return;
    }
    if (finding.id.startsWith("floor-receiver-lateral-")) {
      openReceivingMemberCheck(finding.id.slice("floor-receiver-lateral-".length), "lateral");
      return;
    }
    if (finding.roughInFocus) {
      const focus = finding.roughInFocus;
      const routeId = project.electricalRoughIn?.routes.find(({ id }) =>
        focus.routeKeys.includes(roughInKey({ trade: "electrical", id })))?.id;
      openRoughIn({ routeId }, focus);
      return;
    }
    if (finding.drywallPlateSeal) {
      const { id, face } = finding.drywallPlateSeal;
      setTopPlateTarget(id);
      setModal(face === "top" ? "top-plate-seal" : "drywall-bottom-plate-seal");
      return;
    }
    if (finding.pipeAirSealId) {
      openPipeAirSeal(finding.pipeAirSealId);
      return;
    }
    if (finding.countertopSealId) {
      openCountertopSeal(finding.countertopSealId);
      return;
    }
    if (finding.drawerBalanceSectionId) {
      openDrawerBalance(finding.drawerBalanceSectionId);
      return;
    }
    if (finding.installationRouteId) {
      openInstallationRoute(finding.installationRouteId);
      return;
    }
    if (finding.cabinetBackingPlanId) {
      const plan = project.cabinetBacking?.find(({ id }) => id === finding.cabinetBackingPlanId);
      if (plan) {
        setBackingFocus({ wallId: plan.input.wallId, planId: plan.id });
        setModal("cabinet-backing");
        return;
      }
    }
    if (finding.braceSectionId) {
      setBraceStart({ sectionId: finding.braceSectionId });
      setModal("furniture-brace");
      return;
    }
    if (finding.id.startsWith("subfloor-joint-")) {
      const joint = uniqueSubfloorJoints(subfloorReviews(project)).find(({ key }) => finding.id === `subfloor-joint-${key}`);
      if (joint) showSubfloor(joint.panelId, "joint", undefined, joint.key);
      return;
    }
    if (finding.area) {
      if (toggle && shownCheckArea === finding.area) setShownAreaFinding(null);
      else showFindingArea(finding);
    } else if (finding.connectionScope) {
      openConnectionReview(finding.connectionScope);
    } else if (finding.hingePlanId) {
      const plan = project.lidHingePlans.find(({ id }) => id === finding.hingePlanId);
      if (plan) {
        setSelectedSectionId(plan.sectionId);
        setSelectionScope("section");
        setPanel("sections");
      }
    } else if (finding.driverApproach && finding.fastenerPlanId) {
      openDriverApproach(finding.fastenerPlanId, finding.driverApproach);
    } else if (finding.fastenerPlanId) {
      openFasteners(finding.fastenerPlanId);
      if (finding.pieceId) setSelected(finding.pieceId);
    } else if (finding.restraintPlanId) {
      openRestraints();
      if (finding.pieceId) setSelected(finding.pieceId);
    } else if (finding.attachmentPlanId) {
      openAttachments(finding.attachmentPlanId);
      if (finding.pieceId) setSelected(finding.pieceId);
    } else if (finding.openingFlashingSillId) {
      openOpeningFlashing(finding.openingFlashingSillId);
    } else if (finding.pieceId) {
      setSelectionScope("part");
      setSelectedSectionId(null);
      setSelected(finding.pieceId);
      setPanel("part");
    }
  }
  function openDeckGuardCheck(postId?: string) {
    setPanel("checks");
    setGuardPostTarget(({ nonce }) => ({ id: postId, nonce: nonce + 1 }));
    inspectorFocus.expand();
    requestAnimationFrame(() => document.getElementById("deck-guard-review")?.scrollIntoView({ block: "start" }));
  }
  function openDeckGuardBay(topId?: string) {
    setPanel("checks");
    setGuardBayTarget(({ nonce }) => ({ id: topId, nonce: nonce + 1 }));
    inspectorFocus.expand();
    requestAnimationFrame(() => document.getElementById("deck-guard-bay-review")?.scrollIntoView({ block: "start" }));
  }
  function openDeckStair(upperId?: string, lowerId?: string, risers?: number, widthIn?: number) {
    setPanel("checks");
    setDeckStairTarget(({ nonce }) => ({ upperId, lowerId, risers, widthIn, nonce: nonce + 1 }));
    inspectorFocus.expand();
    requestAnimationFrame(() => document.getElementById("deck-stair-review")?.scrollIntoView({ block: "start" }));
  }
  function openStairLanding(upperId?: string, lowerId?: string, landingId?: string) {
    setPanel("checks");
    setStairLandingTarget(({ nonce }) => ({ upperId, landingId, lowerId, nonce: nonce + 1 }));
    inspectorFocus.expand();
    requestAnimationFrame(() => document.getElementById("deck-stair-landing")?.scrollIntoView({ block: "start" }));
  }
  function openPipeAirSeal(planId?: string) {
    setPanel("checks");
    setMode("select");
    setShownPipeSeal(null);
    setPipeAirSealFocus({ projectId: project.id, planId, nonce: Date.now() });
    inspectorFocus.expand();
    requestAnimationFrame(() => document.getElementById("pipe-air-seal")?.scrollIntoView({ block: "start" }));
  }
  function openCountertopSeal(planId?: string, topId?: string) {
    setPanel("sections");
    setMode("select");
    setShownCountertopSeam(null);
    setCountertopSealFocus({ projectId: project.id, planId, topId, nonce: Date.now() });
    inspectorFocus.expand();
    requestAnimationFrame(() => document.getElementById("countertop-seal")?.scrollIntoView({ block: "start" }));
  }
  function openInstallationRoute(routeId?: string) {
    setPanel("sections");
    setMode("select");
    setSectionMotionPreview(null);
    setInstallationRouteFocus({ projectId: project.id, routeId, nonce: Date.now() });
    inspectorFocus.expand();
    requestAnimationFrame(() => document.getElementById("installation-route")?.scrollIntoView({ block: "start" }));
  }
  function openDrawerBalance(sectionId?: string) {
    setActiveDrawerBalance(sectionId);
    setModal("drawer-balance");
  }
  function editClearanceObstruction(
    id: string,
    target: NonNullable<typeof clearanceRetest>["target"],
  ) {
    if (!project.pieces.some((piece) => piece.id === id && !piece.offcut)) {
      notify("This obstruction is no longer an editable part.", true);
      return;
    }
    setClearanceRetest({ projectId: project.id, target });
    setPanel("part");
    setLidMotionPreview(null);
    setSelected(id);
    setSelectedSectionId(null);
    setSelectionScope("part");
    setMode("select");
    setStage(null);
    setExplode(false);
    inspectorFocus.expand();
    inspectorFocus.scrollRef.current?.scrollTo(0, 0);
  }
  function retestClearance() {
    if (clearanceRetest?.projectId !== project.id) return;
    const { target } = clearanceRetest;
    if (target.kind === "motion") {
      const plan = project.motionPlans?.find(({ id }) => id === target.planId);
      if (!plan) {
        notify("The original motion is no longer in the project.", true);
        return;
      }
      const result = runMotionTest(project, plan, target.setup);
      setPanel("motion");
      setMotionTestSelection({ project, plan, setup: target.setup, scenarioId: target.scenarioId, gapPair: target.gapPair, result });
      setMotionPreview(result.review ? { project, value: result.review.preview(0) } : null);
      if (target.gapPair) inspectorFocus.expand();
      else if (result.review) inspectWorkspace();
    } else {
      if (!project.sections.some((section) => section.id === target.sectionId && section.recipe?.openingLid)) {
        notify("The original lid is no longer in the project.", true);
        return;
      }
      const entry = inspectLidTravel(project, target.sectionId);
      setPanel("lid-travel");
      setSelected(null);
      setSelectedSectionId(target.sectionId);
      setSelectionScope("section");
      setLidTravelInspection({ project, review: entry.review, error: entry.error });
      const value = entry.review
        ? lidTravelPose(entry.review.preview(0), entry.stays.map(({ status }) => status))
        : null;
      setLidMotionPreview(value ? { project, value } : null);
      if (value) inspectWorkspace();
    }
    setClearanceRetest(null);
  }
  function openBuildPreparationItem(action: BuildPreparationAction, fromPreparation = true) {
    if (action.kind === "offcut-cut") {
      openOffcutReleaseReview(action.id);
      return;
    }
    setReturnToPreparation(fromPreparation && action.kind !== "connections" && action.kind !== "handoff" && action.kind !== "guide-step");
    switch (action.kind) {
      case "driver-access": {
        const finding = findings.find(({ id }) => id === action.findingId);
        if (finding?.fastenerPlanId) openDriverApproach(finding.fastenerPlanId, finding.driverApproach);
        break;
      }
      case "guide-step":
        if (guidePartFocus) exitGuidePartView();
        setStepId(action.id);
        setPanel("step");
        inspectorFocus.scrollRef.current?.scrollTo(0, 0);
        break;
      case "offcut":
        inspectStock(action.id);
        break;
      case "field-treatment":
        inspectStock(action.id);
        setStage(null);
        setExplode(false);
        setMode("select");
        setShownFieldTreatment({ projectId: project.id, pieceId: action.id });
        break;
      case "part":
        inspectConnectionPiece(action.id);
        setPanel("part");
        break;
      case "connections":
        openConnectionReview(action.scope, "prep");
        break;
      case "stock":
        setReviewStockId(action.id);
        setPanel("materials");
        break;
      case "glazing-tape":
      case "edge-banding":
        setReviewFinishPanel(action.kind === "glazing-tape" ? "sunlite-tape-plan" : "edge-banding-plan");
        setPanel("materials");
        break;
      case "motion": {
        const entry = motionReviews.find(({ plan }) => plan.id === action.planId);
        const recorded = !fromPreparation && entry?.plan.testScenarios?.find(({ id }) => id === action.scenarioId);
        const scenario = entry?.scenarios.find(({ id }) => id === action.scenarioId) ??
          (recorded && entry ? { ...recorded, result: runMotionTest(project, entry.plan, recorded.setup) } : undefined);
        const result = action.scenarioId ? scenario?.result : entry?.[action.variant];
        const finding = result && motionTestFindings(project, result, !fromPreparation || !!scenario).find(({ id }) => id === action.findingId);
        if (!entry || !result || !finding) {
          notify("This clearance finding has changed. Review the current checklist.", true);
          break;
        }
        setRemovalTarget(null);
        const setup = scenario?.setup ?? (action.variant === "saved" ? entry.plan.testSetup : undefined);
        setMotionTestSelection({ project, plan: entry.plan, setup, scenarioId: scenario?.id, result });
        setPanel("motion");
        setStage(null);
        setExplode(false);
        inspectorFocus.scrollRef.current?.scrollTo(0, 0);
        const value = result.review?.preview(finding.travel ?? 0, undefined, finding.siteFaceId, finding.phase);
        setMotionPreview(value ? { project, value } : null);
        if (value) inspectWorkspace();
        break;
      }
      case "lid": {
        const section = !fromPreparation && project.sections.find(({ id, recipe }) => id === action.sectionId && recipe?.openingLid);
        const entry = lidTravelChecks.find(({ section }) => section.id === action.sectionId) ??
          (section ? { section, ...inspectLidTravel(project, section.id) } : undefined);
        const finding = entry?.findings.find(({ id }) => id === action.findingId) ??
          (!fromPreparation && action.findingId === "clear" && entry?.review && !entry.findings.length
            ? { id: "clear", angle: 0, detail: "No modeled lid travel findings." } : undefined);
        if (!entry || !finding) {
          notify("This lid finding has changed. Review the current checklist.", true);
          break;
        }
        setLidTravelInspection({ project, review: entry.review, error: entry.error, finding });
        setSelectedSectionId(entry.section.id);
        setSelected(null);
        setSelectionScope("section");
        setMode("select");
        setPanel("lid-travel");
        setStage(null);
        setExplode(false);
        inspectorFocus.scrollRef.current?.scrollTo(0, 0);
        const value = entry.review && finding.angle !== undefined
          ? lidTravelPose(entry.review.preview(finding.angle), entry.stays.map(({ status }) => status), finding.faceId, finding.stayStop)
          : null;
        setLidMotionPreview(value ? { project, value } : null);
        if (value) inspectWorkspace();
        break;
      }
      case "list":
        setPanel("materials");
        break;
      case "handoff":
        setModal("handoff");
        break;
      case "tools":
      case "checks":
        setPanel(action.kind);
        break;
    }
  }
  useEffect(() => {
    if (panel !== "materials" || !reviewStockId) return;
    const row = inspectorFocus.scrollRef.current?.querySelector<HTMLElement>(
      `[data-stock-material="${reviewStockId}"]`,
    );
    row?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: "nearest" });
    setReviewStockId(null);
  }, [panel, reviewStockId, inspectorFocus.scrollRef]);
  useEffect(() => {
    if (panel !== "materials" || !reviewFinishPanel) return;
    const plan = inspectorFocus.scrollRef.current?.querySelector<HTMLDetailsElement>(`#${reviewFinishPanel}`);
    if (plan) {
      plan.open = true;
      plan.querySelector("summary")?.focus({ preventScroll: true });
      plan.scrollIntoView({ block: "nearest" });
    }
    setReviewFinishPanel(null);
  }, [panel, reviewFinishPanel, inspectorFocus.scrollRef]);
  function openSiteClearances(from: typeof siteReturnPanel) {
    setSiteReturnPanel(from);
    setPanel("site-clearances");
    inspectorFocus.scrollRef.current?.scrollTo(0, 0);
    setStage(null);
    setExplode(false);
  }
  useEffect(() => {
    if (fittedFacePick && (fittedFacePick.project !== project || panel !== "fit-stock" || mode !== "fit-face" || stage !== null || explode))
      setFittedFacePick(null);
    if (mode === "fit-face" && (!fittedFacePick || panel !== "fit-stock")) setMode("select");
    if (panel !== "fit-stock") setPickedFittedFace(null);
  }, [fittedFacePick, panel, mode, project, stage, explode]);
  useEffect(() => {
    if (entrancePick && (entrancePick.projectId !== project.id || panel !== entrancePick.panel || mode !== "fastener" || stage !== null || explode || !project.pieces.some((p) => p.id === entrancePick.headPieceId && !p.offcut)))
      setEntrancePick(null);
    if (pickedEntrance && (pickedEntrance.projectId !== project.id || panel !== pickedEntrance.panel)) setPickedEntrance(null);
    if (mode === "fastener" && (!entrancePick || panel !== entrancePick.panel || stage !== null || explode))
      setMode("select");
  }, [entrancePick, pickedEntrance, panel, mode, project.id, project.pieces, stage, explode]);
  function openIdeaChat(starter: string) {
    setChatStarter({ text: starter });
    setChatOpen(true);
    setFocusWorkspace(false);
    setLibraryOpen(false);
    if (window.matchMedia("(max-width: 939px)").matches) setDetailsOpen(false);
    setModal(null);
    requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>("#workshop-chat textarea")?.focus());
  }
  function openIdeaTool(tool: ProjectIdeaTool) {
    if (!canLeaveWorkingDraft()) return;
    if (chatRequest.current || activeChatDraft) {
      notify("Finish the current Workshop request or preview before opening a project tool.", true);
      return;
    }
    setLibraryOpen(false);
    switch (tool) {
      case "floor": configureBase(); break;
      case "paint": setModal("painting"); break;
      case "plumbing": openPlumbingRoughIn(); break;
      case "hvac": openAskedBuildReview({ kind: "hvac-layout" }); break;
      case "adu":
        if (replace(detachedAduStarter())) openAduWorkflow();
        break;
      default: {
        setModal(null);
        setDetailsOpen(true);
        setFocusWorkspace(false);
        if (window.matchMedia("(max-width: 939px)").matches) setChatOpen(false);
        const openInspector = { electrical: openRoughIn, stairs: openDeckStair, landing: openStairLanding, guard: openDeckGuardBay };
        openInspector[tool]();
      }
    }
  }
  function reviseInChat(target: WorkshopTarget) {
    chatRequest.current?.abort();
    setChatTarget(target);
    setThreadId(project.workspaceChats?.find(({ bindingId }) => bindingId === target.bindingId)?.id ?? null);
    setChatAnswer(undefined);
    setChatOpen(true);
    setFocusWorkspace(false);
    setLibraryOpen(false);
    setModal(null);
    requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>("#workshop-chat textarea")?.focus());
  }
  function openAttachments(planId: string | null = null) {
    setReturnToConnections(false);
    setSelectedAttachmentPlanId(planId);
    setPanel("attachments");
    setStage(null);
    setExplode(false);
    setMode("select");
    setSelectionScope("part");
    setSelectedSectionId(null);
  }
  function openRestraints() {
    setReturnToConnections(false);
    setReviewedRestraintPlanId(null);
    setPanel("restraints");
    setStage(null);
    setExplode(false);
    setMode("select");
    setSelectionScope("part");
    setSelectedSectionId(null);
  }
  function openFasteners(planId: string | null = null) {
    setReturnToConnections(false);
    setInitialFastenerPair(null);
    setSelectedFastenerPlanId(planId);
    setPanel("fasteners");
    setStage(null);
    setExplode(false);
    setMode("select");
    setSelectionScope("part");
    setSelectedSectionId(null);
  }
  function openDriverApproach(planId: string, approach?: DriverAccessLocation, locationId = approach?.id) {
    openFasteners(planId);
    onFocusFastenerLocation(locationId ?? null, planId);
    setFastenerLayoutPreview(null);
    const preview = approach?.envelopes.length ? { project, planId, value: approach } : null;
    setDriverPreview(preview);
    if (preview) inspectWorkspace();
  }
  function openConnectors(planId: string | null = null) {
    setInitialConnectorPair(null); setSelectedConnectorPlanId(planId); setReturnToConnections(false);
    setPanel("connectors"); setStage(null); setExplode(false); setMode("select");
    setSelectionScope("part"); setSelectedSectionId(null);
  }
  function planConnectorPair(baseId: string, postId: string) {
    if (baseId === postId || ![baseId,postId].every((id) => project.pieces.some((piece) => piece.id === id && !piece.offcut && material(piece.material).wood && material(piece.material).stockKind === "linear")))
      throw Error("Choose two actual active wood frame members.");
    openConnectors(); setSelected(baseId); setInitialConnectorPair({projectId:project.id,baseId,postId,nonce:++connectionNavigationNonce.current}); setReturnToConnections(true);
  }
  function openFittedStock(firstId = "", secondId = "") {
    if (!canLeaveWorkingDraft()) return;
    cancelFittedPick(); setFittedPreview(null); setFittedFaces(null);
    setInitialFittedPair({projectId:project.id,firstId,secondId,nonce:++connectionNavigationNonce.current});
    setPanel("fit-stock"); setStage(null); setExplode(false); setMode("select");
    setSelectionScope("part"); setSelectedSectionId(null);
    setReturnToConnections(!!liveConnectionContext);
  }
  function openConnectionReview(scope: ConnectionReviewScope, returnTo?: NonNullable<typeof connectionContext>["backPanel"]) {
    const backPanel = returnTo ?? (panel === "part" || panel === "step" || panel === "sections" ? panel : "checks");
    setConnectionContext({projectId:project.id,scope:{...scope,memberIds:[...scope.memberIds]},backPanel});
    setBaseRailDraft(null);
    setReturnToConnections(true); setPanel("connections"); setStage(null); setExplode(false); setMode("select"); setSelectionScope("part"); setSelectedSectionId(null);
  }
  function inspectConnectionPiece(id: string) {
    if (!project.pieces.some((piece) => piece.id === id && !piece.offcut)) return;
    setSelected(id); setSelectedSectionId(null); setSelectionScope("part"); setMode("select"); setStage(null);
    inspectWorkspace();
  }
  function planConnectionPair(headId: string, receiverId: string, compareSides = false, layoutRow?: "single" | "staggered" | "compare") {
    if (headId === receiverId || ![headId,receiverId].every((id) => project.pieces.some((piece) => piece.id === id && !piece.offcut && material(piece.material).wood)))
      throw Error("Choose two actual active wood members.");
    openFasteners(); setSelected(headId); setInitialFastenerPair({projectId:project.id,headId,receiverId,compareSides,layoutRow,nonce:++connectionNavigationNonce.current}); setReturnToConnections(true);
  }
  function openAskedConnection(action: ConnectionQuestionAction) {
    if (!canLeaveWorkingDraft()) return;
    const memberIds = action.secondId
      ? [action.firstId, action.secondId]
      : [action.firstId];
    const live = shownProposal?.project ?? current.current;
    if (new Set(memberIds).size !== memberIds.length || memberIds.some((id) =>
      !live.pieces.some((piece) => piece.id === id && !piece.offcut && material(piece.material).wood)))
      throw Error("The parts changed. Explore this joint again.");
    if (shownProposal) {
      setDraftPicked(memberIds);
      return;
    }
    const plan = action.kind === "open-plan"
      ? live.fastenerPlans.find(({ id }) => id === action.planId)
      : undefined;
    if (action.kind === "open-plan" && (!plan ||
        !memberIds.includes(plan.head.pieceId) || !memberIds.includes(plan.receiver.pieceId)))
      throw Error("The screw plan changed. Explore this joint again.");
    if (action.kind === "floor-methods" && !live.sections.some((section) => section.id === action.sectionId &&
        section.generator?.type === "foundation" && memberIds.every((id) => section.pieceIds.includes(id))))
      throw Error("The floor base changed. Explore this joint again.");
    openConnectionReview({
      title: memberIds.map((id) => partLabel(live, id)).join(" and "),
      memberIds,
      focusPair: action.secondId ? [action.firstId, action.secondId] : undefined,
      ...(action.kind === "floor-methods" && { ownerId: action.sectionId }),
    });
    if (action.kind === "compare") planConnectionPair(action.firstId, action.secondId, true);
    if (action.kind === "row") planConnectionPair(action.firstId, action.secondId, false, action.pattern);
    if (plan) {
      openFasteners(plan.id);
      setSelected(plan.head.pieceId);
      setReturnToConnections(true);
    }
    setModal(null);
  }
  function openAskedBuildReview(action: BuildQuestionAction) {
    if (!canLeaveWorkingDraft()) return;
    if (project !== current.current) throw Error("The build changed. Explore the question again.");
    if (action.kind === "offcut-reuse") {
      if (action.plan.source !== project) throw Error("The Cut pool changed. Explore the question again.");
      setOffcutReuseReview({ plan: action.plan, offcutId: action.offcutId, onHandOnly: action.onHandOnly });
      setModal("offcut-reuse");
      return;
    }
    setModal(null);
    setReturnToPreparation(false);
    switch (action.kind) {
      case "electrical-rough-in":
        openRoughIn(action);
        break;
      case "driver-approach": {
        if (!action.planId) {
          openFasteners();
          break;
        }
        const plan = project.fastenerPlans.find(({ id }) => id === action.planId);
        if (!plan || (action.locationId && !plan.locations.some(({ id }) => id === action.locationId)))
          throw Error("The screw plan changed. Explore the question again.");
        const review = plan.driverAccess && action.locationId
          ? reviewDriverAccess(project, fastenerReviews(project).filter((item) => item.plan.id === plan.id))[0]
          : undefined;
        openDriverApproach(plan.id, review?.locations.find(({ id }) => id === action.locationId), action.locationId);
        break;
      }
      case "guide-step":
        if (!project.steps.some(({ id }) => id === action.id)) throw Error("The build step changed. Explore the question again.");
        openBuildPreparationItem(action, false);
        break;
      case "part-offcuts": {
        const target = project.pieces.find(({ id }) => id === action.id);
        if (!target || !partOffcutOptions(project, target).some(({ piece }) => piece.id === action.offcutId))
          throw Error("The offcut no longer fits this part. Explore the question again.");
        openPartStockPlan(target.id, action.offcutId);
        break;
      }
      case "part-elevation": {
        const part = project.pieces.find(({ id, offcut }) => id === action.id && !offcut);
        if (!part) throw Error("This part changed. Explore the question again.");
        setPartElevation(previewPartElevation(project, part, action.height));
        setFacePlacement(null);
        setShownAreaFinding(null);
        setGuidePartFocus(null);
        setMode("select");
        setStage(null);
        setExplode(false);
        setView(({ preset, nonce }) => ({ preset: preset === "front" ? "front" : "iso", nonce: nonce + 1 }));
        inspectStock(part.id);
        inspectorFocus.scrollRef.current?.scrollTo(0, 0);
        break;
      }
      case "finding": {
        const finding = findings.find(({ id }) => id === action.id);
        if (!finding) throw Error("This check changed. Explore the question again.");
        setPanel("checks");
        openWorkspaceFinding(finding, false);
        break;
      }
      case "beam-size-preview":
        void sendWorkshopMessage(`Preview a 2x${action.nominal} beam for ${action.label}${action.caseName ? ` in case “${action.caseName}”` : ""}`);
        break;
      case "concrete-post-base-preview":
        void sendWorkshopMessage(`Preview ${action.model} for ${action.label}${action.wind ? ` with ${postWindDescription(action.wind)}` : ""}`);
        break;
      case "proposal-members": {
        if (!shownProposal) throw Error("Open the proposal to select its affected parts.");
        const active = new Set(shownProposal.project.pieces.filter(({ offcut }) => !offcut).map(({ id }) => id));
        setDraftPicked(action.memberIds.filter((id) => active.has(id)));
        setPanel("checks");
        inspectorFocus.expand();
        setStage(null);
        break;
      }
      case "roof-deck-blocking": {
        const joint = findings.find(({ id, area }) => id === action.jointId && area?.kind === "roof-deck-joint");
        if (!joint) throw Error("This roof joint changed. Explore the question again.");
        const fit = previewRoofDeckBlockingPlan(project, action.jointId, action.bayIds, "stud", action.reuse);
        showFindingArea(joint);
        setRoofDeckBlockDraft({ project, fit });
        if (!inspectorFocus.compact) requestAnimationFrame(() =>
          document.getElementById("roof-deck-blocking-fit")?.scrollIntoView({ block: "nearest" }));
        break;
      }
      case "checks":
        setPanel("checks");
        if (shownProposal) {
          setDetailsOpen(true);
          inspectorFocus.expand();
        }
        break;
      case "project-code":
        openProjectCodeReferences();
        break;
      case "partition-nailing":
        openPartitionNailing(action.sectionId, action.floor);
        break;
      case "backing-nails":
      case "backing-block-load":
        setPanel("checks");
        inspectorFocus.expand();
        requestAnimationFrame(() => {
          const form = document.getElementById(action.kind === "backing-nails" ? backingNailFindingId(action.blockId, action.joistId)
            : action.transfer ? backingTransferId(action.blockId) : backingBlockLoadId(action.blockId));
          for (let details = form?.closest("details"); details; details = details.parentElement?.closest("details") ?? null)
            details.open = true;
          form?.scrollIntoView({ block: "start" });
        });
        break;
      case "floor-load-path":
        setPanel("checks");
        inspectorFocus.expand();
        requestAnimationFrame(() => {
          const path = action.panelId ? document.getElementById(`floor-load-path-${action.panelId}`) : undefined;
          if (path instanceof HTMLDetailsElement) path.open = true;
          const stage = action.panelId && action.stageId ? document.getElementById(floorPathStageId(action.panelId, action.stageId)) : undefined;
          stage?.focus({ preventScroll: true });
          (stage ?? path ?? document.getElementById("floor-load-path"))?.scrollIntoView({ block: "start" });
        });
        break;
      case "floor-bearing-partition":
        openBearingWallReview(action.sectionId);
        break;
      case "deck-guard":
        openDeckGuardCheck(action.postId);
        break;
      case "deck-guard-bay":
        openDeckGuardBay(action.topId);
        break;
      case "deck-stair":
        openDeckStair(action.upperId, action.lowerId, action.risers, action.widthIn);
        break;
      case "deck-stair-landing":
        openStairLanding(action.upperId, action.lowerId, action.landingId);
        break;
      case "floor-opening-framing":
        openFloorOpeningCheck(floorOpeningCheckId(action.id));
        break;
      case "floor-hanger-review": {
        const { joistId, rimId, sectionId } = action;
        openConnectionReview({ title: `Hanger · ${partLabel(project, joistId)} to ${partLabel(project, rimId)}`,
          memberIds: [joistId, rimId], focusPair: [joistId, rimId], ownerId: sectionId });
        break;
      }
      case "floor-post-loads":
        openFloorPostCheck(action.reviewId, action.footing, action.connection, action.caps || action.bases, action.caseName);
        break;
      case "cpt44-anchor-trial": {
        if (shownProposal) throw Error("Apply or discard the Workshop proposal before editing saved anchor evidence.");
        const { trial } = action;
        const { posts, postConnections } = floorLoadPathAnalyses(project);
        const post = posts.find(({ id, postId }) => id === trial.reviewId && postId === trial.postId);
        const base = post && postConnections.get(post.postId)?.find(({ jointKey }) => jointKey === "base");
        if (!base || !prepareCpt44AnchorTrial(project, base, trial))
          throw Error("The footing or connection record changed. Run the Workshop comparison again.");
        setAnchorTrial({ nonce: uid(), trial });
        openFloorPostCheck(trial.reviewId, false, "base");
        break;
      }
      case "floor-footing-trial": {
        if (shownProposal) throw Error("Apply or discard the Workshop proposal before editing saved footing evidence.");
        const post = footingTrialPost(project, action.trial);
        if (!post || !prepareFloorFootingTrial(project, post, action.trial))
          throw Error("The footing or load case changed. Run the comparison again to review a current trial.");
        setFootingTrial({ nonce: uid(), trial: action.trial });
        openFloorPostCheck(post.id, false, "footing-trial");
        break;
      }
      case "floor-roll-backing":
        openFloorRollBacking(action.reviewId);
        break;
      case "floor-receiver-loads":
        openReceivingMemberCheck(action.reviewId, action.supportId ? { supportId: action.supportId }
          : action.roll ? "roll" : action.beam ? "beam" : action.ledger ? "ledger" : action.interiorLedger ? "interior-ledger" : action.lateral ? "lateral" : undefined);
        break;
      case "interior-ledger-history":
        openInteriorLedgerHistory();
        break;
      case "wood-support":
        openWoodSupportReview(action.id, action.bearing, action.caseName);
        break;
      case "seat-restraint-connections":
        openConnectionReview({ title: `Transverse blocking ${partLabel(project, action.blockId)}`, memberIds: [action.blockId] });
        break;
      case "joist-cuts":
        openJoistCutReview(action.id);
        break;
      case "shelf-divider":
        setSelectionScope("part");
        setSelectedSectionId(null);
        setSelected(action.id);
        setPanel("part");
        setShelfSagFocus(action.id);
        inspectorFocus.expand();
        requestAnimationFrame(() => inspectorFocus.scrollRef.current?.querySelector(".shelf-sag-options")?.scrollIntoView({ block: "nearest" }));
        break;
      case "installation-route":
        openInstallationRoute(action.routeId);
        break;
      case "drawer-balance":
        openDrawerBalance(action.sectionId);
        break;
      case "pipe-air-seal":
        openPipeAirSeal(action.planId);
        break;
      case "countertop-seal":
        openCountertopSeal(action.planId, action.topId);
        break;
      case "cut-pool":
        setLibrary("cuts");
        break;
      case "panel-offcut":
        openPanelOffcut(action.offcutId, action.width, action.length);
        break;
      case "usable-offcut":
        openUsableOffcut(action.offcutId);
        break;
      case "offcut-split":
        openOffcutSplit(action.offcutId, action.preset);
        break;
      case "board-cut-list": {
        const requests = action.plan.boards.flatMap(({ stock, cuts, source }) =>
          cuts.map((length) => ({ id: stock, length, stockLengthAxis: source?.axis })));
        const { next, parts } = prepareMaterialPieces(requests, [0, 0, 0]);
        requests.forEach(({ length }, index) => {
          parts[index].name = `${action.name} · ${formatStockLength(length)}`;
        });
        let start = 0;
        let staged = next;
        const purchases: string[][] = [];
        for (const { cuts, source } of action.plan.boards) {
          const ids = parts.slice(start, start + cuts.length).map(({ id }) => id);
          start += cuts.length;
          if (!source) {
            purchases.push(ids);
            continue;
          }
          let offcut: string | undefined = source.id;
          for (const id of ids) {
            if (!offcut) throw Error("The current offcut cannot supply all the selected pieces.");
            staged = assignOffcutToPart(staged, id, offcut);
            offcut = staged.history.at(-1)?.offcutCut?.remnants[0]?.id;
          }
        }
        setBoardCutDraft({ source: project, next: purchases.length ? planBoardCutGroups(staged, purchases) : staged,
          name: action.name, plan: action.plan, parts });
        setStage(null);
        setExplode(false);
        setMode("select");
        setPanel("part");
        setModal("board-cut-list");
        break;
      }
      case "board-placement": {
        const group = groupedMaterials("Lumber", "", true).find(({ id }) => id === action.groupId);
        if (!group) throw Error("This material changed. Explore the question again.");
        setPendingMaterial({ projectId: project.id, group, finishedLength: action.length,
          offcutId: action.offcutId, quantity: action.quantity, stock: action.stock });
        setModal("place-material");
        break;
      }
      case "dimension-stock":
        openDimensionStock(action.dimensionId, action.groupId, action.quantity);
        break;
      case "cabinet-doors":
        setCabinetPullEdit(undefined);
        setSuggestedCabinetDoors(action);
        setModal("cabinet-doors");
        return;
      case "cabinet-pulls":
        setCabinetPullEdit(action);
        setModal("cabinet-doors");
        return;
      case "scribe-filler":
        setInitialScribePanel(action.panelId ?? selected);
        setModal("scribe-filler");
        return;
      case "cabinet-backing":
        setBackingHeight(action.height);
        setBackingFocus(action.row);
        setModal("cabinet-backing");
        return;
      case "furniture-brace":
        setBraceStart({ sectionId: selectedSectionId ?? undefined, firstId: action.firstId, secondId: action.secondId });
        setModal("furniture-brace");
        return;
      case "drawer-cabinet":
        setDrawerCabinet({ projectId: project.id, request: action.request });
        setModal("drawer-cabinet");
        break;
      case "wall-drywall":
        setAskedDrywall({ projectId: project.id, request: action.request });
        setModal("wall-drywall");
        break;
      case "drawer-box":
        setDrawerBoxRequest({ projectId: project.id, panelIds: action.panelIds, spacers: action.spacers, barPull: action.barPull });
        setRemovalTarget(null);
        setMotionPreview(null);
        setMotionTestSelection(null);
        setStage(null);
        setExplode(false);
        setPanel("motion");
        break;
      case "seat-lid-pair":
        setSeatLidTestRequest({ projectId: project.id, sectionId: action.sectionId, companionSectionId: action.companionSectionId });
        setRemovalTarget(null);
        setMotionPreview(null);
        setMotionTestSelection(null);
        setStage(null);
        setExplode(false);
        setPanel("motion");
        break;
      case "motion-setup":
        setRemovalTarget(null);
        setMotionPreview(null);
        setMotionTestSelection(null);
        setPanel("motion");
        if (action.audit) {
          inspectorFocus.expand();
          requestAnimationFrame(() => {
            const scan = document.querySelector<HTMLDetailsElement>("#motion-interaction-audit");
            if (!scan) return;
            scan.open = true;
            scan.scrollIntoView({ block: "start" });
          });
        }
        break;
      case "sill-gasket":
        setSillGasketFocus((previous) => ({ projectId: project.id, partId: action.partId, nonce: (previous?.nonce ?? 0) + 1 }));
        setPanel("sections");
        inspectorFocus.expand();
        requestAnimationFrame(() => document.getElementById("sill-gasket-planner")?.scrollIntoView({ block: "start" }));
        break;
      case "shorter-motion": {
        const plan = project.motionPlans?.find(({ id }) => id === action.planId);
        const scenario = plan?.testScenarios?.find(({ id }) => id === action.scenarioId);
        if (!plan || (action.scenarioId && !scenario))
          throw Error("This motion test has changed. Explore the question again.");
        const setup = scenario?.setup ?? (action.variant === "saved" ? plan.testSetup : undefined);
        const { review } = runMotionTest(project, plan, setup);
        const trial = review && shorterMotionTrial(project, review, setup);
        if (!trial?.result.review) throw Error("The current model could not verify that shorter travel.");
        setMotionTestSelection({ project, plan, setup: trial.setup, scenarioId: scenario?.id, focusShorterTravel: true, result: trial.result });
        setRemovalTarget(null);
        setMotionPreview({ project, value: trial.result.review.preview(0) });
        setStage(null);
        setExplode(false);
        setPanel("motion");
        inspectorFocus.expand();
        inspectorFocus.scrollRef.current?.scrollTo(0, 0);
        break;
      }
      case "independent-motion": {
        const plan = project.motionPlans?.find(({ id }) => id === action.selectedId);
        const companion = project.motionPlans?.find(({ id }) => id === action.companionId);
        if (!plan || !companion) throw Error("The saved motions changed. Explore the question again.");
        const test = heldInteractionTest(project, plan, companion,
          independentlyMovingContact(project, plan, companion, undefined, action.minimum));
        if (!test?.result.review) throw Error(test?.result.error ?? "This motion finding has changed. Explore the question again.");
        const value = inspectMotionStop(test.result.review, test.inspection.stop, { planId: plan.id, setup: test.setup });
        setMotionTestSelection({ project, ...test });
        setRemovalTarget(null);
        setMotionPreview({ project, value });
        setStage(null);
        setExplode(false);
        setPanel("motion");
        inspectWorkspace();
        break;
      }
      case "motion-gap": {
        const plan = project.motionPlans?.find(({ id }) => id === action.planId);
        const scenario = plan?.testScenarios?.find(({ id }) => id === action.scenarioId);
        if (!plan || (action.scenarioId && !scenario))
          throw Error("This motion test has changed. Explore the question again.");
        const setup = scenario?.setup ?? plan.testSetup;
        const result = runMotionTest(project, plan, setup);
        setMotionTestSelection({ project, plan, setup, scenarioId: scenario?.id, gapPair: action.pair, result });
        setRemovalTarget(null);
        setMotionPreview(result.review ? { project, value: result.review.preview(0) } : null);
        setStage(null);
        setExplode(false);
        setPanel("motion");
        inspectorFocus.expand();
        inspectorFocus.scrollRef.current?.scrollTo(0, 0);
        break;
      }
      case "motion-direction": {
        const plan = project.motionPlans?.find(({ id }) => id === action.planId);
        const scenario = plan?.testScenarios?.find(({ id }) => id === action.scenarioId);
        if (!plan || (action.scenarioId && !scenario) || (action.savedSetup && !plan.testSetup))
          throw Error("The saved motion changed. Explore the question again.");
        const setup = scenario?.setup ?? (action.savedSetup ? plan.testSetup : action.setup) ?? { held: [] };
        const result = runMotionTest(project, plan, setup);
        if (!result.review) throw Error(result.error);
        const stop = motionDirectionLimit(result.review, action.direction);
        if (stop.inspectAt === undefined && result.review.unresolvedIds.length)
          throw Error("Some part profiles could not be checked. Review the motion setup first.");
        const name = scenario?.name ?? action.name ?? `${action.direction === "opening" ? "Opening" : "Closing"} · ${plan.label}`;
        const test = { planId: plan.id, setup, scenarioId: scenario?.id };
        const value = action.approach ? inspectMotionApproach(result.review, stop, test) : inspectMotionStop(result.review, stop, test);
        setMotionTestSelection({ project, plan, setup, scenarioId: scenario?.id, result, inspection: { name, stop, approach: action.approach } });
        setRemovalTarget(null);
        setShownLatchId(null);
        setShownDrawerMountId(null);
        setMotionPreview({ project, value });
        setStage(null);
        setExplode(false);
        setPanel("motion");
        inspectWorkspace();
        break;
      }
      case "drawer-opening": {
        const drawer = project.motionPlans?.find(({ id }) => id === action.drawerId);
        const door = project.motionPlans?.find(({ id }) => id === action.doorId);
        if (drawer?.mechanism.kind !== "slide" || door?.mechanism.kind !== "hinge")
          throw Error("The door or drawer changed. Choose its current motion.");
        const { plan, setup } = action.compareOrder ? doorDrawerOrderSetup(door, drawer)
          : { plan: drawer, setup: { linkedId: door.id, held: [] } };
        setMotionTestSelection({
          project, plan, setup, focusDrawerOpening: !action.compareOrder, focusOrderComparison: action.compareOrder,
          drawerStop: action.stop,
          result: runMotionTest(project, plan, setup),
        });
        setRemovalTarget(null);
        setMotionPreview(null);
        setStage(null);
        setExplode(false);
        setPanel("motion");
        inspectorFocus.scrollRef.current?.scrollTo(0, 0);
        break;
      }
      case "treated-wood":
        setPanel("prep");
        break;
      case "opening-flashing":
        openOpeningFlashing(action.sillId);
        break;
      case "window-wall":
        configureWindowWall(action.command);
        break;
      case "framed-wall":
        startWallTrace("wall", wallTraceFromDimensions(project, action));
        inspectorFocus.expand();
        break;
      case "wall-water":
        setWaterRunTarget(action.runId);
        setModal("wall-water");
        break;
      case "water-fitting":
        setWaterFittingTarget(action.fittingId);
        setWaterFittingTee(!!action.tee);
        setModal("water-fitting");
        break;
      case "subfloor-support":
        if (shownProposal && (action.joistComparison || action.joistDesign))
          openAskedBuildReview({ kind: "floor-load-path", panelId: action.panelId, stageId: action.joistDesign ? "joist-design" : "joists" });
        else openSubfloorReview(action.panelId, action.joists, action.joistSeat, action.joistRestraint, action.joistComparison, action.joistDesign);
        return;
      case "trim-sealant":
        setPanel("materials");
        inspectorFocus.expand();
        requestAnimationFrame(() => {
          const estimate = inspectorFocus.scrollRef.current?.querySelector<HTMLDetailsElement>(".trim-sealant-estimator");
          if (!estimate) return;
          estimate.open = true;
          estimate.scrollIntoView({ block: "start" });
        });
        return;
      case "casing-seal":
        setSelectedSectionId(action.sectionId);
        setModal("casing-seal");
        return;
      case "floor-door-stop":
        setSelectedSectionId(action.sectionId);
        setModal("floor-door-stop");
        return;
      case "door-hardware":
        setSelectedSectionId(action.sectionId);
        setModal("door-hardware");
        return;
      case "bottom-plate-seal":
        setBottomPlateTarget(action.planId);
        setModal("bottom-plate-seal");
        return;
      case "top-plate-seal":
      case "drywall-bottom-plate-seal":
        setTopPlateTarget(action.planId);
        setModal(action.kind);
        return;
      case "rim-air-seal":
        setRimSealTarget(action);
        setModal("rim-air-seal");
        return;
      case "roof-valley":
        setPanel("checks");
        setModal("roof-valley");
        return;
      case "floor-register":
        setStage(null);
        setExplode(false);
        setPanel("checks");
        if (action.planId) setShownFloorRegister({ projectId: project.id, id: action.planId });
        setModal("floor-register");
        break;
      case "hvac-layout":
        if (shownProposal) {
          notify("Apply or discard the Workshop proposal before editing rough-in.", true);
          return;
        }
        setStage(null); setExplode(false); setBlueprint(false);
        if (panel !== "rough-in") setPanel("checks");
        setModal("hvac-layout");
        return;
      case "round-duct":
        setStage(null); setExplode(false); setPanel("checks");
        if (action.runId) setShownRoundDuct({ projectId: project.id, id: action.runId });
        setModal("round-duct");
        return;
      case "round-duct-elbow":
        setStage(null); setExplode(false); setPanel("checks"); setModal("round-duct-elbow");
        return;
      case "round-duct-seal":
        setPanel("checks");
        setModal("round-duct-seal");
        return;
      case "roof-vent-flashing":
        setPanel("checks");
        setModal("roof-vent-flashing");
        return;
      case "plumbing-rough-in":
        openPlumbingRoughIn();
        return;
      case "sink-drain":
        setSinkDrainTarget(action.drainId);
        setModal("sink-drain");
        return;
      case "water-stop":
        setWaterStopTarget(action.stopId);
        setModal("water-stop");
        return;
      case "water-pressure":
        setWaterPressureTarget(action.recordId);
        setModal("water-pressure");
        break;
      case "water-support":
        setModal("water-support");
        break;
      case "greenhouse-weatherseal": {
        const plan = project.motionPlans?.find(({ id }) => id === action.motionId);
        if (!plan) throw Error("This door swing has changed. Explore the question again.");
        setRemovalTarget(null);
        const result = runMotionTest(project, plan);
        setMotionTestSelection({ project, plan, result });
        setMotionPreview(result.review ? { project, value: result.review.preview(0) } : null);
        setStage(null);
        setExplode(false);
        inspectorFocus.scrollRef.current?.scrollTo(0, 0);
        setPanel("motion");
        break;
      }
      case "part":
      case "offcut":
      case "field-treatment":
      case "motion":
      case "lid":
        openBuildPreparationItem(action, false);
        break;
    }
  }
  function reviewConnectionIntent(intent: ConnectionIntent, scope?: ConnectionReviewScope) {
    if (scope) openConnectionReview(scope);
    if (intent.kind === "wood-fastener") openFasteners(intent.planId);
    else if (intent.kind === "partition-nailing") openPartitionNailing(intent.planId);
    else if (intent.kind === "wood-glue") {
      setGlueReview({ projectId: project.id, jointId: intent.planId, nonce: ++connectionNavigationNonce.current });
      setPanel("materials");
      setStage(null);
      setExplode(false);
    }
    else if (intent.kind === "angle-connector") openConnectors(intent.planId);
    else if (intent.kind === "shelf-pin") openAttachments(intent.planId);
    else if (intent.kind === "restraint") { openRestraints(); setReviewedRestraintPlanId(intent.planId); }
    else if (intent.kind === "lid-hinge") {
      setHingeRequest({planId:intent.planId,nonce:++connectionNavigationNonce.current}); setDisplayedHingePlanId(intent.planId); setPanel("hinges"); setStage(null); setExplode(false); setMode("select"); setSelectionScope("part");
    } else { inspectConnectionPiece(intent.activePieceIds[0] ?? intent.pieceIds[0]); setPanel("part"); }
    setReturnToConnections(true);
  }
  function backToConnectionReview() {
    setPanel(liveConnectionContext ? "connections" : "part"); setStage(null); setMode("select");
  }
  function openRemovalTest(topId: string, baseId: string) {
    setRemovalTarget({ projectId: project.id, topId, baseId });
    setMotionPreview(null); setPanel("motion"); setStage(null); setExplode(false);
    setMode("select"); setSelectionScope("part"); setSelectedSectionId(null); setSelected(topId);
  }
  function backFromConnectionReview() {
    const destination = liveConnectionContext?.backPanel ?? "checks";
    const floorBase = destination === "sections" && project.sections.find((section) =>
      section.id === liveConnectionContext?.scope.ownerId && section.generator?.type === "foundation");
    if (floorBase) setSelectedSectionId(floorBase.id);
    if (liveConnectionContext?.scope.stepId && project.steps.some((step) => step.id === liveConnectionContext.scope.stepId)) setStepId(liveConnectionContext.scope.stepId);
    setReturnToConnections(false); setPanel(destination);
  }
  function scopeForGuideIntent(intent?: ConnectionIntent): ConnectionReviewScope {
    const step = project.steps.find((step) => step.id === stepId) ?? project.steps[0];
    if (step.generated?.kind === "assembly-stage") return {title:step.title,memberIds:step.generated.memberIds,ownerId:step.generated.planId,stageKey:step.generated.stageKey,stepId:step.id};
    return {title:step.title,memberIds:intent?.pieceIds ?? project.pieces.filter((piece) => piece.stepId === step.id && !piece.offcut).map((piece) => piece.id),stepId:step.id};
  }
  const change = useCallback((update: Project | ((p: Project) => Project)) => {
    if (fittedDraftDirtyRef.current)
      throw Error("Add or cancel the fitted-stock draft before changing project parts.");
    draftTouched.current = true;
    const proposal =
      typeof update === "function" ? update(current.current) : update;
    const next = projectSchema.parse(
      ensurePartLabels(
        recordChanges(current.current, reconcileSections(refreshSourcedDrywall(current.current, proposal))),
      ),
    );
    undoStack.current.push(current.current);
    if (undoStack.current.length > 60) undoStack.current.shift();
    redoStack.current = [];
    setProject(next);
    setSaved(false);
    return next;
  }, []);
  const safe = (fn: () => void) => {
    try {
      fn();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Something went wrong", true);
    }
  };
  function clearMeasurement() {
    setMeasurement({ a: null, b: null });
    setActiveDimensionId(null);
  }
  function openDimensionStock(dimensionId: string, groupId = "framing-2x4", quantity = 1) {
    if (!canLeaveWorkingDraft()) return;
    const live = current.current;
    const dimension = workspaceDimensionForCut(live, dimensionId);
    const group = dimensionLumberGroups.find(({ id }) => id === groupId);
    if (!group) throw Error("Choose a cuttable lumber type.");
    setPendingMaterial({ projectId: live.id, group, dimension, finishedLength: dimension.length,
      measuredLength: dimension.length, quantity });
    setModal("place-material");
  }
  function pickMeasurementPoint(point: V3, picked?: WorkspaceDimensionAnchor) {
    const anchor = picked && canLinkDimensionPoint(project, picked) ? picked : undefined;
    if (measurement.issues.length) {
      const end = !measurement.a ? "a" : "b";
      setMeasurement((previous) => ({
        ...previous, [end]: point, anchors: { ...previous.anchors, [end]: anchor },
      }));
      return;
    }
    setActiveDimensionId(null);
    setMeasurement((previous) =>
      !previous.a || previous.b
        ? { a: point, b: null, anchors: { a: anchor }, followParts: previous.followParts }
        : { ...previous, b: point, anchors: { ...previous.anchors, b: anchor } },
    );
  }
  function followMeasurementParts(followParts: boolean) {
    setMeasurement((previous) => ({
      ...previous,
      a: measurement.a ?? previous.a,
      b: measurement.b ?? previous.b,
      followParts,
    }));
  }
  function saveDimension(name: string) {
    const { a, b } = measurement;
    if (!a || !b) return;
    const id = activeDimension?.id ?? uid();
    const anchors = dimensionDraft.followParts && dimensionDraft.anchors;
    const mark = { id, name, a, b, ...(anchors && (anchors.a || anchors.b) ? { anchors } : {}) };
    change((live) => {
      const marks = live.workspaceDimensions ?? [];
      return { ...live, workspaceDimensions: activeDimension
        ? marks.map((entry) => entry.id === id ? mark : entry)
        : [...marks, mark] };
    });
    setActiveDimensionId(id);
    notify(activeDimension ? "Dimension updated." : "Dimension added to the project and build guide.");
  }
  function removeDimension(id: string) {
    change((live) => ({
      ...live, workspaceDimensions: live.workspaceDimensions?.filter((mark) => mark.id !== id),
    }));
    if (activeDimensionId === id) clearMeasurement();
    notify("Dimension removed.");
  }
  function changeBlueprintDimensions(update: (marks: readonly BlueprintDimension[]) => BlueprintDimension[]) {
    const revise = (live: Project) => ({
      ...live,
      blueprintDimensions: blueprintDimensionsSchema.parse(update(live.blueprintDimensions ?? [])),
    });
    if (activeChatDraft && shownProposal) {
      if (!sameWorkshopSource(activeChatDraft.source, current.current))
        throw Error("The project changed. Reopen the proposal before saving dimensions.");
      draftTouched.current = true;
      setChatDraft({ ...activeChatDraft, value: { ...shownProposal, project: revise(shownProposal.project) } });
    } else change(revise);
  }
  useEffect(() => {
    api("/api/health")
      .then(setHealth)
      .catch(() =>
        notify(
          "Server is unavailable. Your browser draft is still accessible.",
          true,
        ),
      );
  }, []);
  const flushBrowserDraft = useCallback(() => {
    const snapshot = latestBrowserDraft.current;
    if (!pendingBrowserWrite.current || !snapshot) return;
    pendingBrowserWrite.current = false;
    try {
      writeBrowserDraft(localStorage, DRAFT_KEY, snapshot);
    } catch {
      if (snapshot.proposal) {
        try {
          const { proposal: _preview, ...working } = snapshot;
          writeBrowserDraft(localStorage, DRAFT_KEY, working);
          setToast({ text: "The project was saved in this browser. Storage could not fit the open preview.", error: true });
          return;
        } catch {
          // The project itself could not be stored.
        }
      }
      setToast({ text: "Could not save the browser draft. Export your project to keep a copy.", error: true });
    }
  }, []);
  const libraryRevision = revision.current;
  useLayoutEffect(() => {
    if (!draftTouched.current) return;
    const proposal = chatDraft && sameWorkshopSource(chatDraft.source, project)
      ? { threadId: chatDraft.threadId, value: { ...chatDraft.value, structuralReview: undefined, buildReview: undefined } } : undefined;
    const latest = latestBrowserDraft.current;
    const snapshot: BrowserDraft = {
      project, revision: libraryRevision, saved, proposal,
      view: {
        showModelMeasurements,
        selectedPartIds: selected && !selectedSectionId ? chatPicked.at(-1) === selected ? chatPicked : [selected] : [],
        selectedSectionId, threadId, previewPartIds: proposal ? draftPicked : [],
      },
    };
    const unchanged = latest?.project === project && latest.revision === libraryRevision && latest.saved === saved &&
        latest.proposal?.value === proposal?.value && latest.proposal?.threadId === proposal?.threadId &&
        JSON.stringify(latest.view) === JSON.stringify(snapshot.view);
    if (!unchanged) {
      latestBrowserDraft.current = snapshot;
      if (!latest && boot.resume && project === boot.project) return;
      pendingBrowserWrite.current = true;
    }
    if (!pendingBrowserWrite.current) return;
    const timer = setTimeout(flushBrowserDraft, 350);
    return () => clearTimeout(timer);
  }, [project, libraryRevision, saved, chatDraft, showModelMeasurements, selected, selectedSectionId, chatPicked, threadId, draftPicked, boot, flushBrowserDraft]);
  useEffect(() => {
    const flushWhenHidden = () => {
      if (document.visibilityState === "hidden") flushBrowserDraft();
    };
    window.addEventListener("pagehide", flushBrowserDraft);
    document.addEventListener("visibilitychange", flushWhenHidden);
    return () => {
      window.removeEventListener("pagehide", flushBrowserDraft);
      document.removeEventListener("visibilitychange", flushWhenHidden);
      flushBrowserDraft();
    };
  }, [flushBrowserDraft]);
  useEffect(() => {
    if (modal === "projects") setDraftRecoveries(recoverableDrafts());
  }, [modal]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(timer);
  }, [toast]);
  const undo = () => {
    if (!canLeaveWorkingDraft()) return;
    const previous = undoStack.current.pop();
    if (previous) {
      redoStack.current.push(current.current);
      draftTouched.current = true;
      setProject(retainConnectorLabelHistory(retainHingeLabelHistory(retainFastenerLabelHistory(retainPartLabelHistory(previous, current.current), current.current), current.current), current.current));
      setSaved(false);
      force((n) => n + 1);
      setSelected(null);
      setSelectedSectionId(null);
      setStage(null);
      setEntrancePick(null);
      setPickedEntrance(null);
      if (mode === "fastener") setMode("select");
    }
  };
  const redo = () => {
    if (!canLeaveWorkingDraft()) return;
    const next = redoStack.current.pop();
    if (next) {
      undoStack.current.push(current.current);
      draftTouched.current = true;
      setProject(retainConnectorLabelHistory(retainHingeLabelHistory(retainFastenerLabelHistory(retainPartLabelHistory(next, current.current), current.current), current.current), current.current));
      setSaved(false);
      force((n) => n + 1);
      setSelected(null);
      setSelectedSectionId(null);
      setStage(null);
      setEntrancePick(null);
      setPickedEntrance(null);
      if (mode === "fastener") setMode("select");
    }
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (workshopWindow.current?.open) {
        if (e.key === "Escape" && workshopWindow.current.classList.contains("plumbing-rough-in-backdrop")) {
          e.preventDefault();
          setModal(null);
          setMode("select");
        }
        return;
      }
      if (e.target instanceof Element && e.target.closest("dialog")) return;
      if (e.key === "Escape" && exportWindow.current?.matches(":popover-open")) return;
      // The mounted inspector owns its keyboard while focused. Its Escape handler
      // closes only the overlay, preserving measurement/tool state underneath.
      if (inspectorFocus.active.current) {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") e.preventDefault();
        return;
      }
      if (e.key === "Escape") {
        setModal(null);
        setMode("select");
        setSectionPartPick(null);
        setFacePlacement(null);
        setPartElevation(null);
        setSectionTranslation(null);
        setSupportTraceFocus(null);
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        (document.activeElement as HTMLElement)?.blur();
        setTimeout(() => document.getElementById("save-project")?.click(), 0);
      }
      if (
        (e.target as HTMLElement).closest(
          "input,textarea,select,[contenteditable]",
        )
      )
        return;
      if ((e.metaKey || e.ctrlKey) && ["c","v","d"].includes(e.key.toLowerCase())) {
        const action=e.key.toLowerCase()==="c"?objectActions.current.copy:e.key.toLowerCase()==="v"?objectActions.current.paste:objectActions.current.duplicate;
        if(action&&!window.getSelection()?.toString()){e.preventDefault();action();}return;
      }
      if(e.altKey&&["ArrowUp","ArrowDown"].includes(e.key)){e.preventDefault();objectActions.current.nudge?.(e.key==="ArrowUp"?1:-1);return;}
      if(e.key.toLowerCase()==="l")setMode("lift");
      if ((e.metaKey || e.ctrlKey) && e.key === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
      if (e.key.toLowerCase() === "v") {
        setMode("select");
        setSelectionScope("part");
        setSelectedSectionId(null);
      }
      if (e.key.toLowerCase() === "m") setMode("move");
      if (e.key.toLowerCase() === "r") setMode("rotate");
      if (e.key.toLowerCase() === "d") {
        setMode("measure");
        setStage(null);
        setExplode(false);
      }
      if (e.key.toLowerCase() === "c")
        document.querySelector<HTMLButtonElement>("[data-cut-part]")?.click();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const woodSupport = useMemo(() => reviewWoodSupport(project), [project]);
  const piece = project.pieces.find((p) => p.id === selected),
    selectedOffcut = piece?.offcut ? piece : null,
    offcutCount = project.pieces.filter((part) => part.offcut).length,
    currentStep =
      project.steps.find((s) => s.id === stepId) ?? project.steps[0],
    findings = useMemo(() => validate(project, woodSupport), [project, inventoryTick, woodSupport]),
    rows = useMemo(() => bom(project), [project, inventoryTick]),
    supplyPurchases = useMemo(
      () => supplyRows(project),
      [project, inventoryTick],
    );
  const cutSequences = useMemo(() => stockCutSequences(project, rows), [project, rows]);
  const plumbingPathProject = stage === null && !explode && (modal === "plumbing-rough-in"
    ? plumbingDraft?.basis === project ? plumbingDraft.preview : project
    : panel === "checks" && shownPlumbing === project.id ? project : undefined);
  const plumbingPaths = useMemo(() => plumbingPathProject && plumbingPathProject.plumbingFixture
    ? plumbingPreviewPaths(plumbingPathProject, plumbingPathProject.plumbingFixture) : undefined, [plumbingPathProject]);
  const selectedCutReview = useMemo(() => {
    if (!piece || !(piece.cutPlanes.length || piece.roundOpenings?.length || piece.rectangularOpenings?.length)) return;
    const context = floorJoistCutContext(project, piece.id);
    return context && reviewJoistCuts(piece, context);
  }, [project, piece]);
  const rectangularCutList = useMemo(() => exportOpen ? exportCutList(project) : null, [exportOpen, project]);
  const snapshotExport = useMemo(
    () => exportOpen ? storeSnapshotFile(project) : null,
    [exportOpen, project, inventoryTick],
  );
  const pricing = useMemo(
    () => projectPricingCoverage(project, rows, supplyPurchases),
    [project, rows, supplyPurchases],
  );
  const pricedTools = supplyPurchases.filter((row) => row.isTool && row.total !== null);
  const glazingEstimate = useMemo(() => sunliteTakeoff(project), [project]);
  const glazingTape = useMemo(() => reviewSunliteTape(project, glazingEstimate), [project, glazingEstimate]);
  const bandingGuide = useMemo(() => reviewEdgeBanding(project), [project]);
  const shownBandingEdge = panel === "materials" && bandingMark?.project === project ? bandingMark.edge : null;
  const glazingThermal = useMemo(() => sunliteThermalReview(project), [project]);
  const glazingMounts = useMemo(() => reviewSunliteMounts(project), [project]);
  const roofBacking = useMemo(() => reviewSunliteRoofBacking(project), [project]);
  const printRoofBacking = roofBacking.flatMap(roofBackingGuideLines);
  const ventBacking = useMemo(() => reviewGreenhouseVentBacking(project), [project]);
  const printVentBacking = ventBacking.flatMap((review) => ventBackingGuideLines(project, review));
  const panelReviews = useMemo(() => reviewPanelBearing(project), [project]);
  const printPanelBearing = useMemo(() => panelBearingGuideLines(project, panelReviews, woodSupport), [project, panelReviews, woodSupport]);
  const printShelfSag = useMemo(() => shelfSagGuideLines(project, panelReviews), [project, panelReviews]);
  const printShelfDividers = useMemo(() => shelfDividerGuideLines(project, panelReviews), [project, panelReviews]);
  const sagPanel = useMemo(() => {
    if (panel !== "part" || !piece) return null;
    const known = panelReviews.find((row) => row.piece.id === piece.id);
    const row = known ?? (isHorizontalPanel(piece) ? reviewPanelBearing(project, undefined, piece.id).find((item) => item.piece.id === piece.id) : undefined);
    return row?.role === "shelf" || project.shelfSagPlans?.some(({ pieceId }) => pieceId === piece.id)
      ? { row, pieceId: piece.id } : null;
  }, [panel, piece, panelReviews, project]);
  const printWoodSupport = useMemo(() => woodSupportGuideLines(project, woodSupport), [project, woodSupport]);
  const printGravityBearing = useMemo(() => gravityBearingGuideLines(project, woodSupport), [project, woodSupport]);
  const selectedBearingFocus = gravityBearingFocus?.projectId === project.id && gravityBearingFocus.pieceId === piece?.id
    ? gravityBearingFocus : undefined;
  const roofBearing = useMemo(() => reviewGreenhouseRafterBearing(project), [project]);
  const printRafterBearing = rafterBearingGuideLines(project, roofBearing);
  const glazingProfiles = useMemo(() => reviewSunliteProfiles(project, glazingEstimate), [project, glazingEstimate]);
  const shownProfileRun = panel === "materials" ? glazingEstimate?.profileRuns.find((run) => run.id === shownProfileRunId) : undefined;
  function showGlazingRun(id: string | null) {
    setShownProfileRunId(id);
    if (!id) return;
    setBandingMark(null);
    setStage(null);
    setExplode(false);
    inspectWorkspace();
  }
  const rodBrackets = useMemo(() => rodBracketPurchases(project), [project]);
  const everbiltRodBrackets = useMemo(() => everbiltRodBracketPurchases(project), [project]);
  const rodFlanges = useMemo(() => rodFlangePurchases(project), [project]);
  const rodSockets = useMemo(() => rodSocketPurchases(project), [project]);
  const saunaSourcing = harviaKit;
  const saunaHeaterStock = useMemo(() => saunaHeaterPurchases(project, saunaSourcing.productId), [project, saunaSourcing]);
  const printSaunaHeater = useMemo(() => saunaHeaterGuideLines(project), [project]);
  const printSaunaVentilation = useMemo(() => saunaVentilationGuideLines(project), [project]);
  const printSaunaBench = useMemo(() => saunaBenchGuideLines(project), [project]);
  const printCaseworkTipUp = useMemo(() => caseworkTipUpGuideLines(project), [project]);
  const printDrawerBalance = useMemo(() => drawerBalanceGuideLines(project), [project]);
  const printInstallationRoutes = useMemo(() => installationRouteGuideLines(project), [project]);
  const printSaunaBenchTravel = useMemo(() => saunaBenchTravelGuideLines(project), [project]);
  const printSaunaWalls = useMemo(() => saunaWallGuideLines(project), [project]);
  const printSaunaCeiling = useMemo(() => saunaCeilingGuideLines(project), [project]);
  const liningBackingLines = useMemo(() => saunaLiningGuideLines(project), [project]);
  const liningBackingContent = liningBackingLines.length > 0 && (
    <>
      <ul>{liningBackingLines.map((line) => <li key={line}>{line}</li>)}</ul>
      <p>{saunaLiningScope}</p>
      <p>{saunaLiningTools}</p>
      <ul>{saunaLiningSources.map(([name, url]) => <li key={url}><a href={url} target="_blank" rel="noreferrer">{name}</a></li>)}</ul>
    </>
  );
  const eaveBlock = panel === "checks" && eaveBlockDraft?.project === project ? eaveBlockDraft.fit : null;
  const eaveBlockArea = useMemo(() => eaveBlock?.outlines.length ? {
    kind: "eave-block-preview" as const,
    outlines: eaveBlock.outlines,
    label: "fits" in eaveBlock
      ? `Eave block preview · ${eaveBlock.fits.length} fitted`
      : `Eave block preview · ${partLabel(project, eaveBlock.rafterId)}`,
    labelPoint: eaveBlock.point,
  } : undefined, [eaveBlock, project]);
  const shelfDivider = panel === "part" && shelfDividerDraft?.project === project && shelfDividerDraft.fit.shelfId === selected
    ? shelfDividerDraft.fit : null;
  const shelfDividerArea = useMemo(() => shelfDivider ? {
    kind: "shelf-divider-preview" as const,
    outlines: shelfDivider.outlines,
    referenceLines: [shelfDivider.datum],
    label: "Shelf divider preview",
    labelPoint: shelfDivider.divider.position,
  } : undefined, [shelfDivider]);
  const areaFinding = panel === "checks" && shownAreaFinding?.project === project
    ? findings.find((finding) => finding.id === shownAreaFinding.id) : undefined;
  const supportTargets = useMemo(() => {
    if (panel === "part" && selected && woodSupport.has(selected))
      return stationarySupportStops(project, woodSupportBreaks(woodSupport, selected), woodSupport);
    if (areaFinding?.area?.kind !== "panel-floor-bearing" || areaFinding.severity !== "warning") return [];
    const row = panelReviews.find(({ piece }) => piece.id === areaFinding.pieceId);
    const floor = row && panelFloorBearing(row, woodSupport);
    return stationarySupportStops(project, floor?.stops ?? [], woodSupport);
  }, [areaFinding, panel, panelReviews, project, selected, woodSupport]);
  const supportTargetId = panel === "part" ? selected : areaFinding?.pieceId;
  const supportBlock = supportTargets.length && supportBlockDraft?.project === project &&
    supportBlockDraft.fit.target.id === supportTargetId &&
    supportBlockDraft.fit.target.kind === (panel === "part" ? "part" : "panel") ? supportBlockDraft.fit : null;
  function previewSupportFit(fit: PanelSupportBlockPreview | null) {
    setSupportBlockDraft(fit ? { project, fit } : null);
    if (!fit) return;
    setStage(null);
    setExplode(false);
    setView((previous) => ({ preset: "iso", nonce: previous.nonce + 1 }));
    inspectWorkspace();
  }
  function addSupportFit(fit: PanelSupportBlockPreview, reviewJoints = false) {
    safe(() => {
      if (supportBlockDraft?.project !== current.current || supportBlockDraft.fit !== fit)
        throw Error("The build changed. Preview the support block again.");
      if (fit.motionConflicts.length) throw Error("Resolve the modeled movement conflict before adding this block.");
      const next = change(fit.project);
      setSupportBlockDraft(null);
      if (reviewJoints) {
        openConnectionReview({ title: `Bearing joints for ${partLabel(next, fit.block.id)}`,
          memberIds: [fit.block.id], bearingPartId: fit.block.id });
        inspectorFocus.expand();
      }
      notify(reviewJoints ? "Support block added." : "Support block added. Review its joints in build preparation.");
    });
  }
  const supportBlockArea = useMemo(() => supportBlock ? {
    kind: "support-block-preview" as const,
    outlines: supportBlock.outlines,
    referenceLines: supportBlock.offset.some((value) => Math.abs(value) > 1e-7) ? [supportBlock.datum] : undefined,
    label: supportBlock.motionConflicts.length ? "Support block · motion conflict" : "Support block preview",
    labelPoint: supportBlock.block.position,
    tone: supportBlock.motionConflicts.length ? undefined : "reference" as const,
  } : undefined, [supportBlock]);
  const roofDeckBlock = roofDeckBlockDraft?.project === project && roofDeckBlockDraft.fit.jointId === areaFinding?.id
    ? roofDeckBlockDraft.fit : null;
  const firstRoofBlock = roofDeckBlock?.fits[0];
  const roofDeckBlockArea = roofDeckBlock && firstRoofBlock ? {
    kind: "support-block-preview" as const,
    outlines: roofDeckBlock.outlines,
    label: roofDeckBlock.fits.length > 1 ? `Roof deck blocking preview · ${roofDeckBlock.fits.length} bays` : "Roof deck blocking preview",
    labelPoint: firstRoofBlock.block.position,
    tone: "reference" as const,
  } : undefined;
  function previewRoofDeckFit(fit: RoofDeckBlockingPreview | null) {
    setRoofDeckBlockDraft(fit ? { project, fit } : null);
    if (fit) inspectWorkspace();
  }
  function addRoofDeckFit(fit: RoofDeckBlockingPreview, reviewJoints: boolean) {
    safe(() => {
      if (roofDeckBlockDraft?.project !== current.current || roofDeckBlockDraft.fit !== fit)
        throw Error("The roof layout changed. Preview the blocking again.");
      if (!fit.fits.length) throw Error("Preview a bay that can accept blocking.");
      change(fit.project);
      setRoofDeckBlockDraft(null);
      if (reviewJoints) {
        openConnectionReview({ title: "Roof blocking connections",
          memberIds: [...new Set(fit.fits.flatMap(({ block, rafters }) => [block.id, ...rafters]))] });
        inspectorFocus.expand();
      }
      notify(fit.fits.length === 1
        ? "Roof deck blocking added. The cut is in the build guide."
        : `${fit.fits.length} roof blocks added. The cuts are in the build guide.`);
    });
  }
  const subfloorBlock = panel === "sections" && subfloorBlockDraft?.project === project &&
    shownSubfloor?.panelId === subfloorBlockDraft.fit.panelId ? subfloorBlockDraft.fit : null;
  const subfloorBlockArea = subfloorBlock ? {
    kind: "subfloor-block-preview" as const,
    outlines: subfloorBlock.outlines,
    label: `Blocking preview · ${subfloorBlock.bay.edge}`,
    labelPoint: subfloorBlock.block.position,
    tone: subfloorBlock.motionConflicts.length ? undefined : "reference" as const,
  } : undefined;
  const currentCutSources = useMemo(() => inspectCutStock(project), [project]);
  const treatmentGeometry = useMemo(() =>
    panel === "part" && piece
      ? fieldTreatmentGeometry(piece, !!piece.cutStock && currentCutSources.valid.has(piece.cutStock.id))
      : null,
  [panel, piece, currentCutSources]);
  const showingFieldTreatment = !!treatmentGeometry && shownFieldTreatment?.projectId === project.id && shownFieldTreatment.pieceId === piece?.id;
  const treatmentArea = useMemo(() => {
    if (!showingFieldTreatment || !piece || !treatmentGeometry) return;
    const { max } = bounds(piece);
    return {
      kind: "field-treatment" as const,
      outlines: treatmentGeometry.faces.map((face) => face.map((v) =>
        rotate(v, piece.rotation).map((coordinate, axis) => coordinate + piece.position[axis]) as V3)),
      label: `Field treatment · ${formatCoverageArea(treatmentGeometry.squareInches)}`,
      labelPoint: [piece.position[0], max[1] + 1.5, piece.position[2]] as V3,
    };
  }, [showingFieldTreatment, piece, treatmentGeometry]);
  const shownCheckArea = treatmentArea ?? subfloorBlockArea ?? shelfDividerArea ?? eaveBlockArea ?? supportBlockArea ?? roofDeckBlockArea ?? areaFinding?.area;
  const supportTraceActive = supportTraceFocus !== null &&
    supportTraceFocus.project === project && supportTraceFocus.pieceId === selected &&
    panel === "part" && mode === "select" && stage === null && !explode &&
    !shownCheckArea && !facePlacementPreview;
  const supportTrace = useMemo(() =>
    supportTraceActive && selected ? woodSupportTrace(project, woodSupport, selected) : null,
  [supportTraceActive, selected, project, woodSupport]);
  useEffect(() => {
    if (supportTraceFocus && !supportTraceActive) setSupportTraceFocus(null);
  }, [supportTraceFocus, supportTraceActive]);
  function toggleSupportTrace(pieceId: string) {
    if (supportTraceActive) {
      setSupportTraceFocus(null);
      return;
    }
    setFacePlacement(null);
    setShownAreaFinding(null);
    setShownFieldTreatment(null);
    setSupportBlockDraft(null);
    setShelfDividerDraft(null);
    setMode("select");
    setStage(null);
    setExplode(false);
    setView((previous) => ({ preset: "iso", nonce: previous.nonce + 1 }));
    setSupportTraceFocus({ project, pieceId });
    inspectWorkspace();
  }
  const activeGuidePart = panel === "step" && guidePartFocus?.project === project &&
    stage !== null && project.steps[stage]?.id === guidePartFocus.row.stepId && currentStep.id === guidePartFocus.row.stepId
    ? guidePartFocus : null;
  const workspaceReviewActive = travelPreviewActive || !!shownCheckArea || !!activeGuidePart || !!partElevationPreview;
  useEffect(() => {
    if (guidePartFocus?.project && guidePartFocus.project !== project) {
      setGuidePartFocus(null);
      setStage(null);
    }
  }, [project, guidePartFocus]);
  const shownSaunaHeater = useMemo(() =>
    panel === "sections" && shownSaunaHeaterId ? saunaHeaterReview(project, shownSaunaHeaterId) : null,
  [panel, project, shownSaunaHeaterId]);
  const shownSaunaVentilation = useMemo(() => {
    const plan = project.saunaVentilationPlans?.find((row) => row.roomId === shownSaunaVentilationId);
    return panel === "sections" && plan ? saunaVentilationReview(project, plan) : null;
  }, [panel, project, shownSaunaVentilationId]);
  const reviewScenarios = panel === "prep" || exportOpen || printingGuide;
  const motionReviews = useMemo(
    () => projectMotionReviews(project, reviewScenarios),
    [project, reviewScenarios],
  );
  const reviewLids = hasOpeningLid &&
    (panel === "prep" || panel === "lid-travel" || exportOpen || printingGuide);
  const lidTravelChecks = useMemo(
    () => reviewLids ? projectLidTravelChecks(project) : [],
    [project, reviewLids],
  );
  const preparingMotionExport = exportOpen || printingGuide;
  const printMotions = useMemo(
    () => motionReviewLines(project, motionReviews, preparingMotionExport),
    [project, motionReviews, preparingMotionExport],
  );
  const printGreenhouseLatch = useMemo(() => greenhouseLatchGuideLines(project), [project]);
  const printDoorStops = useMemo(() => greenhouseDoorStopGuideLines(project), [project]);
  const printDoorSeals = useMemo(() => greenhouseDoorSealGuideLines(project), [project]);
  const printRodFits = useMemo(() => rodFitGuideLines(project), [project]);
  const toolsReview = useMemo(
    () => toolChecklist(project, selectedToolsForProject(project).tools),
    [project],
  );
  const guideReady = guideIsCurrent(project);
  const aduReview = useMemo(() => reviewAduWorkflow(project), [project]);
  const hasBuildParts = project.pieces.some((part) => !part.offcut) || !!project.paintPlans?.length;
  const connectionReview = useMemo(() => connectionCoverage(project), [project]);
  const woodJointDetails = useMemo(() => woodJointDecisionEntries(project), [project]);
  const sillGasketReview = useMemo(() => reviewSillGaskets(project), [project]);
  const openingFlashingReview = useMemo(() => reviewOpeningFlashings(project), [project]);
  const visibleSubfloor = useMemo(() => {
    if (shownSubfloor?.projectId !== project.id || panel !== "sections") return undefined;
    return subfloorReviews(project, [shownSubfloor.panelId])[0];
  }, [panel, project, shownSubfloor]);
  const visibleAdhesive = useMemo(() => shownSubfloor?.view === "adhesive" && visibleSubfloor
    ? reviewSubfloorAdhesive(project, visibleSubfloor) : undefined, [project, visibleSubfloor, shownSubfloor]);
  const visibleNails = useMemo(() => {
    const schedule = shownSubfloor?.view;
    if (visibleSubfloor && (schedule === "deformed-6d" || schedule === "common-8d"))
      return reviewSubfloorFastening(project, visibleSubfloor, schedule);
  }, [project, visibleSubfloor, shownSubfloor]);
  const visibleJoists = useMemo(() => shownSubfloor?.view === "joists" && visibleSubfloor
    ? reviewSubfloorJoists(project, visibleSubfloor, shownSubfloor.joists) : undefined, [project, visibleSubfloor, shownSubfloor]);
  const visibleSubfloorJoint = shownSubfloor?.view === "joint"
    ? visibleSubfloor?.layout?.joints.find(({ key }) => key === shownSubfloor.jointKey) : undefined;
  function showSubfloor(
    panelId: string, view: "support" | "adhesive" | "joists" | "joint" | SubfloorNailSchedule = "support",
    joists?: SubfloorJoistSpanInput | null, jointKey?: string,
  ) {
    setSubfloorBlockDraft(null);
    if (guidePartFocus) exitGuidePartView();
    setShownSubfloor({ projectId: project.id, panelId, view, joists, jointKey });
    setShownPlateSeal(null);
    setShownSillGasketId(null);
    setStage(null);
    setExplode(false);
    setMotionPreview(null);
    setLidMotionPreview(null);
    setSectionMotionPreview(null);
    setPanel("sections");
    setModal(null);
    if (view === "joint") setView((previous) => ({ preset: "top", nonce: previous.nonce + 1 }));
    inspectWorkspace();
  }
  const visibleBottomPlate = useMemo(() => shownPlateSeal?.projectId === project.id && panel === "sections" && !shownPlateSeal.drywallFace
    ? bottomPlateSealReviews(project).find(({ record }) => record.id === shownPlateSeal.id) : undefined,
    [panel, project, shownPlateSeal]);
  const visibleDrywallPlate = useMemo(() => shownPlateSeal?.projectId === project.id && panel === "sections" && shownPlateSeal.drywallFace
    ? topPlateSealReviews(project, shownPlateSeal.drywallFace).find(({ record }) => record.id === shownPlateSeal.id) : undefined,
    [panel, project, shownPlateSeal]);
  const visiblePlateSeal = visibleDrywallPlate ?? visibleBottomPlate;
  function showPlateSeal(id: string, drywallFace?: DrywallPlateFace) {
    if (guidePartFocus) exitGuidePartView();
    setShownSubfloor(null);
    setShownPlateSeal({ projectId: project.id, id, drywallFace });
    setShownSillGasketId(null);
    setStage(null);
    setExplode(false);
    setMotionPreview(null);
    setLidMotionPreview(null);
    setSectionMotionPreview(null);
    setPanel("sections");
    setModal(null);
    inspectWorkspace();
  }
  const shownSillGasket = sillGasketReview.rows.find(({ plan }) => plan.partId === shownSillGasketId);
  const rimSealReview = useMemo(() => reviewRimAirSeals(project), [project]);
  const visibleRimSeal = panel === "sections" && shownRimSeal?.projectId === project.id
    ? rimSealReview.rows.find(({ plan, issues }) => !issues.length && rimAirSealKey(plan.input) === shownRimSeal.key) : undefined;
  const roofValleyMarker = useMemo(() => shownRoofValley?.projectId === project.id
    ? modeledRoofValleys(project).find(({ id, issue }) => id === shownRoofValley.id && !issue) : undefined,
  [project, shownRoofValley]);
  const floorRegisterMarker = useMemo(() => shownFloorRegister?.projectId === project.id
    ? floorRegisterReviews(project).find(({ plan, issue }) => plan.id === shownFloorRegister.id && !issue)?.layout
    : undefined, [project, shownFloorRegister]);
  const savedHvacOverlay = useMemo(() => panel === "checks" && shownHvac?.projectId === project.id
    ? { records: hvacRoughInRecords(project), focused: shownHvac.focus ? [`hvac:${shownHvac.focus}`] : undefined }
    : undefined, [project, panel, shownHvac]);
  const hvacOverlay = modal === "hvac-layout"
    ? hvacPreview?.source === project
      ? { records: hvacPreview.records, focused: hvacPreview.focus ? [`hvac:${hvacPreview.focus}`] :
          hvacPreview.records.filter(({ findings }) => findings.length > 0).map(({ id }) => `hvac:${id}`) }
      : undefined
    : savedHvacOverlay;
  const roundDuctMarker = useMemo(() => {
    if (shownRoundDuct?.projectId !== project.id) return undefined;
    const run = project.roundDuctRuns?.find(({ id }) => id === shownRoundDuct.id);
    return run ? previewRoundDuct(project, run.input, run.id) : undefined;
  }, [project, shownRoundDuct]);
  const ductElbowMarker = useMemo(() => {
    if (shownDuctElbow?.projectId !== project.id) return undefined;
    const saved = project.roundDuctElbows?.find(({ id }) => id === shownDuctElbow.id);
    return saved ? previewRoundDuctElbow(project, saved.input, saved.id) : undefined;
  }, [project, shownDuctElbow]);
  const roofVentMarker = useMemo(() => shownRoofVent?.projectId === project.id
    ? roofVentFlashingReviews(project).find(({ plan, issue }) => plan.id === shownRoofVent.id && !issue)?.geometry : undefined,
  [project, shownRoofVent]);
  const bearingReview = useMemo(() => bearingConnections(project, woodSupport, connectionReview), [project, woodSupport, connectionReview]);
  const supportBlockJoints = useMemo(() => fittedSupportBlockJoints(project, woodSupport, bearingReview, woodJointDetails),
    [project, woodSupport, bearingReview, woodJointDetails]);
  const needsWoodContacts = panel === "prep" || exportOpen || printingGuide ||
    (panel === "connections" && !!liveConnectionContext?.scope.modeledContactList);
  const modeledContacts = useMemo(() => needsWoodContacts
    ? reviewModeledWoodContacts(project, connectionReview, bearingReview, woodJointDetails) : undefined,
  [project, connectionReview, bearingReview, woodJointDetails, needsWoodContacts]);
  const preparation = useMemo(() => buildPreparation(project, {
    stock: rows,
    supplies: supplyPurchases,
    sequences: cutSequences,
    connections: connectionReview,
    woodContacts: modeledContacts,
    supportBlockJoints,
    findings,
    motions: motionReviews,
    lids: lidTravelChecks,
    handoff: project.retailer === "lowes" ? undefined : homeDepotShoppingList(project, rows, supplyPurchases),
  }).filter(({ id }) => guideReady || id !== "order"), [project, rows, supplyPurchases, cutSequences, connectionReview, modeledContacts, supportBlockJoints, findings, motionReviews, lidTravelChecks, guideReady]);
  const selectedTreatment = panel === "part"
    ? preparation.find(({ id }) => id === "treated-wood")?.items.find(({ id }) => id === selected)
    : undefined;
  const activeRemovalContact = activeRemoval
    ? bearingReview.pairs.find(({ top, base }) => top.id === activeRemoval.topId && base.id === activeRemoval.baseId)
    : undefined;
  const printBearingConnections = useMemo(() => bearingConnectionGuideLines(project, bearingReview, connectionReview), [project, bearingReview, connectionReview]);
  const canReviewConnections = !!(connectionReview.parts.length || connectionReview.intents.length || bearingReview.withoutContact.length);
  const printRoofAttachments = useMemo(() => greenhouseRoofAttachmentLines(
    project, greenhouseRoofAttachments(project, connectionReview.intents, roofBearing),
  ), [project, connectionReview, roofBearing]);
  const shownFoundation = useMemo(() => shownFoundationId
    ? greenhouseFoundationReviews(project).find(({ site }) => site.entryId === shownFoundationId)
    : undefined, [project, shownFoundationId]);
  const printFoundations = useMemo(() => greenhouseFoundationGuide(project), [project]);
  const printBaseCorners = useMemo(() => greenhouseBaseGuideLines(
    project, greenhouseBaseConnections(project, connectionReview.intents),
  ), [project, connectionReview]);
  const printFloorBaseJoints = useMemo(() => floorBaseConnectionGuideLines(
    project, floorBaseConnections(project, connectionReview.intents),
  ), [project, connectionReview]);
  const printFloorHangers = useMemo(() => floorHangerGuideLines(project, connectionReview.intents), [project, connectionReview]);
  const guideExport = useMemo(() => {
    try {
      return {
        project: guideReady ? project : generateBuildGuide(project),
        error: null,
      };
    } catch (error) {
      return {
        project,
        error:
          error instanceof Error
            ? error.message
            : "The guide could not be generated.",
      };
    }
  }, [project, guideReady]);
  const exportGuide = guideExport.project;
  const printFixtureMounting = inspectFixtureMounting(exportGuide.homeDepotReferences, exportGuide.plumbingFixture?.catalog).mounting;
  const printFastenerSteps = useMemo(() => fastenerStepsByStage(exportGuide), [exportGuide]);
  const readingGuide = useMemo(() => guideReadingSteps(exportGuide, printFastenerSteps), [exportGuide, printFastenerSteps]);
  const printPlacementReviews = useMemo(() => assemblyPlacementReviews(exportGuide), [exportGuide]);
  const printPainting = useMemo(() => paintGuideLines(exportGuide), [exportGuide]);
  const printToolRequirements = useMemo(() => exportGuide === project ? toolsReview.requirements
    : toolChecklist(exportGuide, selectedToolsForProject(exportGuide).tools).requirements, [exportGuide, project, toolsReview]);
  const printPartDiagrams = useMemo(() => {
    const byStep = new Map<string, { piece: Piece; label: string }[]>();
    const labels = new Map(exportGuide.partLabels.map(({ partId, label }) => [partId, label]));
    for (const piece of exportGuide.pieces) {
      const label = labels.get(piece.id);
      if (piece.offcut || !label) continue;
      const parts = byStep.get(piece.stepId) ?? [];
      parts.push({ piece, label });
      byStep.set(piece.stepId, parts);
    }
    return new Map([...byStep].map(([id, parts]) => [id, <AssemblyDiagram parts={parts} />]));
  }, [exportGuide]);
  const printToolsByStep = useMemo(() => {
    const guideSteps = guideStepsForTools(exportGuide, printToolRequirements);
    const byStep = new Map<string, string[]>();
    for (const row of printToolRequirements) {
      const onHand = toolOnHand(ownedTools, row.capability);
      const title = `${row.name}${row.necessity === "conditional" ? " (if required)" : ""}${onHand ? ` · ${onHand}` : ""}`;
      for (const { id } of guideSteps.get(row.capability) ?? []) {
        const names = byStep.get(id) ?? [];
        names.push(title);
        byStep.set(id, names);
      }
    }
    return byStep;
  }, [exportGuide, printToolRequirements, ownedTools]);
  const printPostConnections = useMemo(() => floorPostConnectionGuideLines(exportGuide), [exportGuide]);
  const printJoistRestraint = useMemo(() => floorJoistRestraintGuideLines(exportGuide), [exportGuide]);
  const exportJoistCuts = useMemo(() => floorJoistCutReviews(exportGuide), [exportGuide]);
  const printJoistCuts = floorJoistCutGuideLines(exportGuide, exportJoistCuts);
  const exportFloorOpenings = useMemo(() => floorOpeningReviews(exportGuide), [exportGuide]);
  const printFloorOpenings = floorOpeningGuideLines(exportGuide, exportFloorOpenings);
  const printOpeningHolds = floorOpeningHoldIds(exportFloorOpenings);
  const printFloorPaths = useMemo(() => exportGuide.floorOpeningLoadPlans?.length || exportGuide.subfloorJoistPlans?.some(({ load }) => load)
    ? floorLoadPathLines(exportGuide) : [], [exportGuide]);
  const printDeckGuards = useMemo(() => deckGuardGuideLines(exportGuide), [exportGuide]);
  const printGuardBays = useMemo(() => guardBayGuideLines(exportGuide), [exportGuide]);
  const printDeckStairs = useMemo(() => stairGuideLines(exportGuide), [exportGuide]);
  const printStairLandings = useMemo(() => stairLandingGuideLines(exportGuide), [exportGuide]);
  const printStockAvailability = useMemo(() => offcutAvailability(exportGuide), [exportGuide]);
  const printWaterSupport = useMemo(() => exportGuide.waterRuns?.length
    ? waterSupportGuideLines(waterSupportNetwork(exportGuide))
    : [], [exportGuide]);
  const printPreparation = useMemo(() => exportGuide === project ? preparation : [
    ...assemblyOrderPreparation(reviewAssemblyOrder(exportGuide)),
    ...preparation.filter(({ id }) => id !== "order" && id !== "driver-access")
      .flatMap((group) => group.id === "connections"
        ? [group, ...driverAccessPreparation(driverAccessFindings(exportGuide))]
        : [group]),
  ], [exportGuide, preparation, project]);
  function printPartLabels(source: Project, stepId?: string) {
    const labels = assemblyPartLabels(source).filter((row) => !stepId || row.stepId === stepId);
    if (!labels.length) return;
    setModal(null);
    setLabelPrint({ title: source.name, labels });
  }
  function locateGuidePart(row: AssemblyPartLabel) {
    const index = project.steps.findIndex((step) => step.id === row.stepId);
    if (index < 0) return;
    setGuidePartFocus({ project, row, isolated: true });
    setStepId(row.stepId);
    setStage(index);
    setExplode(false); setMode("select");
    setSelectionScope("part"); setSelected(null); setSelectedSectionId(null);
    inspectWorkspace();
  }
  function openPartStockPlan(id: string, offcutId?: string) {
    setStockPlanPartId(id);
    setStockPlanOffcutId(offcutId);
    setModal("part-stock");
  }
  function openOffcutReleaseReview(id: string) {
    const source = current.current;
    function preview(disposition: "return" | "unavailable") {
      try {
        return { plan: planOffcutRelease(source, id, disposition) };
      } catch (error) {
        return { error: error instanceof Error ? error.message : "This offcut assignment could not be reviewed." };
      }
    }
    setOffcutReleasePreview({ return: preview("return"), unavailable: preview("unavailable") });
    setModal("offcut-release");
  }
  function saveStockCutLoss(layout: StockCutLayout) {
    safe(() => {
      change(saveTubeCutLoss(current.current, layout));
      notify(layout.tubeKerf === undefined
        ? "Stock cut order uses the modeled loss."
        : "Cutting loss saved for the build guide.");
    });
  }
  function applyWoodStockKerf(source: Project, next: Project) {
    safe(() => {
      if (current.current !== source)
        throw Error("The project changed. Preview the stock layout again before applying.");
      change(next);
      notify("Stock cut order and shopping quantities updated.");
    });
  }
  function recordStockUnits(layouts: StockCutLayout[], onHand: boolean) {
    safe(() => {
      const recorded = recordStockCutLayouts(current.current, layouts, onHand);
      change(recorded.project);
      const units = layouts.length === 1 ? "Stock unit recorded." : `${layouts.length} stock units recorded.`;
      notify(recorded.offcuts
        ? `${units} ${recorded.offcuts} ${recorded.offcuts === 1 ? "offcut added" : "offcuts added"} to the Cut pool.`
        : units);
    });
  }
  function recordStockUnit(layout: StockCutLayout, onHand: boolean) {
    recordStockUnits([layout], onHand);
  }
  function markStockOnHand(sourceId: string, onHand: boolean) {
    safe(() => change((p) => setCutSourceOnHand(p, sourceId, onHand)));
  }
  function completeStockCuts(sourceId: string) {
    safe(() => {
      change((p) => {
        const next = completeStockCutSource(p, sourceId);
        return next !== p && panel === "step" && guideIsCurrent(p) ? generateBuildGuide(next) : next;
      });
      notify("Cuts marked complete. The stock is on hand and the offcuts are ready to reuse.");
    });
  }
  function releaseStockCuts(review: UncutStockRelease) {
    safe(() => {
      if (current.current !== review.source)
        throw Error("The project changed. Review the uncut stock again before releasing it.");
      change(review.reuse?.project ?? review.project);
      notify(review.reuse ? "Offcuts replaced the uncut stock. The shopping list and cut order are updated."
        : review.restored ? "Uncut stock returned to the Cut pool." : "Uncut stock plan released. Parts can use a new cut layout.");
    });
  }
  const printStockRows = useMemo(() => exportGuide === project ? rows : bom(exportGuide), [exportGuide, project, rows]);
  const printCutSequences = useMemo(
    () => exportGuide === project ? cutSequences : stockCutSequences(exportGuide, printStockRows),
    [cutSequences, exportGuide, project, printStockRows],
  );
  const lidSiteSchedule = useMemo(() => lidSiteGuideRows(exportGuide), [exportGuide]);
  const lidWeightSchedule = useMemo(() => lidWeightGuideRows(exportGuide), [exportGuide]);
  const lidStayFitSchedule = useMemo(() => lidStayFitGuideRows(exportGuide), [exportGuide]);
  const exportConnectionReview = useMemo(() => connectionCoverage(exportGuide), [exportGuide]);
  const exportWoodJointDetails = useMemo(() => woodJointDecisionEntries(exportGuide), [exportGuide]);
  const printTrimSealant = useMemo(() => trimSealantGuideLines(trimSeamPurchaseSummary(exportGuide, exportWoodJointDetails)), [exportGuide, exportWoodJointDetails]);
  const printCasingSeals = useMemo(() => casingSealLines(exportGuide), [exportGuide]);
  const printPipeAirSeals = useMemo(() => pipeAirSealGuideLines(exportGuide), [exportGuide]);
  const printCountertopSeals = useMemo(() => countertopSealGuideLines(exportGuide), [exportGuide]);
  const printTrimBacking = useMemo(() => trimBackerRodCutPlan(exportGuide, exportWoodJointDetails), [exportGuide, exportWoodJointDetails]);
  const printSillGaskets = useMemo(() => sillGasketGuideLines(reviewSillGaskets(exportGuide)), [exportGuide]);
  const printRimSealReview = useMemo(() => reviewRimAirSeals(exportGuide), [exportGuide]);
  const printRimSeals = useMemo(() => rimAirSealGuideLines(printRimSealReview), [printRimSealReview]);
  const printRoofValleys = useMemo(() => roofValleyGuideLines(exportGuide), [exportGuide]);
  const printFloorRegisters = useMemo(() => floorRegisterGuideLines(exportGuide), [exportGuide]);
  const printOpeningCutouts = useMemo(() => openingCutoutGuideLines(exportGuide), [exportGuide]);
  const printScribeFillers = useMemo(() => scribeFillerGuideLines(exportGuide), [exportGuide]);
  const printCabinetBacking = useMemo(() => cabinetBackingGuideLines(exportGuide), [exportGuide]);
  const backingWalls = useMemo(() => cabinetBackingWalls(project), [project]);
  const selectedBackingPlan = project.cabinetBacking?.find(({ blocks }) => blocks.some(({ id }) => id === selected));
  const selectedBackingBlock = selectedBackingPlan?.blocks.find(({ id }) => id === selected);
  const selectedShelfDivider = project.shelfDividerPlans?.find(({ dividerId }) => dividerId === selected);
  const printFurnitureBraces = useMemo(() => furnitureBraceGuideLines(exportGuide), [exportGuide]);
  const scribePanels = useMemo(() => scribeSidePanels(project), [project]);
  const bracePosts = useMemo(() => furnitureBracePosts(project), [project]);
  const selectedBrace = project.furnitureBraces?.find(({ partId }) => partId === selected);
  const printElectrical = useMemo(() => electricalGuideLines(exportGuide), [exportGuide]);
  const printRoughInOverlaps = useMemo(() => roughInOverlapGuideLines(exportGuide), [exportGuide]);
  const printHvacLayout = useMemo(() => hvacGuideLines(exportGuide), [exportGuide]);
  const printRoundDuct = useMemo(() => roundDuctGuideLines(exportGuide), [exportGuide]);
  const printDuctElbows = useMemo(() => roundDuctElbowGuideLines(exportGuide), [exportGuide]);
  const printDuctSeal = useMemo(() => roundDuctSealGuidance(exportGuide), [exportGuide]);
  const printRoofVents = useMemo(() => roofVentFlashingGuideLines(exportGuide), [exportGuide]);
  const printOpeningFlashing = useMemo(() => openingFlashingGuideLines(reviewOpeningFlashings(exportGuide)), [exportGuide]);
  const printWindowWalls = useMemo(() => reviewGeneratedWindowWalls(exportGuide), [exportGuide]);
  const printPartitions = useMemo(() => partitionGuideRows(exportGuide), [exportGuide]);
  const printBearingWalls = useMemo(() => floorBearingPartitionReviews(exportGuide), [exportGuide]);
  const printDrywallScrews = useMemo(() => drywallScrewReport(exportGuide), [exportGuide]);
  const printDrywallTape = useMemo(() => drywallJointTapeReport(exportGuide), [exportGuide]);
  const printCutSources = useMemo(
    () => inspectCutStock(exportGuide),
    [exportGuide],
  );
  const currentStockOrders = useMemo(() => plannedStockCutOrders(project, currentCutSources),
    [project, currentCutSources]);
  const currentOffcutCuts = useMemo(() => offcutCutRows(project, currentCutSources, currentStockOrders),
    [project, currentCutSources, currentStockOrders]);
  const currentUnavailableOffcuts = useMemo(() => unavailableOffcutLines(project), [project]);
  const printSavedStockOrders = useMemo(
    () => exportGuide === project ? currentStockOrders : plannedStockCutOrders(exportGuide, printCutSources),
    [exportGuide, project, currentStockOrders, printCutSources],
  );
  const printRecordedStockOrders = useMemo(
    () => (exportGuide.recordedStockCutOrders ?? []).map(recordedStockCutOrderView),
    [exportGuide.recordedStockCutOrders],
  );
  const printStockStepIds = useMemo(() => new Set(
    [...printSavedStockOrders, ...printRecordedStockOrders].flatMap(({ stepIds }) => stepIds)
  ), [printSavedStockOrders, printRecordedStockOrders]);
  const printOffcutCuts = useMemo(
    () => exportGuide === project ? currentOffcutCuts : offcutCutRows(exportGuide, printCutSources, printSavedStockOrders),
    [exportGuide, project, currentOffcutCuts, printCutSources, printSavedStockOrders],
  );
  const stockByStep = useMemo(() => stockPreparationByStep(project, rows, cutSequences, currentCutSources, currentStockOrders, currentOffcutCuts),
    [project, rows, cutSequences, currentCutSources, currentStockOrders, currentOffcutCuts]);
  const printStockByStep = useMemo(() => exportGuide === project
    ? stockByStep : stockPreparationByStep(exportGuide, printStockRows, printCutSequences, printCutSources, printSavedStockOrders, printOffcutCuts),
  [exportGuide, project, stockByStep, printStockRows, printCutSequences, printCutSources, printSavedStockOrders, printOffcutCuts]);
  const currentSavedStockOrders = useMemo(
    () => new Map(currentStockOrders.map((order) => [order.sourceId, order])),
    [currentStockOrders],
  );
  function openOffcutCutOrder(numbers?: readonly number[]) {
    if (!canLeaveWorkingDraft()) return;
    setOffcutOrderIds(numbers ? new Set(numbers.flatMap((number) => {
      const row = currentOffcutCuts[number - 1];
      return row ? [row.id] : [];
    })) : undefined);
    setModal("offcut-cut-order");
  }
  const focusedGuidePiece = activeGuidePart && project.pieces.find(({ id }) => id === activeGuidePart.row.pieceId);
  const stockPlanPiece = modal === "part-stock" && project.pieces.find(({ id }) => id === stockPlanPartId);
  const sourceIdsByMaterial = useMemo(() => {
    const grouped = new Map<string, string[]>();
    for (const [sourceId, pieces] of currentCutSources.groups) {
      const id = pieces[0]?.material;
      if (id) grouped.set(id, [...(grouped.get(id) ?? []), sourceId]);
    }
    return grouped;
  }, [currentCutSources]);
  const recordedSourceMarkdown = useMemo(() => {
    const sources = [...printCutSources.groups.keys()];
    return sources.length
      ? "\n\n## Recorded cut-source layouts\n\nSaved blank regions and offcuts share their original physical source. These coordinates do not reconstruct a chronological cutting sequence.\n\n" +
        sources.map((sourceId) => cutStockLayoutMarkdown(exportGuide, sourceId, printCutSources)).join("\n\n")
      : "";
  }, [exportGuide, printCutSources]);
  const printCuts = (x: Piece) => {
    const hold = exportJoistCuts.find(({ id, state }) => id === x.id && state !== "within");
    const instructions = material(x.material).cuttable || pieceThroughOpenings(x).length
      ? cutInstructionsText(
          cutInstructions(x, {
            kerf: pieceCutKerf(x),
            lineageStatus:
              x.cutStock && printCutSources.valid.has(x.cutStock.id)
                ? "validated"
                : "unverified",
          }),
        )
      : "";
    return [hold && `${joistCutHold} ${hold.details[0]}`, printOpeningHolds.has(x.id) && floorOpeningHold, instructions].filter(Boolean).join("\n");
  };
  function generateGuide() {
    safe(() => {
      const next = generateBuildGuide(project);
      change(next);
      setStepId(next.steps[0].id);
      setStage(null);
      setDetailsOpen(true);
      setFocusWorkspace(false);
      setPanel("step");
      notify(
        "Build guide generated from your layout. Review the inferred assembly order.",
      );
    });
  }
  const preview = useMemo(() => {
    if (!proposal) return null;
    try {
      if (proposal.command.doorOpening) {
        const door = previewDoorway(project, proposal.command, proposal.targetSectionId, proposal.reuseWindowOffcuts);
        return { impact: door.impact, error: door.blockers.length ? `The doorway intersects ${door.blockers.slice(0, 3).join(", ")}.` :
          door.impact.wallCuts.some(({ oversize }) => oversize > 0) ? "Some doorway cuts exceed the selected framing stock." : null };
      }
      return {
        impact: previewSectionCommand(
          project,
          proposal.command,
          proposal.targetSectionId,
          proposal.reuseWindowOffcuts,
        ),
        error: null,
      };
    } catch (e) {
      return {
        impact: null,
        error: e instanceof ZodError ? e.issues[0]?.message ?? "Invalid proposal"
          : e instanceof Error ? e.message : "Invalid proposal",
      };
    }
  }, [proposal, project]);
  const plannedPinPurchases = useMemo(
    () => attachmentPurchaseSummaries(project),
    [project],
  );
  const plannedConnectorPurchases = useMemo(() => connectorPurchaseSummary(project), [project]);
  const plannedRestraintPurchases = useMemo(
    () => restraintPurchaseSummary(project),
    [project],
  );
  const warnings = findings.filter((f) => f.severity !== "info");
  const activeStepId = currentStep.id;
  const activeStepOrder = preparation.find(({ id }) => id === "order")?.items.find(({ id }) => id === activeStepId);
  const baseName =
    project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") ||
    "yardwork-project";
  const updatePart = (patch: Partial<Piece>) => safe(() => {
    if(!piece)return;
    const candidate={...piece,...patch};
    if (patch.size) {
      const problem = throughOpeningProblem(candidate.size, pieceThroughOpenings(candidate));
      if (problem) throw Error(problem);
    }
    if(!candidate.offcut&&(patch.position||patch.rotation||patch.size)) {
      const axes=patch.position?[0,1,2].filter((i)=>Math.abs(patch.position![i]-piece.position[i])>1e-7):[];
      const clear=placeWood(current.current,candidate,candidate.position,candidate.rotation,axes.length===1?axes[0] as 0|1|2:undefined);
      if(clear.blocked)throw Error("This position overlaps wood. Choose an open position.");
      candidate.position=clear.position;
      if(clear.adjusted)notify("Adjusted to a clear face; solid wood cannot overlap.");
    }
    change((p)=>({...p,pieces:p.pieces.map((x)=>x.id===piece.id?candidate:x)}));
  });
  function move(id: string, position: V3, rotation: V3, previewed = false) {
    safe(() => {
      const p = current.current.pieces.find((p) => p.id === id);
      if (!p) return;
      const requestedAxes=[0,1,2].filter((i)=>Math.abs(position[i]-p.position[i])>1e-7);
      if (snap && !previewed && requestedAxes.length !== 1)
        position = snapPlacement(
          current.current,
          p,
          position,
          rotation,
        ).position;
      const clear=placeWood(current.current,p,position,rotation,requestedAxes.length===1?requestedAxes[0] as 0|1|2:undefined);
      if(clear.blocked)throw Error("This move is blocked by solid wood.");
      position=clear.position;
      if (position.every((value, axis) => Math.abs(value - p.position[axis]) < 1e-7) &&
          rotation.every((value, axis) => Math.abs(value - p.rotation[axis]) < 1e-7)) return;
      change((pr) => ({
        ...pr,
        pieces: pr.pieces.map((x) =>
          x.id === id ? { ...x, position, rotation } : x,
        ),
      }));
    });
  }
  function rotatePart(delta: V3) {
    if (!piece) return;
    const rotation = composeRotation(delta, piece.rotation),
      position = [...piece.position] as V3;
    const wasGrounded = Math.abs(bounds(piece).min[1]) < 0.8;
    if (wasGrounded)
      position[1] -= bounds({ ...piece, position, rotation }).min[1];
    move(piece.id, position, rotation);
  }
  function selectSection(id: string | null) {
    setSelectedSectionId(id);
    setSelected(null);
    setPanel("sections");
    setSelectionScope("section");
    setStage(null);
  }
  function startSectionPartPick() {
    setSelected(null);
    setSelectedSectionId(null);
    setLidMotionPreview(null);
    setSectionMotionPreview(null);
    setMode("select");
    setStage(null);
    setExplode(false);
    setSectionPartPick({ project, ids: new Set() });
  }
  function toggleSectionPart(id: string) {
    if (!loosePartIds.has(id)) return;
    setSectionPartPick((pick) => {
      if (pick?.project !== project) return pick;
      const ids = new Set(pick.ids);
      if (ids.has(id)) ids.delete(id);
      else ids.add(id);
      return { ...pick, ids };
    });
  }
  function createPickedSection(name: string) {
    safe(() => {
      if (!pickingSectionParts || pickingSectionParts.project !== current.current || pickingSectionParts.ids.size < 2)
        return;
      const result = createSection(current.current, [...pickingSectionParts.ids], name);
      change(result.project);
      setSectionPartPick(null);
      selectSection(result.sectionId);
      setMode("move");
    });
  }
  function configureBase(targetId?: string) {
    const existing = project.sections.find((s) => s.id === targetId)?.generator;
    const command: SectionCommand = existing?.type === "foundation"
      ? existing
      : { type: "foundation", width: 72, depth: 48, height: 48, spacing: 16 };
    setProposal({
      command: !existing && project.retailer === "home-depot"
        ? { ...command, baseStock: fittingBaseBoards(command) }
        : command,
      targetSectionId: targetId,
      provider: "Local base template",
      message: "Review the site, supports and connections for this layout.",
    });
    setModal("base");
  }
  function reviseSection(id: string) {
    const section = current.current.sections.find((s) => s.id === id);
    if (!section?.generator) return;
    if (section.generator.type === "foundation") {
      configureBase(id);
      return;
    }
    setAssistantTarget(id);
    setPrompt(
      section.generator.type === "wall"
        ? `Make this wall ${section.generator.width} inches wide and ${section.generator.height} inches tall, ${section.generator.spacing} inches on center`
        : `Make this base ${section.generator.width} inches wide and ${section.generator.depth} inches deep, ${section.generator.spacing} inches on center`,
    );
    setProposal(null);
    setModal("assistant");
  }
  function configureWindowWall(command?: Command) {
    setAssistantTarget("");
    const combined = !!(command?.doorOpening && command.windowOpening);
    setPrompt(combined ? doorAndWindowExample : windowWallExample);
    const dimensions: Command = command ?? {
      type: "wall", width: 96, height: 96, depth: 48, spacing: 16,
      windowOpening: { width: 36, height: 48, sill: 32 },
    };
    setProposal({
      command: suggestWindowWallStock(dimensions),
      provider: combined ? "Door and window wall template" : "Window wall template",
      message: combined ? "Review both rough openings and the cuts before adding the wall." : "Review the rough opening and cuts before adding the wall.",
    });
    setModal("assistant");
  }
  function suggestWindowWallStock(command: Command, retainedStock?: SectionCommand["wallStock"]): Command {
    if (!command.windowOpening || command.windowOpening.stock) return command;
    if (retainedStock) return { ...command, windowOpening: { ...command.windowOpening, stock: retainedStock } };
    if (project.retailer !== "home-depot") return command;
    const length = Math.max(command.width, command.height - 3);
    const { stud, stud10, stud12 } = homeDepotFraming;
    const stock = [stud, stud10, stud12].find(({ stockSize }) => stockSize[1] >= length) ?? stud12;
    return { ...command, windowOpening: { ...command.windowOpening, stock: stock.materialId } };
  }
  function select(id: string) {
    if (!id) {
      setChatPicked([]);
      setSelectedSectionId(null);
      setSelected(null);
      return;
    }
    if (selectionScope === "section" && mode !== "screw") {
      const section = current.current.sections.find((s) =>
        s.pieceIds.includes(id),
      );
      if (section) selectSection(section.id);
      else
        notify(
          "This part is loose. Use Sections → Pick parts to group.",
        );
      return;
    }
    setSelectedSectionId(null);
    if (mode === "screw" && selected && id !== selected) {
      safe(() => {
        change(
          connect(
            current.current,
            selected,
            id,
            activeStepId,
            screws,
            screwLength,
            hardware === "nail" || material(hardware).fastenerType === "nail"
              ? "nail"
              : hardware === "bracket"
                ? "bracket"
                : "screw",
            hardware,
          ),
        );
        notify(`Connection recorded: ${screws} × ${material(hardware).name}`);
      });
      return;
    }
    setChatPicked([]);
    setSelected(id);
  }
  const prepareMaterialPieces = useCallback((requests: readonly {
    id: MaterialId; length?: number; stockLengthAxis?: Piece["stockLengthAxis"];
  }[], position: V3, orientation: Exclude<MaterialOrientation, "along-mark"> = "upright") => {
    const axes = boardPlacementPositions[orientation];
    let next = project;
    const parts: Piece[] = [];
    for (const [index, { id, length, stockLengthAxis }] of requests.entries()) {
      const blank = length === undefined ? null : boardBlankAtLength(id, length);
      if (length !== undefined && !blank) throw Error("Enter a finished board length.");
      const ground: V3 = [...position];
      if (index && blank) {
        const column = index % 6;
        const row = Math.floor(index / 6);
        const size: V3 = [0, 0, 0];
        size[axes.section[0]] = blank.size[0];
        size[axes.length] = blank.size[1];
        size[axes.section[1]] = blank.size[2];
        ground[axes.columns] += column * (size[axes.columns] + 2);
        ground[axes.rows] += row * (size[axes.rows] + 2);
        ground[1] = surfacePlacement(project, [ground[0], ground[1] + 0.0001, ground[2]], [0, -1, 0])?.[1] ?? 0;
      }
      next = addMaterial(next, id, ground, activeStepId);
      const added = next.pieces.at(-1)!;
      if (blank) {
        added.size = [...blank.size];
        added.stockLengthAxis = stockLengthAxis === undefined ? blank.stockLengthAxis : stockLengthAxis;
        added.position[1] = ground[1] + blank.size[1] / 2;
      }
      if (orientation !== "upright") {
        added.rotation = [...axes.rotation];
        added.position[1] = ground[1] + added.size[0] / 2;
      }
      if (snap) added.position = snapPlacement(next, added, added.position, added.rotation).position;
      const clear = placeWood(next, added, added.position, added.rotation);
      if (clear.blocked) throw Error("No clear position was found for this stock.");
      added.position = clear.position;
      parts.push(added);
    }
    return { next, parts };
  }, [project, activeStepId, snap]);
  const prepareMaterial = useCallback((id: MaterialId, position: V3, placement?: BoardPlacement, orientation?: MaterialOrientation) => {
    const quantity = placement?.kind === "stock-cut" ? placement.quantity ?? 1 : 1;
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > maxRepeatedBoards)
      throw Error(`Choose 1 to ${maxRepeatedBoards} whole pieces.`);
    if (orientation === "along-mark") {
      const marks = pendingMaterial?.dimension;
      if (!marks || pendingMaterial?.projectId !== project.id || quantity !== 1)
        throw Error("Choose one board and a current saved dimension.");
      const board = previewBoardAlongDimension(project, marks, id, placement?.length ?? Math.max(...material(id).size));
      board.stepId = activeStepId;
      if (placement?.kind === "offcut" && placement.stockLengthAxis !== null &&
        placement.stockLengthAxis !== board.stockLengthAxis)
        throw Error("The selected offcut does not match this stock’s cut axis.");
      const placed = placement?.kind === "offcut" ? { ...board, stockLengthAxis: placement.stockLengthAxis } : board;
      return { next: { ...project, pieces: [...project.pieces, placed] }, parts: [placed] };
    }
    return prepareMaterialPieces(Array.from({ length: quantity }, () => ({
      id, length: placement?.length,
      ...(placement?.kind === "offcut" ? { stockLengthAxis: placement.stockLengthAxis } : {}),
    })), position, orientation);
  }, [prepareMaterialPieces, pendingMaterial, project, activeStepId]);
  useEffect(() => {
    if (modal !== "board-cut-list" || !boardCutDraft || boardCutDraft.source !== project) return;
    materialDropMarker.current?.([0, 0, 0], boardCutDraft.parts);
    return () => materialDropMarker.current?.(null);
  }, [modal, boardCutDraft, project]);
  const showMaterialPreview = useCallback((id: MaterialId, position: V3, placement?: BoardPlacement, orientation?: MaterialOrientation) => {
    try {
      const { parts } = prepareMaterial(id, position, placement, orientation);
      materialDropMarker.current?.(orientation === "along-mark" ? parts[0].position : position, parts);
    } catch {
      materialDropMarker.current?.(orientation === "along-mark" ? null : position);
    }
  }, [prepareMaterial]);
  const previewMaterial = useCallback((id: MaterialId | null, placement?: BoardPlacement, orientation?: MaterialOrientation) => {
    if (!id || pendingMaterial?.projectId !== project.id) {
      materialDropMarker.current?.(null);
      return;
    }
    showMaterialPreview(id, pendingMaterial.position ?? [0, 0, 0], placement, orientation);
  }, [pendingMaterial, project.id, showMaterialPreview]);
  function add(id: MaterialId, name: string, position: V3 = [0, 0, 0], placement?: BoardPlacement,
    orientation?: MaterialOrientation, catalogReference?: HomeDepotProjectReference) {
    safe(() => {
      const { next, parts } = prepareMaterial(id, position, placement, orientation);
      for (const part of parts) part.name = name;
      const [added] = parts;
      const references = next.homeDepotReferences ?? [];
      const addedReference = catalogReference && !references.some((reference) => homeDepotReferenceKey(reference) === homeDepotReferenceKey(catalogReference))
        ? homeDepotProjectReferences.safeParse([...references, catalogReference]) : undefined;
      const withReference = addedReference?.success ? { ...next, homeDepotReferences: addedReference.data } : next;
      if (placement?.kind === "offcut") change(assignOffcutToPart(withReference, added.id, placement.id));
      else if (placement?.kind === "stock-cut") change(planDedicatedBoardCuts(withReference, parts.map(({ id }) => id)));
      else change(withReference);
      setSelectionScope("part");
      setSelectedSectionId(null);
      setChatPicked([]);
      setSelected(added.id);
      setMode("select");
      setStage(null);
      if (modal === "place-material" || modal === "catalog") setModal(null);
      notify(
        placement?.kind === "offcut" ? `${name} added from the Cut pool. The cut is in the build guide.`
          : parts.length > 1 ? `${parts.length} pieces placed. Review the stock and cut order in the build guide.`
          : placement?.kind === "stock-cut" ? `${name} placed at ${formatStockLength(placement.length)}.`
          : addedReference?.success ? `${name} added with its Home Depot specifications.`
          : addedReference ? `${name} added. The project has reached its saved reference limit.`
          : `${name} added.`,
      );
    });
  }
  function replace(p: Project, rev = 0, browserDraft?: BrowserDraft) {
    if (!canLeaveWorkingDraft()) return false;
    p = ensurePartLabels(projectSchema.parse(p));
    if (p.id !== current.current.id && draftTouched.current) {
      // Keep the draft being left, including edits waiting for the autosave timer.
      const latest = latestBrowserDraft.current;
      const previous = latest?.project === current.current ? latest : { project: current.current, revision: revision.current, saved };
      try {
        writeBrowserDraft(localStorage, PREVIOUS_DRAFT_KEY, previous);
        setPreviousDraft(previous);
      } catch {
        notify(
          "Browser storage is full. Save or export this draft before opening another project.",
          true,
        );
        return false;
      }
    }
    clearMeasurement();
    setSelectedAttachmentPlanId(null);
    setMode("select");
    draftTouched.current = true;
    revision.current = rev;
    undoStack.current = [];
    redoStack.current = [];
    chatRequest.current?.abort();
    chatRequest.current = null;
    setPendingChat(null);
    const restored = draftWorkspace(p, browserDraft);
    setChatDraft(restored.chatDraft);
    setChatAnswer(undefined);
    setChatTarget(undefined);
    setChatStarter(undefined);
    setDraftPicked(restored.previewPartIds);
    setThreadId(restored.threadId);
    setChatPicked(restored.selectedPartIds);
    if (browserDraft) setShowModelMeasurements(restored.showModelMeasurements);
    setBookletOpen(false);
    setTimelineLaunch(null);
    setDesignTestsOpen(false);
    setProject(p);
    setStepId(p.steps[0].id);
    setSelected(restored.selectedPartIds.at(-1) ?? null);
    setSelectedSectionId(restored.selectedSectionId);
    setAssistantTarget("");
    setSelectionScope(restored.selectedSectionId ? "section" : "part");
    setStage(null);
    setSaved(browserDraft?.saved ?? rev > 0);
    setModal(null);
    setView((v) => ({ preset: "iso", nonce: v.nonce + 1 }));
    return true;
  }
  async function save() {
    if (!canLeaveWorkingDraft()) return;
    setBusy(true);
    const snapshot = current.current;
    try {
      const record = await api(`/api/projects/${snapshot.id}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          project: snapshot,
          baseRevision: revision.current,
        }),
      });
      if (current.current.id !== snapshot.id) {
        notify(`Saved ${snapshot.name} to the project library.`);
        return;
      }
      revision.current = record.revision;
      const unchanged = current.current === snapshot;
      setSaved(unchanged);
      draftTouched.current = true;
      const savedDraft = unchanged ? projectSchema.parse(record.project) : current.current;
      if (unchanged) {
        setProject(savedDraft);
        setChatDraft((open) => open && sameWorkshopSource(open.source, snapshot) ? { ...open, source: savedDraft } : open);
      }
      const latest = latestBrowserDraft.current;
      latestBrowserDraft.current = {
        ...(latest?.project === current.current ? latest : undefined),
        project: savedDraft, revision: revision.current, saved: unchanged,
      };
      pendingBrowserWrite.current = true;
      flushBrowserDraft();
      notify(browserWorkshop ? "Saved to this browser’s project library" : "Saved to your self-hosted project library");
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }
  async function openProjects() {
    setModal("projects");
    try {
      setProjects(await api("/api/projects"));
    } catch (e) {
      notify((e as Error).message, true);
    }
  }
  async function downloadLibraryFile(url: string, name: string) {
    try {
      const response = await workshopRequest(url);
      if (!response.ok) throw Error((await response.json()).error);
      const file = await response.blob();
      download(name, file, file.type);
    } catch (error) {
      notify(error instanceof Error ? error.message : "The library file could not be downloaded.", true);
    }
  }
  async function openEarlierSave(id: string, number: number) {
    earlierSaveRequest.current?.abort();
    const controller = new AbortController();
    earlierSaveRequest.current = controller;
    const previousId = current.current.id;
    try {
      const data = await api(`/api/projects/${id}/revisions/${number}`, { signal: controller.signal });
      if (controller.signal.aborted || current.current.id !== previousId) return;
      if (data.revision !== number || data.project?.id !== id)
        throw Error("The earlier save did not match this project and revision.");
      const copy = copySavedRevision(projectSchema.parse(data.project), number);
      if (replace(copy)) notify("Earlier save opened as a new project copy.");
    } catch (error) {
      if (!controller.signal.aborted)
        notify(error instanceof Error ? error.message : "The earlier save could not be opened.", true);
    } finally {
      if (earlierSaveRequest.current === controller) earlierSaveRequest.current = null;
    }
  }
  async function generate(builtIn = false) {
    setBusy(true);
    setProposal(null);
    try {
      const p = await api("/api/assistant", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          prompt,
          ...(builtIn && { builtIn }),
          context: project.sections.find((s) => s.id === assistantTarget)
            ? sectionContext(
                project.sections.find((s) => s.id === assistantTarget)!,
              )
            : undefined,
        }),
      });
      if ((p.targetSectionId ?? "") !== assistantTarget)
        throw Error("The proposal target changed. Preview it again.");
      const command = commandSchema.parse(p.command);
      const target = project.sections.find((s) => s.id === assistantTarget);
      if (target?.generator && target.generator.type !== command.type)
        throw Error("A targeted proposal must preserve the section type.");
      const baseStock = command.type === "foundation"
        ? target?.generator?.baseStock ??
          (!target && project.retailer === "home-depot" ? fittingBaseBoards(command) : undefined)
        : undefined;
      setProposal({ ...p, command: baseStock ? { ...command, baseStock } : suggestWindowWallStock(command, target?.generator?.wallStock) });
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }
  function saveDrawingReference(drawing: DrawingReference) {
    change((current) => ({ ...current, drawingReference: drawing }));
    setModal(null);
    if (drawing.calibration.visible) {
      setMode("select");
      setView((previous) => ({ preset: "drawing", nonce: previous.nonce + 1 }));
    }
    notify("Drawing reference saved in this project.");
  }
  function removeDrawingReference() {
    change((current) => ({ ...current, drawingReference: undefined }));
    setModal(null);
    if (readingOutline && outlineTrace?.source === "pdf") setMode("select");
    if (view.preset === "drawing") setView((previous) => ({ preset: "top", nonce: previous.nonce + 1 }));
    notify("Drawing reference removed. Undo is available.");
  }
  function startWallTrace(kind: "wall" | "outline" = "wall", initialTrace = emptyWallTrace()) {
    if (!canLeaveWorkingDraft()) return;
    setPanel("sections");
    setStage(null);
    setExplode(false);
    setSelected(null);
    setSelectedSectionId(null);
    setSelectionScope("part");
    setMode("trace-wall");
    setWallTrace(initialTrace);
    const source = hasPdfLines && (project.drawingReference?.calibration.visible || !hasDxfLines) ? "pdf" : "dxf";
    setOutlineTrace(kind === "outline" ? { index: -1, face: "center", source } : null);
    setView(({ nonce }) => ({ preset: kind === "outline" ? source === "pdf" ? "drawing" : "plan"
      : project.drawingReference?.calibration.visible ? "drawing" : project.planLines.length ? "plan" : "top", nonce: nonce + 1 }));
    if (!initialTrace.a || !initialTrace.b) inspectWorkspace();
  }
  function pickWallTracePoint([x, , z]: V3) {
    if (outlineTrace) {
      const index = outlineAtPoint(planOutlines.entries, [x, z]);
      if (index >= 0) setOutlineTrace({ ...outlineTrace, index });
      return;
    }
    const point = snapWallTracePoint([x, z], project.drawingReference?.calibration.visible && hasPdfLines ? pdfPlanLines : project.planLines, snap);
    const completePoint = (value: WallTracePoint | null) => value?.every(Number.isFinite);
    setWallTrace((previous) => !completePoint(previous.a) || completePoint(previous.b)
      ? { ...previous, a: point, b: null }
      : { ...previous, b: point });
  }
  function addTracedWall() {
    safe(() => {
      const preview = wallTraceReview.value;
      if (!preview || preview.obstructions.length || preview.hasInternalOverlap || preview.row?.oversize) return;
      if (current.current !== project) throw Error("The project changed. Review the wall preview again.");
      const next = change(preview.candidate);
      const first = next.sections[project.sections.length];
      setSelectedSectionId(first.id);
      setSelectionScope("section");
      setStepId(preview.added[0].stepId);
      setMode("select");
      const description = outlineTrace ? `${preview.runLengths.length} room walls` : preview.lengths.length === 1 ? "one wall panel" : `${preview.lengths.length} wall panels`;
      notify(`Added ${description}. The guide and cut list are ready to review.`);
    });
  }

  async function importFile(f: File) {
    const targetId = current.current.id;
    try {
      if (f.size > 4 * 1024 * 1024)
        throw Error("Use a file smaller than 4 MB.");
      const text = await f.text();
      if (current.current.id !== targetId) throw Error("The project changed while reading the drawing. Import it again.");
      const lines = parseDxf(text, dxfScale);
      change((p) => ({ ...p, planLines: lines }));
      setModal(null);
      setView((v) => ({ preset: "plan", nonce: v.nonce + 1 }));
      notify(`${lines.length} DXF reference lines imported.`);
    } catch (e) {
      notify((e as Error).message, true);
    }
    if (file.current) file.current.value = "";
  }
  function clearProjectImports() {
    importRequest.current++;
    setProjectImports(null);
    setReadingProjectFiles(false);
  }
  async function importProjectFiles(files: File[]) {
    if (!files.length || importSaveActive.current) return;
    const token = ++importRequest.current;
    const source = current.current;
    setImportKind("project");
    setModal("import");
    setProjectImports(null);
    setReadingProjectFiles(true);
    const review = await readProjectImports(files);
    if (token !== importRequest.current) return;
    setReadingProjectFiles(false);
    const single = isSingleProjectFile(files) && !review.issues.length ? review.candidates[0] : undefined;
    if (single && current.current === source && replace(single.project)) {
      notify("Plan imported as a new project");
      return;
    }
    setProjectImports(review);
  }
  async function saveProjectImports() {
    if (!projectImports?.candidates.length || importSaveActive.current) return;
    importSaveActive.current = true;
    setSavingProjectCopies(true);
    let saved = projectImports.saved;
    const candidates: ProjectImportReview["candidates"] = [];
    try {
      for (const candidate of projectImports.candidates) {
        const url = `/api/projects/${candidate.project.id}`;
        try {
          await api(url, {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ project: candidate.project, baseRevision: 0 }),
          });
          saved++;
        } catch (error) {
          // A response can fail after the save has already reached the library.
          const stored = await api(url).catch(() => null);
          if (stored?.project?.id === candidate.project.id) saved++;
          else candidates.push({ ...candidate, error: error instanceof Error ? error.message : "Save failed. Try again." });
        }
      }
      setProjectImports({ ...projectImports, candidates, saved });
    } finally {
      importSaveActive.current = false;
      setSavingProjectCopies(false);
    }
    if (!candidates.length && !projectImports.issues.length) {
      notify(`Imported ${saved} ${saved === 1 ? "project" : "projects"} into your library.`);
      await openProjects();
    }
  }
  const canDropProjectFiles = !modal || modal === "projects" || (modal === "import" && importKind === "project");
  function projectDrag(event: DragEvent) {
    if (!canDropProjectFiles || !event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = importSaveActive.current ? "none" : "copy";
    if (!importSaveActive.current) setDraggingProjectFiles(true);
  }
  function projectDrop(event: DragEvent) {
    setDraggingProjectFiles(false);
    if (event.defaultPrevented || !canDropProjectFiles || !event.dataTransfer.files.length) return;
    event.preventDefault();
    void importProjectFiles(Array.from(event.dataTransfer.files));
  }
  async function refreshCatalog() {
    setBusy(true);
    try {
      if (!project.store)
        throw Error(
          "Enter an exact store number for the selected retailer first.",
        );
      const entries = parseInventory(
        JSON.stringify(
          await api(
            `/api/catalog?zip=${project.zip}&store=${encodeURIComponent(project.store)}&retailer=${project.retailer ?? "home-depot"}`,
          ),
        ),
      );
      const target = current.current;
      if (target.id !== project.id) throw Error("The project changed during the store refresh.");
      const imported = mergeStoreSnapshots(target, { materials: entries });
      if (imported.changed) change(imported.project);
      notify("Provider inventory refreshed");
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }
  function materialDropCanvas({ x, y }: { x: number; y: number }) {
    const root = viewport.current;
    const canvas = root?.querySelector("canvas");
    const hit = document.elementFromPoint(x, y);
    if (!root || !canvas || !hit || !root.contains(hit) ||
      hit.closest("button, input, select, textarea, a, [role=button]")) return null;
    const rect = canvas.getBoundingClientRect();
    return x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom ? canvas : null;
  }
  const canDropMaterial = !blueprint && !shownProposal && !workspaceReviewActive && !activeFastenerLayoutPreview && !activeConnectorPreview &&
    !baseRailPreview && !facePlacementPreview && !sectionTranslationPreview && panel !== "fit-stock" && stage === null && !explode;
  function pointOnWorkspace(pointer: { x: number; y: number }): V3 | undefined {
    const active = workspaceCamera.current;
    const canvas = materialDropCanvas(pointer);
    if (!canvas || !active || !canDropMaterial) return;
    const { camera: activeCamera, getTarget } = active;
    const rect = canvas.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    activeCamera.updateMatrixWorld();
    ray.setFromCamera(new THREE.Vector2(
      (pointer.x - rect.left) / rect.width * 2 - 1,
      1 - (pointer.y - rect.top) / rect.height * 2,
    ), activeCamera);
    const origin = ray.ray.origin.toArray().map((value) => value * 12) as V3;
    const point = surfacePlacement(project, origin, ray.ray.direction.toArray());
    const forward = activeCamera.getWorldDirection(new THREE.Vector3());
    const nearHorizon = Math.abs(forward.y) <= 0.08;
    if (point && (point[1] > 0 || !nearHorizon)) return snap ? snapSurfacePoint(project, point, origin[1]) : point;
    // Above the floor or in a near-level view, fall back to the framed depth.
    // This keeps the drop in view instead of extending a shallow ray far past the project.
    const normal = forward.setY(0);
    if (normal.lengthSq() < 1e-8) return;
    const hit = ray.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(normal.normalize(), getTarget()), new THREE.Vector3());
    if (!hit) return;
    return [snap ? Math.round(hit.x * 12) : hit.x * 12, 0, snap ? Math.round(hit.z * 12) : hit.z * 12];
  }
  function previewMaterialDrop(pointer: { x: number; y: number } | null, stock?: MaterialId) {
    const point = pointer ? pointOnWorkspace(pointer) : undefined;
    if (point && stock) showMaterialPreview(stock, point);
    else materialDropMarker.current?.(null);
    return !!point;
  }
  function requestMaterial(group: MaterialGroup, pointer?: { x: number; y: number }) {
    if (shownProposal) { notify("Apply or discard the proposal before placing stock from the library.", true); return; }
    const target = workspaceCamera.current?.getTarget();
    const inches = (feet: number) => snap ? Math.round(feet * 12) : feet * 12;
    const center: V3 = target ? [inches(target.x), 0, inches(target.z)] : [0, 0, 0];
    const position = pointer ? pointOnWorkspace(pointer) : center;
    if (pointer && !position) {
      if (materialDropCanvas(pointer)) {
        notify(canDropMaterial ? "Drop onto a visible surface, or use + to add at the center." : "Return to the normal workspace to drop a material.", true);
      }
      return;
    }
    if (!canLeaveWorkingDraft()) return;
    setLibraryOpen(false);
    const { preferred, canCutToLength, chooseSize } = materialPlacementOptions(group);
    if (!chooseSize && !canCutToLength) {
      add(preferred.id, group.name, position);
      return;
    }
    const distance = measured?.distance;
    const measuredLength = canCutToLength && distance !== undefined && distance >= 0.125 ? distance : undefined;
    setPendingMaterial({ projectId: project.id, group, position, dropPoint: pointer, measuredLength });
    setModal("place-material");
  }
  function copySelection() {
    objectClipboard.current=copyObjects(current.current,selected,selectedSectionId);
    if(objectClipboard.current){setHasObjectClipboard(true);notify(`Copied ${objectClipboard.current.pieces.length} part(s). Paste creates independent parts; source allocations and connection plans stay with the originals.`);}
  }
  function pasteSelection(snapshot=objectClipboard.current) {
    if(!snapshot||!canLeaveWorkingDraft())return;
    safe(()=>{const result=pasteObjects(current.current,snapshot,activeStepId);change(result.project);setSelected(result.sectionId?null:result.pieceId);setSelectedSectionId(result.sectionId);setSelectionScope(result.sectionId?"section":"part");setPanel(result.sectionId?"sections":"part");setMode("move");setStage(null);});
  }
  const clonePiece=()=>pasteSelection(copyObjects(current.current,selected,selectedSectionId));
  function moveWholeSection(id: string, origin: V3, rotation: V3) {
    const project = current.current;
    const section = project.sections.find((row) => row.id === id);
    if (!section) return;
    const candidate = transformSection(project, id, origin, rotation);
    const ids = movingSectionIds(project, section);
    const clear = separateWood(candidate, candidate.pieces.filter((part) => ids.has(part.id)));
    if (clear.blocked) throw Error("This section cannot overlap the existing wood.");
    const position = origin.map((value, i) => value + clear.offset[i]) as V3;
    if (position.every((value, i) => Math.abs(value - section.origin[i]) < 1e-7) &&
      rotation.every((value, i) => Math.abs(value - section.rotation[i]) < 1e-7)) return;
    change(clear.adjusted ? transformSection(project, id, position, rotation) : candidate);
  }
  function moveSelectionVertically(offset: number, checkPath = false) {
    if(!canLeaveWorkingDraft())return;
    if (Math.abs(offset) <= 1e-7) return;
    if (piece) {
      const position = [...piece.position] as V3;
      position[1] += offset;
      const placed = createWoodSlide(current.current, piece)?.(position);
      if (placed) {
        move(piece.id, placed.position, piece.rotation, true);
        if (placed.stop) notify(woodSlideStopLabel(current.current, placed.stop));
      } else updatePart({ position });
    }
    else if (selectedSectionId) safe(() => {
      const active = current.current;
      const section = active.sections.find((row) => row.id === selectedSectionId);
      if (!section) return;
      const target: V3 = [section.origin[0], section.origin[1] + offset, section.origin[2]];
      const placed = createSectionWoodSlide(active, section)?.(target);
      if (checkPath && !placed && selectionElevation?.hasWood) {
        throw Error("Check the section’s starting position and wood overlaps before setting its height.");
      }
      moveWholeSection(section.id, placed?.position ?? target, section.rotation);
      if (placed?.stop) notify(woodSlideStopLabel(active, placed.stop));
    });
  }
  function nudgeSelection(direction: number) {
    moveSelectionVertically(direction * moveIncrement);
  }
  function openPlumbingRoughIn() {
    if (!canLeaveWorkingDraft()) return;
    if (shownProposal) {
      notify("Apply or discard the Workshop proposal before editing rough-in.", true);
      return;
    }
    setRoughInPick(undefined);
    setPlumbingDraft(undefined);
    setStage(null);
    setExplode(false);
    setMode("select");
    if (panel !== "rough-in") setPanel("checks");
    inspectWorkspace();
    setModal("plumbing-rough-in");
  }
  function inspectStock(id:string){setSelectionScope("part");setSelectedSectionId(null);setSelected(id);setPanel("part");inspectWorkspace();}
  function openJoistCutReview(id: string) {
    inspectStock(id);
    requestAnimationFrame(() => {
      const inspector = inspectorFocus.scrollRef.current;
      (inspector?.querySelector(".joist-cut-review") ?? inspector?.querySelector(".cut-section"))
        ?.scrollIntoView({ block: "nearest" });
    });
  }
  function openFloorOpeningCheck(id: string) {
    setPanel("checks");
    inspectorFocus.expand();
    requestAnimationFrame(() => {
      const check = document.getElementById(id);
      if (check instanceof HTMLDetailsElement) check.open = true;
      (check ?? document.getElementById("floor-opening-framing"))?.scrollIntoView({ block: "start" });
    });
  }
  function reuseOffcut(id:string){safe(()=>{const old=current.current.pieces.find((p)=>p.id===id&&p.offcut);if(!old)return;const candidate={...old,offcut:false,name:old.name.replace(/^Offcut · /,"Reused · ")};const clear=placeWood(current.current,candidate,candidate.position);if(clear.blocked)throw Error("Choose a clear position for this offcut.");candidate.position=clear.position;change((p)=>({...p,pieces:p.pieces.map((row)=>row.id===id?candidate:row)}));inspectStock(id);notify("Offcut reused. Its original stock source is preserved.");});}
  function openPanelOffcut(offcutId: string, width?: number, length?: number) {
    if (!canLeaveWorkingDraft()) return;
    const target = workspaceCamera.current?.getTarget();
    const center: V3 = target ? [target.x * 12, 0, target.z * 12] : [0, 0, 0];
    setStage(null);
    setExplode(false);
    setGuidePartFocus(null);
    setShowOffcuts(false);
    setPanel("part");
    setPanelOffcutDraft({ projectId: project.id, offcutId, width, length, center });
    setModal("panel-offcut");
  }
  function openUsableOffcut(offcutId: string) {
    if (!canLeaveWorkingDraft()) return;
    setUsableOffcutDraft({ projectId: project.id, offcutId });
    setModal("usable-offcut");
  }
  function openOffcutSplit(offcutId: string, preset?: OffcutSplitPreset) {
    if (!canLeaveWorkingDraft()) return;
    setOffcutSplitDraft({ projectId: project.id, offcutId, preset });
    setModal("offcut-split");
  }
  objectActions.current={copy:copySelection,paste:()=>pasteSelection(),duplicate:clonePiece,nudge:nudgeSelection};
  const selectionElevation = useMemo(() => {
    if (piece) {
      const box = bounds(piece);
      return { bottom: box.min[1], top: box.max[1], hasWood: false };
    }
    const section = project.sections.find(({ id }) => id === selectedSectionId);
    if (!section) return;
    const ids = movingSectionIds(project, section);
    const members = project.pieces.filter(({ id, offcut }) => ids.has(id) && !offcut);
    const boxes = members.map(bounds);
    if (boxes.length) return {
      bottom: Math.min(...boxes.map(({ min }) => min[1])),
      top: Math.max(...boxes.map(({ max }) => max[1])),
      hasWood: members.some((part) => material(part.material).wood),
    };
  }, [piece, project, selectedSectionId]);
  function setSelectionBottom(value: number) {
    if (!canLeaveWorkingDraft()) return;
    if (piece) safe(() => {
      const trial = previewPartElevation(current.current, piece, value);
      if (trial.changed) move(piece.id, trial.part.position, piece.rotation, true);
      if (trial.stop) notify(trial.stop);
    });
    else if (selectionElevation) moveSelectionVertically(value - selectionElevation.bottom, true);
  }
  const movementTools = <ObjectMovement key={`move-${piece?.id ?? selectedSectionId ?? ""}`}
    onMove={() => setMode("move")} onLift={() => setMode("lift")} onNudge={nudgeSelection}
    onCopy={copySelection} onPaste={() => pasteSelection()} onDuplicate={clonePiece}
    hasClipboard={hasObjectClipboard} increment={moveIncrement} onIncrement={setMoveIncrement}
    elevation={selectionElevation} lifting={mode === "lift"}
    onSetBottom={setSelectionBottom} />;
  const deletePiece = () => {
    if (piece) {
      change((p) => ({
        ...p,
        pieces: p.pieces.filter((x) => x.id !== piece.id),
        joints: p.joints.filter((j) => j.a !== piece.id && j.b !== piece.id),
      }));
      setSelected(null);
    }
  };
  const selectedForChat = useMemo(() => shownProposal ? draftPicked : selected && !selectedSectionId
    ? (chatPicked.at(-1) === selected ? chatPicked : [selected]).filter((id) => project.pieces.some((part) => part.id === id && !part.offcut))
    : [], [shownProposal, draftPicked, selected, selectedSectionId, chatPicked, project.pieces]);
  const modelDimensions = useMemo(() => showModelMeasurements
    ? modelMeasurements(shownProposal?.project ?? project, selectedForChat, shownProposal ? null : selectedSectionId)
    : undefined, [showModelMeasurements, shownProposal, project, selectedForChat, selectedSectionId]);
  const visibleThread = pendingChat ?? project.workspaceChats?.find(({ id }) => id === threadId);
  const activeAnswer = chatAnswer?.threadId === visibleThread?.id ? chatAnswer?.value : undefined;
  function selectForChat(id: string, extend: boolean) {
    if (!id || !(shownProposal?.project ?? project).pieces.some((part) => part.id === id && !part.offcut)) return;
    const next = !extend ? [id] : selectedForChat.includes(id) ? selectedForChat.filter((value) => value !== id) : [...selectedForChat, id];
    if (shownProposal) {
      setDraftPicked(next);
      return;
    }
    setSelectedSectionId(null);
    setSelectionScope("part");
    setChatPicked(next);
    setSelected(next.at(-1) ?? null);
  }
  function clearChatSelection() {
    if (shownProposal) { setDraftPicked([]); return; }
    setChatPicked([]);
    setSelected(null);
    setSelectedSectionId(null);
  }
  function saveChatOnly(thread: SavedWorkshopChat) {
    const next = saveWorkspaceThread(current.current, thread);
    draftTouched.current = true;
    current.current = next;
    setProject(next);
    setSaved(false);
    return next;
  }
  function replyTo(thread: SavedWorkshopChat, text: string, pendingRequest?: string) {
    return { ...thread, pendingRequest,
      messages: [...thread.messages, { role: "assistant" as const, text: text.trim().slice(0, 4000) }].slice(-200) };
  }
  function previewGrid(input: CabinetGridInput) {
    if (!visibleThread || chatRequest.current || !canLeaveWorkingDraft()) return;
    if (activeChatDraft) throw Error("Apply or discard the current preview first.");
    const source = current.current;
    const { proposal, text } = cabinetGridProposal(source, input);
    const recorded = saveChatOnly(replyTo(visibleThread, [text, workshopProposalReview(source, proposal, ownedTools)].filter(Boolean).join("\n\n")));
    setChatDraft({ source: recorded, threadId: visibleThread.id, value: proposal });
    setChatAnswer(undefined);
    setDraftPicked([]);
    setStage(null);
    setExplode(false);
    setMode("select");
    setView(({ nonce }) => ({ preset: "iso", nonce: nonce + 1 }));
  }
  const legacyShelfTarget = !shownProposal ? project.ideaBindings.map((binding) => ({
    bindingId: binding.id,
    entryIds: binding.entries.filter(({ spec }) => spec.type === "furniture" && spec.recipe.kind === "shelf" && !spec.recipe.shelfRails).map(({ id }) => id),
  })).find(({ entryIds }) => entryIds.length > 0) : undefined;
  const draftChecks = useMemo(() => shownProposal && panel === "checks"
    ? { findings: shownProposal.buildReview?.findings ?? validate(shownProposal.project), coverage: connectionCoverage(shownProposal.project) } : undefined,
  [shownProposal, panel]);
  const draftMaterials = useMemo(() => shownProposal && panel === "materials"
    ? { rows: bom(shownProposal.project), supplies: supplyRows(shownProposal.project) } : undefined,
  [shownProposal, panel]);
  const measuredShelves = project.ideaBindings.flatMap((binding) => binding.entries.flatMap(({ id, spec, sections }) => {
    if (spec.type !== "furniture" || !spec.recipe.bins) return [];
    const { name, bins, width, height, depth } = spec.recipe;
    return [{
      id, name, bins, dimensions: { width, height, depth },
      target: { bindingId: binding.id, entryIds: [id] }, sections,
    }];
  }));
  const selectedShelfSection = selectedSectionId ??
    (selected ? project.sections.find(({ pieceIds }) => pieceIds.includes(selected))?.id : undefined);
  const selectedShelf = measuredShelves.find(({ sections }) => sections.some(({ sectionId }) => sectionId === selectedShelfSection));
  const measuredShelf = selectedShelf ?? (measuredShelves.length === 1 ? measuredShelves[0] : undefined);
  const shelfCutListStepId = measuredShelves.length
    ? project.steps.find(({ generated }) => generated?.kind === "project-preparation")?.id
    : undefined;
  const emptyWorkshop = !hasBuildParts && !project.pieces.length && !shownProposal;
  const startMeasuredShelf = emptyWorkshop && !pendingChat;
  const showChatPanel = chatOpen && !focusWorkspace;
  const chatActionLabel = showChatPanel ? "Hide chat" : emptyWorkshop ? "Design in chat" : "Show chat";
  const shelfDimensionsButton = measuredShelf && !shownProposal && !pendingChat &&
    <button type="button" className="button secondary" data-shelf-dimensions onClick={(event) => {
      event.currentTarget.focus({ preventScroll: true });
      shelfFormInvoker.current = event.currentTarget;
      setModal("shelf-dimensions");
    }}><Ruler size={15} /><span>Edit shelf dimensions</span></button>;
  const workspaceProposal = !chatOpen || focusWorkspace ? shownProposal : undefined;
  const showPartQuickTools = !shownProposal && !workspaceReviewActive && !activeFastenerLayoutPreview &&
    !activeConnectorPreview && panel !== "fit-stock" && mode !== "measure" && mode !== "fastener";

  function toggleWorkshopInspector() {
    const opening = focusWorkspace || !detailsOpen;
    if (opening && window.matchMedia("(max-width: 939px)").matches) {
      setChatOpen(false);
      setLibraryOpen(false);
      enterDockedInspector.current = true;
    }
    setDetailsOpen(opening);
    setFocusWorkspace(false);
  }

  function openWorkshopInspector(next: "checks" | "part" | "step", invoker: HTMLButtonElement) {
    if (!canLeaveWorkingDraft()) return;
    setReturnToConnections(false);
    setReturnToPreparation(false);
    setPanel(next);
    setFocusWorkspace(false);
    if (inspectorFocus.compact) inspectorFocus.expand(invoker);
    else {
      setDetailsOpen(true);
      if (window.matchMedia("(max-width: 939px)").matches) setChatOpen(false);
      requestAnimationFrame(() => {
        inspectorFocus.inspectorRef.current?.focus({ preventScroll: true });
        inspectorFocus.inspectorRef.current?.scrollIntoView({ block: "nearest" });
      });
    }
    inspectorFocus.scrollRef.current?.scrollTo(0, 0);
  }

  function stageShelfProposal(value: WorkshopProposal, text: string, target?: WorkshopTarget, fromForm = false) {
    const source = current.current;
    const prior = target && source.workspaceChats?.find(({ bindingId }) => bindingId === target.bindingId);
    const thread = prior ?? newWorkspaceThread(value.title, [], target?.bindingId);
    const recorded = saveChatOnly(replyTo(thread, [text, workshopProposalReview(source, value, ownedTools)].filter(Boolean).join("\n\n")));
    setChatDraft({ source: recorded, threadId: thread.id, value });
    setChatAnswer(undefined);
    setThreadId(thread.id);
    setChatTarget(target);
    setDraftPicked(fromForm ? value.focusAfterApply ?? [] : []);
    const compact = window.matchMedia("(max-width: 939px)").matches;
    setChatOpen(!fromForm || !compact);
    if (fromForm && compact) setDetailsOpen(false);
    setFocusWorkspace(false);
    setStage(null);
    setExplode(false);
    setMode("select");
    setView(({ nonce }) => ({ preset: "iso", nonce: nonce + 1 }));
  }

  function previewShelfChange(target: WorkshopTarget, bins?: ShelfBins) {
    if (chatRequest.current || !canLeaveWorkingDraft()) return;
    safe(() => {
      if (activeChatDraft) throw Error("Apply or discard the current preview first.");
      const source = current.current;
      const value = bins ? shelfSizingProposal(source, target, bins) : shelfRepairProposal(source, target);
      stageShelfProposal(value, bins ? value.plan?.summary ?? "" : "I added rails and bearing blocks under the shelves in this preview.", target);
    });
  }

  function previewMeasuredShelf(dimensions: ShelfDimensions, bins: ShelfBins) {
    if (chatRequest.current || activeChatDraft)
      throw Error("Finish the current Workshop request or preview first.");
    if (!canLeaveWorkingDraft()) return;
    const existing = modal === "shelf-dimensions" ? measuredShelf : undefined;
    if (modal === "shelf-dimensions" && !existing) throw Error("Select a measured shelf and reopen its dimensions.");
    const changed = existing ? (["width", "height", "depth"] as const).flatMap((axis) => {
      const before = existing.dimensions[axis];
      const after = dimensions[axis];
      return before !== after && before !== undefined && after !== undefined
        ? [`${axis[0].toUpperCase() + axis.slice(1)}: ${formatPreciseInches(before)} → ${formatPreciseInches(after)}`] : [];
    }) : [];
    if (existing && !changed.length) throw Error("Change a shelf dimension before previewing.");
    const source = current.current;
    const value = shelfSizingProposal(source, existing?.target, bins, dimensions);
    const shelfDimensionChanges = changed.length ? changed.join(" · ") : undefined;
    shelfPreviewInvoker.current = shelfFormInvoker.current;
    const focusAfterApply = shelfSelectionAfterSizing(source, value.project, selectedForChat);
    stageShelfProposal({ ...value, shelfDimensionChanges, focusAfterApply },
      value.plan?.summary ?? "", existing?.target, true);
    setModal(null);
    requestAnimationFrame(() => {
      const region = document.querySelector(".workshop-canvas-proposal") ??
        document.querySelector(".workshop-proposal-actions");
      (region?.querySelector<HTMLButtonElement>("button:not(:disabled)"))?.focus({ preventScroll: true });
    });
  }

  function restoreShelfPreviewFocus() {
    const invoker = shelfPreviewInvoker.current;
    if (!invoker) return;
    shelfPreviewInvoker.current = null;
    const closingFocus = document.activeElement;
    requestAnimationFrame(() => {
      const active = document.activeElement;
      // A newly focused control takes precedence over restoring the shelf launcher.
      if (active !== document.body && active !== closingFocus) return;
      const target = invoker.isConnected ? invoker
        : document.querySelector<HTMLButtonElement>("[data-shelf-dimensions], [data-start-measured-shelf]");
      (target ?? projectHeading.current?.querySelector("button"))?.focus({ preventScroll: true });
    });
  }
  function applyChatProposal(thread = visibleThread) {
    if (!thread || !activeChatDraft) return;
    safe(() => {
      if (!sameWorkshopSource(activeChatDraft.source, current.current)) throw Error("The project changed. Discard this preview and request the layout again.");
      const { value } = activeChatDraft;
      if (value.blocked) throw Error(value.blocked);
      const candidate = value.project;
      const applied = value.shelfDimensionChanges ?? "Applied the proposal to the workshop.";
      const guideMessage = !guideIsCurrent(candidate) ? " Open Guide to retry generation."
        : value.buildReview?.requiresReview ? " The build guide is updated. Resolve the review findings before building."
          : " The build guide is updated.";
      const next = change(saveWorkspaceThread({ ...candidate, workspaceChats: current.current.workspaceChats }, replyTo({
        ...thread,
        bindingId: value.bindingId ?? thread.bindingId,
        sectionIds: value.sectionIds ?? thread.sectionIds,
      }, `${applied}${value.shelfDimensionChanges ? "." : ""}${guideMessage}`)));
      setStepId(next.steps[0].id);
      setChatDraft(undefined);
      setDraftPicked([]);
      setChatAnswer(undefined);
      const focus = value.focusAfterApply?.filter((id) => next.pieces.some((piece) => piece.id === id && !piece.offcut)) ?? [];
      setChatPicked(focus);
      setSelected(focus.at(-1) ?? null);
      setSelectedSectionId(value.shelfDimensionChanges && next.sections.some(({ id }) => id === selectedSectionId) ? selectedSectionId : null);
      setStage(null);
      setMode("select");
      if (value.shelfDimensionChanges) setToast({ text: `${applied}.${guideMessage}`, aboveWorkflow: true });
      const sites = value.concreteBaseSites?.filter(({ wind }) => !!wind) ?? [];
      restoreShelfPreviewFocus();
      if (sites.length) {
        const { posts, postConnections } = floorLoadPathAnalyses(next);
        const drafts = sites.flatMap(({ baseId, postId, wind }) => {
          const post = posts.find((row) => row.postId === postId);
          const joint = postConnections.get(postId)?.find(({ jointKey, otherId }) => jointKey === "base" && otherId === baseId);
          const draft = post && joint && wind && createFloorPostWindDraft(next, post.id, joint, wind);
          return draft ? [draft] : [];
        });
        const focus = drafts.at(-1);
        setPostWindDrafts((previous) => [...previous.filter(({ reviewId }) => !drafts.some((draft) => draft.reviewId === reviewId)), ...drafts]);
        if (focus) openFloorPostCheck(focus.reviewId, false, "base");
      }
    });
  }
  function discardChatProposal(thread = visibleThread) {
    if (!thread) return;
    saveChatOnly(replyTo(thread, "The proposal was discarded."));
    setChatDraft(undefined);
    setDraftPicked([]);
    setChatAnswer(undefined);
    restoreShelfPreviewFocus();
  }
  async function sendWorkshopMessage(text: string, floorBacking?: { sectionId: string; layout: FloorNailLayout }, images?: PlannerImage[]) {
    if (chatRequest.current || !canLeaveWorkingDraft()) return;
    const source = current.current;
    const prior = visibleThread ?? newWorkspaceThread(text, [], chatTarget?.bindingId);
    const message: ChatMessage = { role: "user", text, ...(images?.length ? { imageNames: images.map(({ name }) => name) } : {}) };
    const thread: SavedWorkshopChat = { ...prior, messages: [...prior.messages, message].slice(-199) };
    const request = text.trim().replace(/[.!]+$/, "");
    if (!images?.length && activeChatDraft && /^(?:apply(?: the (?:proposal|plan|changes))?|add it|accept(?: the proposal)?)$/i.test(request)) {
      applyChatProposal(thread);
      return;
    }
    if (!images?.length && activeChatDraft && /^(?:discard|cancel)(?: (?:it|the (?:proposal|plan)))?$/i.test(request)) {
      discardChatProposal(thread);
      return;
    }
    const controller = new AbortController();
    chatRequest.current = controller;
    setChatAnswer(undefined);
    setPendingChat(thread);
    try {
      const target = chatTarget ?? (prior.bindingId && source.ideaBindings.some(({ id }) => id === prior.bindingId) ? { bindingId: prior.bindingId } : undefined);
      const reply = floorBacking ? partitionBackingTurn(source, shownProposal, floorBacking.sectionId, undefined, floorBacking.layout)
        : await workshopTurn({ project: source, proposal: shownProposal, target, prompt: text, images,
        thread: prior, cabinetGrid: activeAnswer?.kind === "cabinet-grid" ? activeAnswer.value : undefined,
        selected: selectedForChat, stepId: activeStepId, findings,
        selectedSectionId: selectedSectionId ?? source.sections.find(({ pieceIds }) => selected && pieceIds.includes(selected))?.id ?? null,
        signal: controller.signal, owned: ownedTools });
      if (controller.signal.aborted || current.current.id !== source.id) return;
      if (current.current !== source) throw Error("The project changed while I was working. Send the request again against the current model.");
      const summary = reply.proposal && reply.proposal !== shownProposal ? workshopProposalReview(source, reply.proposal, ownedTools) : "";
      const response = replyTo(thread, [reply.text, summary].filter(Boolean).join("\n\n"), reply.pendingRequest);
      const recorded = saveChatOnly(response);
      if (reply.proposal || shownProposal) setChatDraft({ source: recorded, threadId: thread.id, value: (reply.proposal ?? shownProposal)! });
      if (reply.proposal && !shownProposal) {
        setStage(null);
        setExplode(false);
        setMode("select");
        setView(({ nonce }) => ({ preset: "iso", nonce: nonce + 1 }));
      }
      if (reply.selected) {
        if (reply.proposal || shownProposal) setDraftPicked(reply.selected);
        else {
          setChatPicked(reply.selected);
          setSelected(reply.selected.at(-1) ?? null);
          setSelectedSectionId(null);
          setSelectionScope("part");
          setMode("select");
          setStage(null);
        }
      }
      if (reply.answer) setChatAnswer({ threadId: thread.id, value: reply.answer });
      setThreadId(thread.id);
    } catch (error) {
      if (!controller.signal.aborted && current.current.id === source.id) {
        const canKeepPreview = current.current === source;
        const recorded = saveChatOnly(replyTo(thread, error instanceof Error ? error.message : "I couldn't complete that request.", prior.pendingRequest));
        if (shownProposal && canKeepPreview)
          setChatDraft({ source: recorded, threadId: thread.id, value: shownProposal });
        setThreadId(thread.id);
      }
    } finally {
      if (chatRequest.current === controller) {
        chatRequest.current = null;
        setPendingChat(null);
      }
    }
  }
  function playSelectedMotion(opening: boolean) {
    if (!quickMotionPlan || shownProposal) return;
    safe(() => {
      const result = runMotionTest(project, quickMotionPlan, quickMotionPlan.testSetup);
      if (!result.review) throw Error(result.error ?? "Check the motion setup first.");
      const review = result.review;
      const end = motionReviewTravel(review);
      const from = activeQuickMotion?.value.travel ?? 0;
      const stop = review.playbackLimit(from, opening ? end : 0);
      const show = (travel: number, finished: boolean) => setQuickMotion({
        project, planId: quickMotionPlan.id, opening, moving: !finished,
        value: {
          ...review.preview(travel, finished ? stop.inspectAt : undefined, finished ? stop.siteFaceId : undefined, finished ? stop.phase : undefined),
          uncertainLimit: finished && stop.uncertain,
          clearanceStop: finished ? stop.clearanceStop : undefined,
          gapEndpoints: finished ? stop.gapEndpoints : undefined,
        },
      });
      setStage(null);
      setExplode(false);
      setMotionPreview(null);
      setLidMotionPreview(null);
      setSectionMotionPreview(null);
      show(from, from === stop.travel);
      quickPlayback.play(from, stop.travel, end, show);
    });
  }
  function launchTimeline(id?: string, returnToBooklet = false, partId?: string) {
    setBookletOpen(false);
    setTimelineLaunch({ stepId: id, partId, returnToBooklet });
  }
  function showGuideStep(id: string) {
    setBookletOpen(false);
    setDetailsOpen(true);
    setFocusWorkspace(false);
    if (guidePartFocus) exitGuidePartView();
    setStepId(id);
    setPanel("step");
    setStage(project.steps.findIndex((step) => step.id === id));
  }
  const notification = toast && ((modal !== "cut" && modal !== "board-cut-list") || toast.error) && (
    <div className={`toast ${toast.error ? "error" : ""}`} role="status">
      {toast.error ? (
        <AlertTriangle size={17} />
      ) : (
        <CheckCircle2 size={17} />
      )}
      <span>{toast.text}</span>
      <button
        aria-label="Dismiss notification"
        onClick={() => setToast(null)}
      >
        <X size={14} />
      </button>
    </div>
  );
  const checkProject = shownProposal?.project ?? project;
  const showStairPlanner = deckStairTarget.nonce > 0 || !!checkProject.deckStairFlights?.length;
  const stairPlanner = <DeckStairPanel key={`${project.id}/stairs/${deckStairTarget.nonce}`} project={checkProject}
    initial={deckStairTarget} focused={deckStairTarget.nonce > 0}
    onSplit={openStairLanding}
    onSave={shownProposal ? undefined : (upper, lower, input) => safe(() => change((live) => saveDeckStair(live, upper, lower, input)))} />;
  return (
    <div className={`app-shell${labelPrint ? " printing-part-labels" : ""}`}
      data-chat-open={chatOpen && !focusWorkspace}
      data-details-open={detailsOpen && !focusWorkspace}
      data-bottom-open={bottomOpen && !focusWorkspace}
      data-workspace-focus={focusWorkspace}
      data-chat-proposal={!!shownProposal}
      onDragEnter={projectDrag}
      onDragOver={projectDrag}
      onDragLeave={(event) => {
        if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget))
          setDraggingProjectFiles(false);
      }}
      onDrop={projectDrop}>
      {draggingProjectFiles && canDropProjectFiles && (
        <div className="project-drop-hint" role="status">
          <span><ArrowDownToLine size={22} /> Drop Yardwork projects here</span>
        </div>
      )}
      <header className="topbar">
        <button
          className="brand"
          onClick={() => setModal("help")}
          aria-label="About Yardwork"
        >
          <span className="brand-mark">
            <span />
          </span>
          yardwork<span className="beta">EARLY BUILD</span>
        </button>
        <div className="breadcrumb">
          <button onClick={openProjects}>My workshop</button>
          <ChevronRight size={13} />
          <span>{project.name}</span>
        </div>
        <div className="top-actions">
          <button
            className="button secondary open-projects"
            onClick={openProjects}
          >
            <FolderOpen size={15} />
            Open project
          </button>
          {hasObjectClipboard&&<button className="button secondary" onClick={()=>pasteSelection()}>Paste object</button>}
          <span className={`save-state ${saved && !connectorDraftDirty && !fittedDraftDirty ? "saved" : ""}`}>
            <span />
            {connectorDraftDirty ? "Connector draft" : fittedDraftDirty ? "Fitted-stock draft" : saved ? "Saved to library" : "Browser draft"}
          </span>
          <button
            className="icon-button"
            aria-label="Project settings"
            onClick={() => setModal("settings")}
          >
            <Settings2 size={18} />
          </button>
          <button
            type="button"
            popoverTarget={nativePopover ? "workshop-export" : undefined}
            aria-controls="workshop-export"
            aria-expanded={exportOpen}
            onClick={(event) => {
              exportTrigger.current = event.currentTarget;
              if (!nativePopover) setExportOpen(!exportOpen);
            }}
            className="button secondary"
            aria-label="Export"
          >
            <ArrowUpFromLine size={15} />
            <span>Export</span>
          </button>
          <button
            id="save-project"
            onClick={save}
            disabled={busy}
            className="button primary"
            aria-label="Save project"
          >
            {busy ? <Loader2 size={15} className="spin" /> : <Save size={15} />}
            <span>Save project</span>
          </button>
        </div>
      </header>
      <WorkshopChat project={shownProposal?.project ?? project} saved={project.workspaceChats ?? []} thread={visibleThread} selected={selectedForChat} busy={!!pendingChat}
        starter={chatStarter} onBrowseIdeas={() => setModal("project-ideas")}
        onSelect={selectForChat} onClear={clearChatSelection} onThread={(id) => {
          setChatTarget(undefined); setChatAnswer(undefined); setDraftPicked([]); setThreadId(id);
        }}
        answer={activeAnswer?.kind === "build" ? <BuildQuestionResult answer={activeAnswer.value} compact onAction={(action) => safe(() => openAskedBuildReview(action))} />
          : activeAnswer?.kind === "connection" ? <ConnectionQuestionResult answer={activeAnswer.value} preview={!!shownProposal} onAction={(action) => safe(() => openAskedConnection(action))} />
          : activeAnswer?.kind === "cabinet-grid" ? <CabinetGridForm key={visibleThread?.messages.length} initial={activeAnswer.value} onPreview={previewGrid} />
          : shownProposal?.buildReview ? <BuildQuestionResult answer={shownProposal.buildReview.answer} compact onAction={(action) => safe(() => openAskedBuildReview(action))} /> : undefined}
        proposal={shownProposal ?? (activeChatDraft ? { title: activeChatDraft.value.title, blocked: "The project changed. Discard this preview before applying another proposal." } : undefined)}
        reviewRequired={shownProposal?.buildReview?.requiresReview}
        onRestorePlacements={shownProposal && restorableProposalPlacements(project, shownProposal.project, selectedForChat).length
          ? () => void sendWorkshopMessage("Restore selected placements") : undefined}
        onApply={() => applyChatProposal()} onDiscard={() => discardChatProposal()}
        onSubmit={(text, images) => void sendWorkshopMessage(text, undefined, images)} onCancel={() => chatRequest.current?.abort()} />
      <aside id="workshop-library" className="library workshop-library" hidden={!libraryOpen}>
        <div className="library-heading">
          <h2>Library</h2>
          <button type="button" className="icon-button" aria-label="Close library" onClick={() => setLibraryOpen(false)}><X size={16} /></button>

        </div>
        <button type="button" className="button secondary cabinet-grid-start" onClick={() => setModal("project-ideas")}>
          <Search size={15} /> Browse home projects
        </button>
        <button type="button" className="button secondary cabinet-grid-start" disabled={!!pendingChat} onClick={() => {
          setLibraryOpen(false);
          setChatOpen(true);
          setFocusWorkspace(false);
          void sendWorkshopMessage("Plan a cabinet grid");
        }}><Layers3 size={15} /> Cabinet grid</button>
        <div className="segmented">
          <button
            className={library === "parts" ? "active" : ""}
            onClick={() => setLibrary("parts")}
          >
            <Package size={14} />
            Materials
          </button>
          <button
            className={library === "assemblies" ? "active" : ""}
            onClick={() => setLibrary("assemblies")}
          >
            <Layers3 size={14} />
            Assemblies
          </button>
          <button className={library === "cuts" ? "active" : ""} onClick={() => setLibrary("cuts")}><Scissors size={14}/>Cut pool ({offcutCount + uncutRimFoamOffcuts(project).length + availableRoundDuctOffcuts(project).length + (project.backerRodOffcuts?.length ?? 0)})</button>
        </div>
        {library === "cuts" ? <CutPool key={`${project.id}/${project.openingCutoutRecords?.length ?? 0}`}
          project={project} cutSources={currentCutSources} onInspect={inspectStock} onReuse={reuseOffcut} onCutPanel={openPanelOffcut}
          onSplit={openOffcutSplit} onMeasure={openUsableOffcut}
          onOpenCutOrder={currentOffcutCuts.length || currentUnavailableOffcuts.length ? () => openOffcutCutOrder() : undefined}
          rimReview={rimSealReview} onStockChange={change}
          onPlanRim={(project.sections.some(({ generator }) => generator?.type === "foundation") || !!project.rimAirSeals?.length) ? () => {
            setRimSealTarget(undefined);
            setModal("rim-air-seal");
          } : undefined}
          onAdd={() => setModal("measured-offcut")}
          onReviewReuse={(offcutId) => safe(() => {
            if (!canLeaveWorkingDraft()) return;
            const plan = planOffcutReuse(current.current, offcutId ? [offcutId] : undefined);
            setOffcutReuseReview({ plan, offcutId });
            setModal("offcut-reuse");
          })} /> : library === "parts" ? (
          <>
            <label className="search-field">
              <Search size={16} />
              <input
                placeholder="Find a material…"
                aria-label="Find a material"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <kbd>⌕</kbd>
            </label>
            <div className="categories">
              {[
                "All",
                "Lumber",
                "Panels",
                "Roof & wire",
                "Fasteners",
                "Brackets",
                "Rods",
              ].map((c) => (
                <button
                  key={c}
                  className={filter === c ? "active" : ""}
                  onClick={() => setFilter(c)}
                >
                  {c}
                </button>
              ))}
            </div>
            <MaterialLibrary category={filter} search={search} onPreview={previewMaterialDrop} onPlace={requestMaterial} />
            <div className="drag-hint">
              <MousePointer2 size={15} />
              <span>Drag into the workspace or use +.</span>
            </div>
          </>
        ) : (
          <div className="assembly-list">
            <button
              className="assembly-card"
              onClick={() => {
                setAssistantTarget("");
                setPrompt(
                  "Build a wall 8 ft wide and 6 ft tall, 16 inches on center",
                );
                setProposal(null);
                setModal("assistant");
              }}
            >
              <div className="assembly-art wall-art">▥</div>
              <strong>Framed wall</strong>
              <small>
                Width, height, spacing, and optional window opening.
                <br />
                Every board stays editable.
              </small>
              <span>
                Configure wall <ArrowRight size={14} />
              </span>
            </button>
            <button
              className="assembly-card"
              onClick={() => configureBase()}
            >
              <div className="assembly-art floor-art">▤</div>
              <strong>Floor & foundation</strong>
              <small>
                Start with a base.
                <br />
                Build up, piece by piece.
              </small>
              <span>
                Configure base <ArrowRight size={14} />
              </span>
            </button>
            <button
              className="button secondary full"
              onClick={() => { setStudyId("storage-banquette"); setModal("studies"); }}
            >
              <Layers3 size={16} />
              Browse example builds
            </button>
            <button className="text-button" onClick={() => replace(blank())}>
              <Plus size={15} />
              Start a new project
            </button>
          </div>
        )}
      </aside>
      <main className="workbench">
        <div className="project-heading" ref={projectHeading}>
          <div>
            <h1 aria-label={project.name}>
              {project.name}
              <button
                aria-label="Rename project"
                title="Project settings"
                onClick={() => setModal("settings")}
              >
                <Settings2 size={16} />
              </button>
            </h1>
          </div>
          <div className="design-actions" data-empty-workshop={emptyWorkshop || undefined}
            data-inspector-returnable={inspectorFocus.returnable || undefined}>
            <button
              className="button secondary zone-button"
              onClick={() => setModal("zone")}
            >
              <Ruler size={14} />
              {project.workZone
                ? `${format(project.workZone.width)} W × ${format(project.workZone.depth)} D × ${format(project.workZone.height)} H`
                : "Set work zone"}
            </button>
            <button type="button" className="icon-button workshop-view-toggle workshop-empty-entry" aria-label="Import a plan"
              onClick={() => {
                setImportKind("project"); setLibraryOpen(false); setModal("import");
              }}><ArrowDownToLine size={16} /><span>Import a plan</span></button>
            <button type="button" className="icon-button workshop-view-toggle workshop-empty-entry" aria-label={chatActionLabel}
              aria-controls="workshop-chat" aria-expanded={showChatPanel}
              onClick={() => {
                const opening = !showChatPanel;
                if (opening && window.matchMedia("(max-width: 939px)").matches) {
                  setDetailsOpen(false);
                  setLibraryOpen(false);
                }
                enterEmptyChat.current = opening && emptyWorkshop;
                setChatOpen(opening);
                setFocusWorkspace(false);
              }}><MessageSquare size={17} /><span>{chatActionLabel}</span></button>
            <button type="button" className="button secondary workshop-add" aria-controls="workshop-library" aria-expanded={libraryOpen}
              onClick={() => setLibraryOpen((open) => !open)}><Plus size={16} /> Add <ChevronDown size={13} /></button>
            <button type="button" className="icon-button workshop-view-toggle workshop-inspector-toggle"
              ref={inspectorLauncher} data-inspector-launcher
              aria-label={detailsOpen && !focusWorkspace ? "Hide inspector" : "Show inspector"}
              aria-controls="workshop-inspector" aria-expanded={detailsOpen && !focusWorkspace}
              onClick={toggleWorkshopInspector}><PanelRight size={17} /><span>Inspector</span></button>
            <button type="button" className="icon-button workshop-view-toggle" aria-label={focusWorkspace ? "Exit focus mode" : "Focus workspace"}
              aria-pressed={focusWorkspace} onClick={() => { setFocusWorkspace(!focusWorkspace); setLibraryOpen(false); }}>
              {focusWorkspace ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
            </button>
            <button type="button" className="button secondary inspector-focus-toggle"
              data-inspector-return={inspectorFocus.returnable || undefined}
              aria-controls="workshop-inspector" aria-expanded={inspectorFocus.focused}
              title={inspectorFocus.returnable ? "Return to inspector" : "Expand inspector"}
              onClick={(event) => {
                setFocusWorkspace(false);
                if (inspectorFocus.returnable) inspectorFocus.expand();
                else {
                  setDetailsOpen(true);
                  inspectorFocus.expand(event.currentTarget);
                }
              }}
            ><Expand size={14} />{inspectorFocus.returnable ? "Return to inspector" : "Expand inspector"}</button>
          </div>
        </div>
          {activeFastenerLayoutPreview && (
            <div className="lid-preview-banner" data-testid="layout-preview-banner">
              <span>
                {centeredEntryPreview
                  ? "Centered entry preview · direction only"
                  : contactRowPreview
                  ? `Screw row preview · ${activeFastenerLayoutPreview.candidateIds.length} marks`
                  : `Layout preview · ${activeFastenerLayoutPreview.candidateIds.length} new positions · ${activeFastenerLayoutPreview.selectedCandidateIds.length} selected`}
              </span>
              <button type="button" onClick={() => {
                setFocusWorkspace(false);
                setDetailsOpen(true);
                inspectorFocus.expand();
                const section = centeredEntryPreview ? ".fastener-centered-preview" : contactRowPreview ? ".fastener-strip-preview" : ".fastener-layout-panel";
                requestAnimationFrame(() => document.querySelector(section)?.scrollIntoView({ behavior: "smooth", block: "start" }));
              }}>
                {centeredEntryPreview ? "Return to entry preview" : contactRowPreview ? "Return to screw row" : "Return to layout"}
              </button>
            </div>
          )}
          {activeConnectorPreview && <div className="lid-preview-banner" data-testid="connector-preview-banner">
            <span>{activeConnectorPreview.plan.label} draft · entered wood paths · connector fit pending</span>
            <button type="button" onClick={() => { inspectorFocus.expand(); requestAnimationFrame(() => document.querySelector(".connectors-panel")?.scrollIntoView({behavior:"smooth",block:"start"})); }}>Return to connector plan</button>
          </div>}
          {panel === "fit-stock" && <div className="lid-preview-banner" data-testid="fitted-stock-preview-banner">
            <span>{fittedFacePick ? `Pick ${fittedFacePick.which} face on ${partLabel(project, fittedFacePick.pieceId)}` : activeFittedPreview ? `Fitted-stock preview · ${formatPreciseInches(activeFittedPreview.cutLength)} cut · not added` : "Fit stock between actual faces"}</span>
            <button type="button" onClick={() => {
              inspectorFocus.expand();
              requestAnimationFrame(() => {
                const target = document.querySelector<HTMLElement>(".fitted-stock-results") ?? document.querySelector<HTMLElement>(".fitted-stock-panel");
                target?.focus({preventScroll:true});
                target?.scrollIntoView({behavior:"smooth",block:"start"});
              });
            }}>Return to fitted stock</button>
          </div>}
          {(showOffcuts || selectedOffcut) && !workspaceReviewActive && !["fit-stock","fasteners","connectors","hinges","attachments","restraints"].includes(panel) && <div className="lid-preview-banner" data-testid="offcut-view-status">
            <span>{showOffcuts ? `${offcutCount} offcut stock records visible` : `Inspecting ${partLabel(project, selectedOffcut!.id)} · offcut stock`}</span>
            <button type="button" onClick={() => {
              setShowOffcuts(false);
              if (selectedOffcut) select(assemblyPartForOffcut(project, selectedOffcut.id) ?? "");
              setView((previous) => ({...previous,nonce:previous.nonce + 1}));
            }}>Back to assembly</button>
          </div>}
          {activeLidPreview && (
            <div className={`lid-preview-banner${activeLidPreview.focusPair ? " motion-pair-banner" : ""}`} role="status">
              <span data-testid="lid-preview-label" data-lid-id={activeLidPreview.piece.id} data-angle={activeLidPreview.angle} data-position={JSON.stringify(activeLidPreview.piece.position)} data-rotation={JSON.stringify(activeLidPreview.piece.rotation)} data-stay-arms={activeLidPreview.stayLinks?.reduce((n, link) => n + (link.arms?.length ?? 0), 0)}>
                Lid travel preview · {lidSiteAngle(activeLidPreview.angle)}
                {activeLidPreview.siteFaceHits?.length ? activeLidPreview.atLimit ? " · Reached measured clearance limit" : " · lid clearance shortfall" : ""}
                {activeLidPreview.interferenceIds?.length
                  ? activeLidPreview.envelopeOnly
                    ? " · Possible contact · Part envelope in red"
                    : activeLidPreview.atLimit ? " · Contact ahead · Parts in red" : ` · ${activeLidPreview.interferenceIds.length} overlapping part(s) in red`
                  : ""}
                {activeLidPreview.stayArmHitIds?.length
                  ? activeLidPreview.stayArmContactAhead ? " · Stay arm contact ahead" : " · Stay arm overlap in red"
                  : ""}
                {!!activeLidPreview.stayArmReviewIds?.length && " · Stay arm clearance needs review · Parts in amber"}
                {activeLidPreview.outsideZoneFaces?.length ? ` · ${activeLidPreview.atLimit ? "Reached" : "outside"} ${activeLidPreview.outsideZoneFaces.join(", ")}${activeLidPreview.atLimit ? " work-zone limit" : ""}` : ""}
                {activeLidPreview.focusPair && ` · Focused on ${activeLidPreview.focusPair.map((id) => partLabel(project, id)).join(" and ")}`}
              </span>
              {activeLidPreview.focusPair && (
                <button type="button" onClick={() => setLidMotionPreview({ project, value: { ...activeLidPreview, focusPair: undefined } })}>
                  Show full project
                </button>
              )}
              {activeLidPreview.focusPair && (
                <button type="button" onClick={() => editClearanceObstruction(activeLidPreview.focusPair![1], {
                  kind: "lid", sectionId: activeLidPreview.sectionId,
                })}>
                  Edit obstruction
                </button>
              )}
              {(panel === "lid-travel" || panel === "hinges" || panel === "sections") && (
                <button type="button" onClick={() => inspectorFocus.expand()}>Return to lid controls</button>
              )}
              <button className="button" onClick={() => setLidMotionPreview(null)}>Exit preview</button>
            </div>
          )}
          {activeDriverPreview && (
            <div className="lid-preview-banner">
              <span>{activeDriverPreview.label} · {activeDriverPreview.detail}</span>
              <button type="button" className="button" onClick={() => setDriverPreview(null)}>Hide driver approach</button>
            </div>
          )}
          {shownDryerDuct && (
            <div className="lid-preview-banner">
              <span>Dryer duct layout · straight-run envelopes</span>
              <button type="button" onClick={() => inspectorFocus.expand()}>Return to duct layout</button>
              <button type="button" onClick={() => setDryerDuctProjectId(null)}>Hide dryer duct layout</button>
            </div>
          )}
          {panel === "checks" && shownPipeSeal?.project === project && <div className="lid-preview-banner">
            <span>Pipe and opening rings</span>
            <button type="button" onClick={() => {
              inspectorFocus.expand();
              requestAnimationFrame(() => document.getElementById("pipe-air-seal")?.scrollIntoView({ block: "start" }));
            }}>Return to pipe seal</button>
            <button type="button" onClick={() => setShownPipeSeal(null)}>Hide pipe rings</button>
          </div>}
          {panel === "sections" && shownCountertopSeam?.project === project && <div className="lid-preview-banner">
            <span>Countertop seam marks</span>
            <button type="button" onClick={() => {
              inspectorFocus.expand();
              requestAnimationFrame(() => document.getElementById("countertop-seal")?.scrollIntoView({ block: "start" }));
            }}>Return to countertop seal</button>
            <button type="button" onClick={() => setShownCountertopSeam(null)}>Hide seam marks</button>
          </div>}
          {activeMotionPreview && (
            <div className={`lid-preview-banner${activeMotionPreview.focusPair ? " motion-pair-banner" : ""}`}>
              <span data-testid="motion-preview-label" data-pose={activeMotionPreview.travel}>
                {activeMotionPreview.label} · {activeMotionPreview.positionText ?? motionDistance(activeMotionPreview.travel, activeMotionPreview.kind)}
                {activeMotionPreview.interferenceIds.length > 0 && (activeMotionPreview.envelopeOnly
                  ? " · Possible contact · Part envelope in red"
                  : activeMotionPreview.atLimit ? " · Contact ahead · Parts in red" : " · Interfering parts in red")}
                {activeMotionPreview.obstacleNames.length > 0 && ` · ${activeMotionPreview.obstacleNames[0]}${activeMotionPreview.obstacleNames.length > 1 ? ` +${activeMotionPreview.obstacleNames.length - 1}` : ""}`}
                {activeMotionPreview.outsideZoneFaces.length > 0 && ` · ${activeMotionPreview.atLimit ? "Reached" : "Outside"} ${activeMotionPreview.outsideZoneFaces.join(", ")} work-zone limit`}
                {activeMotionPreview.siteFaceNames.length > 0 && ` · ${activeMotionPreview.atLimit ? "Reached measured clearance limit" : "Measured clearance shortfall"} · ${activeMotionPreview.siteFaceNames.join(", ")}`}
                {activeMotionPreview.uncertainLimit && " · Stopped where clearance needs review"}
                {activeMotionPreview.clearanceStop && (
                  <>
                    {activeMotionPreview.clearanceStop.gap === undefined ? " · Stopped where the minimum gap needs review" : " · Stopped for minimum gap"}
                    {" · "}{formatPreciseInches(activeMotionPreview.clearanceStop.requirement.minimum)} required between{" "}
                    {partLabel(project, activeMotionPreview.clearanceStop.requirement.movingId)} and{" "}
                    {partLabel(project, activeMotionPreview.clearanceStop.requirement.otherId)}
                    {activeMotionPreview.clearanceStop.reason && ` · ${activeMotionPreview.clearanceStop.reason}`}
                    {activeMotionPreview.gapEndpoints && activeMotionPreview.clearanceStop.gap !== undefined &&
                      ` · Modeled gap ${formatPreciseInches(activeMotionPreview.clearanceStop.gap)}`}
                  </>
                )}
                {activeMotionPreview.focusPair && ` · Focused on ${activeMotionPreview.focusPair.map((id) => partLabel(project, id)).join(" and ")}`}
              </span>
              {activeMotionPreview.focusPair && (
                <button type="button" onClick={() => setMotionPreview({ project, value: { ...activeMotionPreview, focusPair: undefined, showApproachAxes: false } })}>
                  Show full project
                </button>
              )}
              {activeMotionPreview.contactApproach && activeMotionPreview.focusPair && (
                <button type="button" aria-pressed={!!activeMotionPreview.showApproachAxes}
                  onClick={() => setMotionPreview({ project, value: { ...activeMotionPreview, showApproachAxes: !activeMotionPreview.showApproachAxes } })}>
                  {activeMotionPreview.showApproachAxes ? "Hide part axes" : "Show part axes"}
                </button>
              )}
              {activeMotionPreview.focusPair && activeMotionPreview.focusTest && (
                <button type="button" onClick={() => editClearanceObstruction(activeMotionPreview.focusPair![1], {
                  kind: "motion", ...activeMotionPreview.focusTest!,
                })}>
                  Edit obstruction
                </button>
              )}
              {activeQuickMotion && <div className="quick-door-actions" role="group" aria-label={movingPart === "door" ? "Door motion" : "Drawer motion"}>
                <button type="button" disabled={activeQuickMotion.moving && activeQuickMotion.opening}
                  onClick={() => playSelectedMotion(true)}>Open {movingPart}</button>
                <button type="button" disabled={(activeQuickMotion.moving && !activeQuickMotion.opening) || (!activeQuickMotion.moving && activeQuickMotion.value.travel === 0)}
                  onClick={() => playSelectedMotion(false)}>Close {movingPart}</button>
              </div>}
              {panel === "motion" && !activeRemoval && !activeQuickMotion && (
                <button type="button" onClick={() => inspectorFocus.expand()}>Return to motion controls</button>
              )}
              {activeRemoval && <button type="button" onClick={() => inspectorFocus.expand()}>Return to removal controls</button>}
              {activeSectionMotion && <button type="button" onClick={() => {
                inspectorFocus.expand();
                const id = { bench: "sauna-bench-carry-in", casework: "casework-tip-up", route: "installation-route", banding: "edge-banding-plan" }[activeSectionMotion.target];
                requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }));
              }}>{{ bench: "Return to bench carry-in", casework: "Return to casework tip-up", route: "Return to installation route", banding: "Return to edge banding" }[activeSectionMotion.target]}</button>}
              <button type="button" className="button" onClick={() => {
                quickPlayback.cancel();
                setQuickMotion(undefined);
                setMotionPreview(null);
                setSectionMotionPreview(null);
              }}>Exit preview</button>
            </div>
          )}
          {activeGuidePart && (
            <section className="lid-preview-banner guide-part-view" aria-label="Guide part view">
              <span role="status">{activeGuidePart.row.label} · {activeGuidePart.row.name} · Step {activeGuidePart.row.step.number}</span>
              <div className="guide-part-view-actions">
                <button type="button" className="button" onClick={() => setGuidePartFocus((value) =>
                  value && { ...value, isolated: !value.isolated })}>
                  {activeGuidePart.isolated ? "Show step context" : "Isolate part"}
                </button>
                {focusedGuidePiece && material(focusedGuidePiece.material).cuttable && (
                  <button type="button" className="button" onClick={() => openPartStockPlan(focusedGuidePiece.id)}>
                    View stock cut plan
                  </button>
                )}
                <button type="button" className="button" onClick={exitGuidePartView}>Exit part view</button>
              </div>
            </section>
          )}
          {subfloorBlock && (
            <section className="lid-preview-banner motion-pair-banner" aria-label="Blocking preview">
              <span><strong>{formatPreciseInches(subfloorBlock.cutLength)} fitted block</strong> · {subfloorBlock.source
                ? `${partLabel(project, subfloorBlock.source.id)} from Cut pool${subfloorBlock.sourceOnHand ? " · on hand" : ""}`
                : `${formatStockLength(subfloorBlock.sourceLength)} ${material(subfloorBlock.block.material).name} board`}
                {` · ${subfloorBlock.operations.join(" and ") || "Fits as-is"}`}
                {subfloorBlock.kerfLoss > 0 ? ` · ${formatPreciseInches(subfloorBlock.kerfLoss)} cutting loss` : ""}
                {subfloorBlock.offcuts.length ? ` · Keep ${subfloorBlock.offcuts.map((part) => formatStockLength(orientedStockSize(part)[2])).join(", ")} in Cut pool` : ""}.
                {subfloorBlock.motionConflicts.length > 0 && ` Hits saved movement: ${subfloorBlock.motionConflicts.join(", ")}.`}
              </span>
              <button type="button" className="button primary" disabled={!!subfloorBlock.motionConflicts.length} onClick={() => safe(() => {
                change((live) => {
                  if (subfloorBlockDraft?.project !== live || subfloorBlockDraft.fit !== subfloorBlock)
                    throw Error("The project changed. Preview the blocking again.");
                  const fitted = subfloorBlock.project;
                  return fitted.subfloorChecks?.includes(subfloorBlock.panelId) ? fitted : trackSubfloorPanel(fitted, subfloorBlock.panelId, true);
                });
                showSubfloor(subfloorBlock.panelId);
                notify("Blocking added. Check the joist connections in the build guide.");
              })}>Add fitted blocking</button>
              <button type="button" className="button" onClick={() => {
                setSubfloorBlockDraft(null);
                openSubfloorReview(subfloorBlock.panelId);
              }}>Back to support check</button>
            </section>
          )}
          {shownCheckArea && !subfloorBlock && (
            <div className="lid-preview-banner" role="status">
              <span>{shownCheckArea.label}</span>
              {areaFinding?.area?.kind === "roof-deck-joint" && !!areaFinding.area.lines?.length && (
                <button className="button" onClick={() => {
                  inspectorFocus.expand();
                  requestAnimationFrame(() => document.getElementById("roof-deck-blocking-fit")?.scrollIntoView({ block: "start" }));
                }}>Return to roof blocking</button>
              )}
              {eaveBlock ? <button className="button" onClick={() => {
                inspectorFocus.expand();
                requestAnimationFrame(() => document.querySelector(".eave-fit")?.scrollIntoView({ behavior: "smooth", block: "start" }));
              }}>Return to eave block</button> : (
                <button className="button" onClick={() => {
                  setShelfDividerDraft(null);
                  setSupportBlockDraft(null);
                  setRoofDeckBlockDraft(null);
                  setShownAreaFinding(null);
                  setShownFieldTreatment(null);
                }}>Hide highlighted area</button>
              )}
            </div>
          )}
          {supportTrace && (
            <div className="lid-preview-banner" role="status" aria-label="Wood support paths"
              data-testid="wood-support-trace"
              data-grounded-patches={supportTrace.patches.filter(({ kind }) => kind === "grounded").length}
              data-open-patches={supportTrace.patches.filter(({ kind }) => kind === "open").length}
              data-floor-patches={supportTrace.patches.filter(({ kind }) => kind === "floor").length}>
              <span>Green outlines lead to the floor. Dashed orange outlines mark contacts that stop above it.</span>
              {supportTrace.stops.length > 0 && <span>
                {supportTrace.stops.map(({ label, reason }) => `${reason} ${label}`).join(" · ")}
              </span>}
              <button type="button" className="button" onClick={() => setSupportTraceFocus(null)}>
                Hide support paths
              </button>
            </div>
          )}
        <div className="workspace-toolbar" data-preview={blueprint || workspaceReviewActive || !!activeFastenerLayoutPreview || !!activeConnectorPreview || panel === "fit-stock"}>
          <div className="scene-tools" role="toolbar" aria-label="Model tools">
            {(
              [
                { id: "select", icon: MousePointer2, label: "Select (V)" },
                { id: "move", icon: Move3D, label: "Move (M)" },
                { id: "rotate", icon: RotateCw, label: "Rotate (R)" },
                { id: "screw", icon: Wrench, label: "Connect with screws" },
                { id: "measure", icon: Ruler, label: "Measure (D)" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                aria-label={t.label}
                title={t.label}
                className={mode === t.id ? "active" : ""}
                onClick={() => {
                  setMode(t.id);
                  if (t.id === "measure") {
                    setStage(null);
                    setExplode(false);
                  }
                  if (t.id === "select" || t.id === "screw") {
                    setSelectionScope("part");
                    setSelectedSectionId(null);
                  }
                  if (t.id === "screw")
                    setTimeout(
                      () =>
                        document
                          .querySelector<HTMLDetailsElement>(
                            ".connection-settings",
                          )
                          ?.setAttribute("open", ""),
                      30,
                    );
                  if (t.id === "screw")
                    notify(
                      "Select a first part, then click a touching second part to connect them.",
                    );
                }}
              >
                <t.icon size={18} />
              </button>
            ))}
            <button type="button" aria-label="Show measurements" title="Show overall or selected part measurements"
              aria-pressed={showModelMeasurements} className={showModelMeasurements ? "active" : ""}
              onClick={() => {
                draftTouched.current = true;
                setShowModelMeasurements((value) => !value);
                if (!showModelMeasurements) {
                  if (mode === "measure" || mode === "trace-wall") setMode("select");
                  setStage(null);
                  setExplode(false);
                }
              }}>
              <Ruler size={16} /> <span className="model-measurement-toggle-label">Dimensions</span>
            </button>
            <button
              aria-label="Select whole sections"
              title="Select and transform an entire section"
              className={selectionScope === "section" ? "active" : ""}
              onClick={() => {
                setSelectionScope("section");
                setPanel("sections");
                setSelected(null);
                setMode("select");
              }}
            >
              <Cuboid size={18} />
            </button>
            <button type="button" aria-label="Test movement" title="Test door, lid or drawer movement"
              className={panel === "motion" ? "active" : ""}
              onClick={() => { if (activeRemoval) setMotionPreview(null); setRemovalTarget(null); setPanel("motion"); setStage(null); setExplode(false); }}>
              <DoorOpen size={18} />
            </button>
            <i />
            <button
              aria-label="Undo"
              title="Undo ⌘Z"
              disabled={!undoStack.current.length}
              onClick={undo}
            >
              <Undo2 size={18} />
            </button>
            <button
              aria-label="Redo"
              title="Redo ⇧⌘Z"
              disabled={!redoStack.current.length}
              onClick={redo}
            >
              <Redo2 size={18} />
            </button>
            <i />
            <button
              aria-label="Toggle snapping"
              title="Snap to 1 inch grid and nearby faces"
              className={snap ? "active" : ""}
              onClick={() => setSnap(!snap)}
            >
              <Magnet size={18} />
            </button>
          </div>
          <div className="view-tools" role="group" aria-label="View controls">
            <button type="button" className="design-tests-toggle" title="Test airflow, heat, rain, water, and paint"
              disabled={!!shownProposal} onClick={() => setDesignTestsOpen(true)}>
              <FlaskConical size={15} aria-hidden="true" /> Design Tests
            </button>
            <button type="button" className="blueprint-toggle" aria-pressed={blueprint}
              title="Toggle blueprint view" onClick={() => setBlueprint((enabled) => !enabled)}>
              <DraftingCompass size={16} aria-hidden="true" /> Blueprint
            </button>
            {!blueprint && <>
            {!shownProposal && project.fastenerPlans.length > 0 && panel !== "fasteners" && (
              <select className="fastener-surface-select" aria-label="Fastener display"
                title="Show planned head finishes or drilling marks"
                value={fastenerSurfaceView} onChange={(event) => {
                  if (event.target.value === "edit") openFasteners();
                  else setFastenerSurfaceView(event.target.value as FastenerSurfaceView);
                }}>
                <option value="finished">Screw heads</option>
                <option value="drilling">Drilling marks</option>
                <option value="off">Hide fasteners</option>
                <option value="edit">Edit screw plans</option>
              </select>
            )}
            {!shownProposal && cabinetMotions.length > 0 && <select className="cabinet-motion-select" aria-label="Test a cabinet door or drawer"
              value={cabinetMotions.some(({ id }) => id === quickMotionPlan?.id) ? quickMotionPlan?.id : ""}
              onChange={(event) => {
                const plan = cabinetMotions.find(({ id }) => id === event.target.value);
                setSelectionScope("part");
                setSelectedSectionId(null);
                setSelected(plan?.memberIds[0] ?? null);
                setStage(null);
                setMode("select");
                setExplode(false);
              }}>
              <option value="">Test a door or drawer</option>
              {cabinetMotions.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
            </select>}
            <button type="button" aria-label="Trace a wall" title="Frame a wall along two points"
              className={mode === "trace-wall" && !readingOutline ? "active" : ""}
              aria-pressed={mode === "trace-wall" && !readingOutline}
              onClick={() => mode === "trace-wall" && !readingOutline ? setMode("select") : startWallTrace()}><Ruler size={16} /></button>
            {canFrameOutline && <button type="button" aria-label={`Frame a ${outlineSourceName} outline`} title="Frame a closed room outline"
              className={readingOutline ? "active" : ""} aria-pressed={readingOutline}
              onClick={() => readingOutline ? setMode("select") : startWallTrace("outline")}><Square size={16} /></button>}
            {project.drawingReference && (
              <button type="button" aria-label="Edit drawing reference" title="Scale, move or hide the drawing"
                onClick={() => setModal("drawing")}>Drawing</button>
            )}
            {offcutCount > 0 && <button type="button"
              className={showOffcuts ? "active" : ""} aria-pressed={showOffcuts}
              aria-label={showOffcuts ? "Hide offcut stock" : "Show offcut stock"}
              title="Show virtual offcut stock without changing the build or material list"
              disabled={workspaceReviewActive || ["fit-stock","fasteners","connectors","hinges","attachments","restraints"].includes(panel)}
              onClick={() => setShowOffcuts((shown) => !shown)}><Package size={16} /></button>}
            <button
              className={xray ? "active" : ""}
              onClick={() => setXray(!xray)}
              title="See through the enclosure"
              aria-label="Toggle X-ray"
            >
              <Eye size={16} />
            </button>
            <button
              className={explode ? "active" : ""}
              onClick={() => setExplode(!explode)}
              title="Explode by build step"
              aria-label="Explode assembly"
              disabled={workspaceReviewActive}
            >
              <Layers3 size={16} />
            </button>
            <button
              onClick={() =>
                setView((v) => ({ preset: "iso", nonce: v.nonce + 1 }))
              }
              title="Fit project"
              aria-label="Fit project"
            >
              <Expand size={16} />
            </button>
            </>}
          </div>
        </div>
        <div
          className="canvas-wrap"
          data-blueprint={blueprint || undefined}
          ref={viewport}
        >
          {blueprint && <BlueprintSheet key={project.id} project={shownProposal?.project ?? project}
            selection={selectedForChat} onSelect={selectForChat}
            proposal={!!shownProposal} onChangeDimensions={changeBlueprintDimensions} />}
          <div className="workspace-model" inert={blueprint}>
          {shownProposal ? <SceneBoundary fallback={shownProposal.project.pieces.some(isCabinetElevationPart)
            ? <CabinetElevation pieces={shownProposal.project.pieces} /> : undefined}>
            <Scene project={shownProposal.project} mode="rotate" selected={null}
              modelDimensions={modelDimensions?.dimensions}
              selectedPartIds={new Set(selectedForChat)} selectedSectionId={null}
              onSelect={(id) => id ? selectForChat(id, false) : clearChatSelection()}
              onToggleSelection={(id) => selectForChat(id, true)}
              onMove={() => {}} onSectionMove={() => {}} onCamera={() => {}}
              snap={false} explode={false} xray={xray} stage={null} view={view} fitToView animateView />
            <div className="workshop-proposal-badge" role="status">Proposal preview</div>
          </SceneBoundary> : <SceneBoundary fallback={project.pieces.some(isCabinetElevationPart)
            ? <CabinetElevation pieces={project.pieces} poses={activeMotionPreview?.pieces} /> : undefined}>
            <Scene
              project={project}
              modelDimensions={mode !== "measure" && !explode && stage === null ? modelDimensions?.dimensions : undefined}
              materialDropMarker={materialDropMarker}
              showOffcuts={!shownCheckArea && !pickingSectionParts && showOffcuts}
              readOnly={!!shownCheckArea || !!activeGuidePart || !!activeFastenerLayoutPreview || !!activeConnectorPreview || !!baseRailPreview || !!facePlacementPreview || !!partElevationPreview || !!sectionTranslationPreview || (panel === "fit-stock" && mode !== "fit-face")}
              guidePartFocus={activeGuidePart ? {
                pieceId: activeGuidePart.row.pieceId, label: activeGuidePart.row.label, isolated: activeGuidePart.isolated,
              } : undefined}
              fittedStockPreview={activeFittedPreview}
              fittedStockFaces={activeFittedFaces}
              baseRailPreview={baseRailPreview}
              facePlacementPreview={facePlacementPreview?.part}
              partElevationPreview={partElevationPreview?.part}
              sectionTranslationPreview={sectionTranslationPreview}
              woodSupportTrace={supportTrace}
              onPickFittedFace={(id, point, outward) => safe(() => {
                if (!fittedFacePick || fittedFacePick.project !== project || panel !== "fit-stock") return;
                if (id !== fittedFacePick.pieceId) throw Error(`Click a retained face of ${partLabel(project, fittedFacePick.pieceId)}.`);
                const ref = pickRenderedFittedStockFace(project, id, point, outward);
                setPickedFittedFace({which:fittedFacePick.which,pieceId:id,ref,nonce:++fittedPickNonce.current});
                setFittedFacePick(null); setMode("select");
              })}
              lidPreview={activeLidPreview}
              motionPreview={activeMotionPreview}
              fitToView
              animateView
              shownProfileRun={shownProfileRun}
              shownBandingEdge={shownBandingEdge}
              shownGlueFace={panel === "materials" && glueFaceMark?.project === project ? glueFaceMark.marker : undefined}
              shownSaunaHeater={shownSaunaHeater}
              shownSaunaVentilation={shownSaunaVentilation}
              shownDrawerMountId={panel === "motion" && !activeMotionPreview ? shownDrawerMountId : null}
              shownLatchId={panel === "motion" && !activeMotionPreview ? shownLatchId : null}
              shownRodSupportId={panel === "sections" ? shownRodSupportId : null}
              shownSiteClearanceId={panel === "site-clearances" ? shownSiteClearanceId : null}
              shownFoundation={panel === "site-clearances" ? shownFoundation : undefined}
              shownTrimSeam={panel === "connections" && shownTrimSeam?.project === project &&
                shownTrimSeam.pair === liveConnectionContext?.scope.focusPair?.slice().sort().join("/")
                ? shownTrimSeam.marker : panel === "sections" && shownCountertopSeam?.project === project ? shownCountertopSeam.marker :
                  panel === "checks" && shownPipeSeal?.project === project ? shownPipeSeal.marker : undefined}
              shownSubfloor={shownSubfloor?.view !== "adhesive" && shownSubfloor?.view !== "joists" && shownSubfloor?.view !== "joint" ? visibleSubfloor?.layout : undefined}
              shownSubfloorJoint={visibleSubfloorJoint}
              shownSubfloorAdhesive={visibleAdhesive}
              shownSubfloorFasteners={visibleNails}
              shownSubfloorJoists={visibleJoists}
              shownPlateSeal={visiblePlateSeal?.layout ? {
                drywallFace: visibleDrywallPlate?.face,
                start: visiblePlateSeal.layout.ends[0], outdated: !!visiblePlateSeal.outdated,
                runs: visiblePlateSeal.layout.runs,
              } : undefined}
              shownSillGasket={panel === "sections" && shownSillGasket?.outline
                ? { points: shownSillGasket.outline, needsReview: !!shownSillGasket.issues.length,
                    marks: shownSillGasket.issues.length ? [] : shownSillGasket.marks.map(({ ring }) => ring) }
                : undefined}
              shownRimSeal={visibleRimSeal?.cuts}
              shownRoofValley={panel === "checks" && roofValleyMarker ? [roofValleyMarker.start, roofValleyMarker.end] : undefined}
              floorRegister={modal === "floor-register" ? floorRegisterDraft : panel === "checks" ? floorRegisterMarker : undefined}
              roughIn={panel === "rough-in" && modal === "plumbing-rough-in"
                ? { ...roughIn.scene, records: roughIn.scene.records.filter(({ trade, reference }) => trade !== "plumbing" || reference) }
                : panel === "rough-in" ? roughIn.scene : undefined}
              hvacOverlay={hvacOverlay}
              roundDuct={modal === "round-duct" ? roundDuctDraft : panel === "checks" && !hvacOverlay ? roundDuctMarker : undefined}
              ductElbow={modal === "round-duct-elbow" ? ductElbowDraft : panel === "checks" ? ductElbowMarker : undefined}
              shownRoofVent={panel === "checks" ? roofVentMarker : undefined}
              shownOpeningFlashing={panel === "opening-flashing" && openingFlashingPreview?.project === project
                ? openingFlashingPreview.value : undefined}
              plumbingPaths={shownProposal ? undefined : plumbingPaths}
              shownPlumbingVentLayout={shownVentDatums}
              shownDryerDuctLayout={shownDryerDuct}
              shownCheckArea={shownCheckArea}
              showAttachments={panel === "attachments"}
              showRestraints={panel === "restraints"}
              driverAccessPreview={activeDriverPreview}
              showFasteners={panel === "fasteners" && !explode && stage === null}
              fastenerSurfaceView={!shownProposal && !explode && stage === null && !workspaceReviewActive && !guidePartFocus
                ? fastenerSurfaceView : "off"}
              fastenerLayoutPreview={activeFastenerLayoutPreview}
              focusedFastenerLocationId={focusedFastenerLocation?.projectId === project.id && focusedFastenerLocation.planId === selectedFastenerPlanId ? focusedFastenerLocation.locationId : null}
              selectedFastenerPlanId={project.fastenerPlans.some((plan) => plan.id === selectedFastenerPlanId) ? selectedFastenerPlanId : null}
              showHinges={(panel === "sections" || panel === "hinges") && !activeLidPreview && !pickingSectionParts}
              showConnectors={panel === "connectors" && !explode && stage === null}
              selectedConnectorPlanId={selectedConnectorPlanId}
              connectorPreview={activeConnectorPreview}
              focusedConnectorEntryId={focusedConnectorEntryId}
              onPickFastenerEntrance={(id, point, inward) => safe(() => {
                if (!entrancePick || entrancePick.projectId !== project.id) return;
                if (id !== entrancePick.headPieceId) throw Error("Click the selected member's retained face.");
                const target = project.pieces.find((p) => p.id === id)!;
                const picked = pickFastenerSurface(target, point, inward);
                setPickedEntrance({ ...picked, projectId: project.id, panel:entrancePick.panel, planId: entrancePick.planId, locationId: entrancePick.locationId, nonce: ++entrancePickNonce.current });
                setEntrancePick(null);
                setMode("select");
                notify("Entrance picked. Review the draft location and save the plan.");
              })}
              selectedAttachmentPlanId={selectedAttachmentPlanId}
              onSelectAttachmentPlan={setSelectedAttachmentPlanId}
              onSelectAttachmentPart={(id) => {
                setSelected(id);
                setSelectedSectionId(null);
                setSelectionScope("part");
              }}
              selected={activeGuidePart?.row.pieceId ?? (panel === "rough-in" ? roughIn.scene.partId ?? null : shownCheckArea ? null : selected)}
              selectedSectionId={shownCheckArea ? null : selectedSectionId}
              onSectionMove={(id, origin, delta, previewed) => safe(() => {
                const active = current.current;
                const section = active.sections.find((row) => row.id === id);
                if (!section) return;
                const rotation = delta.every((value) => value === 0) ? section.rotation : composeRotation(delta, section.rotation);
                moveWholeSection(id, snap && !previewed ? snapSectionOrigin(active, id, origin, rotation) : origin, rotation);
              })}
              onSelect={pickingSectionParts ? toggleSectionPart : select}
              selectedPartIds={new Set(selectedForChat)}
              onToggleSelection={!pickingSectionParts && mode === "select" && selectionScope === "part" ? (id) => selectForChat(id, true) : undefined}
              groupPartIds={pickingSectionParts?.ids}
              onMove={(id, position, rotation) => move(id, position, rotation, true)}
              interferenceIds={activeDriverPreview?.blockerIds ?? findings.find((finding)=>finding.id==="collision")?.pieceIds}
              mode={mode}
              wallTrace={mode === "trace-wall" ? {
                a: wallTrace.a?.every(Number.isFinite) ? wallTrace.a : null,
                b: wallTrace.b?.every(Number.isFinite) ? wallTrace.b : null,
                outline: selectedOutline?.points,
                footprints: wallTraceReview.value?.footprints ?? [],
                blocked: !!wallTraceReview.value?.obstructions.length || !!wallTraceReview.value?.hasInternalOverlap || !!wallTraceReview.value?.row?.oversize,
              } : undefined}
              outlineReferenceLines={readingOutline && outlineTrace.source === "pdf" ? pdfPlanLines : undefined}
              onWallTracePoint={pickWallTracePoint}
              measurement={pickingRoughIn ? undefined : mode === "measure"
                ? { ...measurement, label: activeDimension?.name }
                : !workspaceReviewActive && !explode && stage === null && activeDimensionPoints?.a && activeDimensionPoints.b
                  ? { a: activeDimensionPoints.a, b: activeDimensionPoints.b, label: activeDimension?.name }
                  : undefined}
              onMeasurePoint={pickingRoughIn ? (point, anchor) => {
                pickRoughInPoint();
                pickingRoughIn(point, anchor);
              } : pickMeasurementPoint}
              snap={snap}
              explode={explode}
              xray={xray}
              stage={stage}
              view={view}
              onCamera={onCamera}
            />
          </SceneBoundary>}

          {modelDimensions && mode !== "measure" && !explode && stage === null && (
            <aside className="model-measurement-summary" aria-label="Model measurements" data-scope={modelDimensions.scope}>
              <strong>{modelDimensions.title}</strong>
              {modelDimensions.dimensions.length ? <ul>
                {modelDimensions.dimensions.map((dimension) => <li key={dimension.key}>
                  {modelDimensionText(dimension)} {dimension.detail && <small>{dimension.detail}</small>}
                </li>)}
              </ul> : <p>Add a part to see its measurements.</p>}
            </aside>
          )}

          <div className="scene-bottom">
            <div className="view-switch">
              {["iso", "front", "top"].map((v) => (
                <button
                  key={v}
                  className={view.preset === v || ((view.preset === "drawing" || view.preset === "plan") && v === "top") ? "active" : ""}
                  onClick={() =>
                    setView((s) => ({ preset: v === "top" && readingOutline ? outlineTrace.source === "pdf" ? "drawing" : "plan"
                      : v === "top" && project.drawingReference?.calibration.visible ? "drawing"
                        : v === "top" && project.planLines.length ? "plan" : v, nonce: s.nonce + 1 }))
                  }
                >
                  {v === "iso"
                    ? "Perspective"
                    : v === "front"
                      ? "Front"
                      : "Top"}
                </button>
              ))}
            </div>
            <span className="orbit-hint">
              {pickingRoughIn ? "Click a point on the canvas · Right-drag to orbit" : fittedFacePick ? `Click a retained face of ${partLabel(project, fittedFacePick.pieceId)}. Escape cancels.` : workspaceReviewActive || activeFastenerLayoutPreview || activeConnectorPreview || panel === "fit-stock" ? "Drag to orbit · Scroll to zoom" : entrancePick ? `Click a retained face of ${partLabel(project, entrancePick.headPieceId)}. Escape cancels.` : mode === "lift" ? "Drag a part up/down to lift · Alt + ↑/↓ to nudge" : mode === "trace-wall" ? "Right-drag to orbit · Scroll to zoom" : "Drag to move · Right-drag to turn the view"}
            </span>
            {entrancePick && (
              <button className="button secondary" style={{padding:"5px 8px",fontSize:11}} aria-label="Cancel entrance pick" onClick={() => { setEntrancePick(null); setMode("select"); }}>
                Pick {partLabel(project, entrancePick.headPieceId)} · Cancel
              </button>
            )}
            <button
              className="icon-button"
              aria-label="Workspace help"
              onClick={() => setModal("help")}
            >
              <CircleHelp size={17} />
            </button>
          </div>
          {startMeasuredShelf && !shownVentDatums && !shownDryerDuct && mode === "select" && (
            <div className="empty-workspace">
              <button type="button" className="button secondary" data-start-measured-shelf
                onClick={(event) => {
                  event.currentTarget.focus({ preventScroll: true });
                  shelfFormInvoker.current = event.currentTarget;
                  setModal("start-measured-shelf");
                }}><Ruler size={15} /> Start a measured shelf</button>
            </div>
          )}
          {mode === "trace-wall" && (
            <div className="wall-trace-hint">
              <span role="status">{readingOutline ? selectedOutline ? "Outline selected. Review the wall settings or click inside another room."
                : planOutlines.entries.length ? "Click inside a closed outline to select it." : "Review the plan in Wall settings."
                : !wallTrace.a?.every(Number.isFinite)
                ? "Click point A on the floor or drawing."
                : !wallTrace.b?.every(Number.isFinite) ? "Click point B to finish the run."
                  : "Wall run marked. Click again to start a different run."}</span>
              {inspectorFocus.compact && <button type="button" className="text-button" onClick={(event) => inspectorFocus.expand(event.currentTarget)}>Wall settings</button>}
            </div>
          )}
          {!workspaceReviewActive && mode === "measure" && !pickingRoughIn && (
            <div className="measurement-panel" aria-label="Measurement">
              <strong>
                <Ruler size={14} /> Measure distances
              </strong>
              <p>
                {measurement.issues.length ? measurement.issues.join(" ") : !measurement.a
                  ? "Click the first surface or floor point."
                  : !measurement.b
                    ? "Click the second point."
                    : "Click again to start a new measurement."}
              </p>
              {measured && (
                <>
                  <output aria-label="Measured distance">
                    {formatMeasurement(measured.distance)}{" "}
                    <small>({measured.distance.toFixed(3)} in)</small>
                  </output>
                  <p className="measurement-deltas">
                    X {formatMeasurement(measured.delta[0])} · Y{" "}
                    {formatMeasurement(measured.delta[1])} · Z{" "}
                    {formatMeasurement(measured.delta[2])}
                  </p>
                </>
              )}
              {(dimensionDraft.anchors?.a || dimensionDraft.anchors?.b) && <label className="checkbox-field">
                <input type="checkbox" checked={!!dimensionDraft.followParts}
                  onChange={(event) => followMeasurementParts(event.target.checked)} />
                Follow picked wood parts
              </label>}
              {(["a", "b"] as const).map(
                (end) =>
                  measurement[end] && (
                    <details key={end}>
                      <summary>
                        Point {end.toUpperCase()} · exact coordinates
                      </summary>
                      <div className="number-row">
                        {["X", "Y", "Z"].map((axis, i) => (
                          <Num
                            key={axis}
                            label={`Point ${end.toUpperCase()} ${axis}`}
                            value={measurement[end]![i]}
                            disabled={!!(dimensionDraft.followParts && dimensionDraft.anchors?.[end])}
                            onChange={(value) =>
                              setMeasurement((previous) => {
                                const point = [...previous[end]!] as V3;
                                point[i] = value;
                                return { ...previous, [end]: point, anchors: { ...previous.anchors, [end]: undefined } };
                              })
                            }
                          />
                        ))}
                      </div>
                    </details>
                  ),
              )}
              <SavedDimensions key={project.id} project={project}
                active={activeDimension} canSave={!!measured && measured.distance > 1e-6}
                onSave={(name) => safe(() => saveDimension(name))}
                onShow={(mark) => {
                  setActiveDimensionId(mark.id);
                  setMeasurement({ a: mark.a, b: mark.b, anchors: mark.anchors, followParts: !!mark.anchors });
                }}
                onPlanCut={(id) => safe(() => openDimensionStock(id))}
                onRemove={(id) => safe(() => removeDimension(id))} />
              <div className="inline">
                <button
                  className="text-button"
                  onClick={clearMeasurement}
                >
                  Clear measurement
                </button>
                <button
                  className="text-button"
                  onClick={() => setMode("select")}
                >
                  Done measuring
                </button>
              </div>
            </div>
          )}
          {!workspaceReviewActive && mode === "screw" && (
            <div className="mode-banner">
              <Wrench size={15} />
              {selected
                ? "Now choose a touching second part"
                : "Choose the first part to connect"}
            </div>
          )}
          {!workspaceReviewActive && stage !== null && (
            <div className="preview-badge">
              Step {stage + 1} of {project.steps.length}
              <button
                onClick={() => {
                  setStage(null);
                }}
              >
                Show all <X size={12} />
              </button>
            </div>
          )}
          </div>
        </div>
        {showPartQuickTools && piece && (
            <div className="part-quick-tools" role="toolbar" aria-label="Selected part tools">
              <strong>{piece.name}</strong>
              {selectedShelf && shelfDimensionsButton}
              {quickMotionPlan && !activeQuickMotion && <button type="button" onClick={() => playSelectedMotion(true)}><DoorOpen size={16} /><span>Open {movingPart}</span></button>}
              <button type="button" aria-controls="workshop-inspector"
                onClick={(event) => openWorkshopInspector("part", event.currentTarget)}>
                <Settings2 size={15} /> <span>Part details</span>
              </button>
              {(material(piece.material).cuttable || canEditThroughOpenings(piece)) && (
                <button data-cut-part onClick={() => setModal("cut")}>
                  <Scissors size={15} />
                  <span>Cut part</span>
                </button>
              )}
              <button aria-pressed={mode === "move"} onClick={() => setMode("move")}><Move3D size={15} /> <span>Move XYZ</span></button>
              <button aria-pressed={mode==="lift"} onClick={()=>setMode("lift")}><MoveVertical size={15} /> <span>Lift</span></button>
              <button onClick={copySelection}><Copy size={15}/><span>Copy</span></button>
              <button
                title="Turn around Y by 90 degrees"
                onClick={() => rotatePart([0, Math.PI / 2, 0])}
              >
                <RotateCw size={15} />
                <span>Turn 90°</span>
              </button>
              <button
                title="Lay down or tip up around Z"
                onClick={() => rotatePart([0, 0, Math.PI / 2])}
              >
                <RotateCcw size={15} />
                <span>Tip 90°</span>
              </button>
            </div>
          )}
        {workspaceProposal && <section className="workshop-canvas-proposal" aria-label="Current proposal">
          <div role="status"><strong>{workspaceProposal.title}</strong>
            {workspaceProposal.shelfDimensionChanges && <p>{workspaceProposal.shelfDimensionChanges}</p>}
            {workspaceProposal.blocked ? <p>{workspaceProposal.blocked}</p> : <>
              {!workspaceProposal.shelfDimensionChanges && workspaceProposal.plan?.summary && <p>{workspaceProposal.plan.summary}</p>}
              {workspaceProposal.buildReview?.requiresReview && <p>Resolve the review findings before building.</p>}
            </>}
          </div>
          <div className="button-row">
            <button type="button" className="button primary" disabled={!!pendingChat || !!workspaceProposal.blocked}
              onClick={() => applyChatProposal()}>{workspaceProposal.requiresRebuild ? "Apply reviewed changes" : "Apply proposal"}</button>
            <button type="button" className="button secondary" disabled={!!pendingChat} onClick={() => discardChatProposal()}>Discard</button>
          </div>
        </section>}
        <nav className="workshop-bottom-bar" aria-label="Build workflow">
          {!modal && toast?.aboveWorkflow && notification}
          {(!showPartQuickTools || !piece || !selectedShelf) && shelfDimensionsButton}
          {aduReview && !shownProposal && <button type="button" className="button secondary" onClick={openAduWorkflow}>
            <ClipboardList size={15} /> ADU build sequence
          </button>}
          <button type="button" className="button secondary" aria-controls="workshop-inspector"
            onClick={(event) => openWorkshopInspector("checks", event.currentTarget)}><ShieldCheck size={15} /> Fit &amp; assembly</button>
          {!shownProposal && <button type="button" className="button secondary" onClick={() => setModal("shopping-checklist")}>
            <Package size={15} /> Shopping
          </button>}
          <button type="button" className="button secondary" aria-label={guideReady ? undefined : "Open build guide"}
            onClick={(event) => guideReady ? setBookletOpen(shelfCutListStepId ? "cut-list" : true) : openWorkshopInspector("step", event.currentTarget)}>
            <BookOpen size={15} /> {guideReady ? shelfCutListStepId ? "Cuts & booklet" : "Open booklet" : "Guide"}
          </button>
          {guideReady && <button type="button" className="button secondary workshop-timeline-launch" aria-label="Build timeline"
            onClick={() => launchTimeline()}><Play size={15} /><span>Build timeline</span></button>}
          <button type="button" className="icon-button workshop-view-toggle" aria-expanded={bottomOpen && !focusWorkspace}
            aria-controls="workshop-build-panel" aria-label={bottomOpen && !focusWorkspace ? "Collapse build panel" : "Expand build panel"}
            onClick={() => { setBottomOpen(focusWorkspace || !bottomOpen); setFocusWorkspace(false); }}><PanelBottom size={17} /></button>
        </nav>
        <section id="workshop-build-panel" className="build-timeline" data-empty={!hasBuildParts}>
          <div className="timeline-heading">
            <div>
              <h3>Build guide</h3>
              {!guideReady && <p className="muted">
                {project.guideFingerprint
                  ? "The layout changed. Regenerate the guide to include your latest design."
                  : "Add and connect parts to generate a guide."}
              </p>}
            </div>
            <button
              className="button primary small"
              disabled={shownProposal ? !!shownProposal.blocked : !hasBuildParts}
              onClick={shownProposal ? () => applyChatProposal() : generateGuide}
            >
              <Layers3 size={15} />
              {shownProposal ? "Apply and generate guide" : guideReady ? "Regenerate guide" : "Generate build guide"}
            </button>
          </div>
          {guideReady && (
            <>
              <div className="step-track">
                {readingGuide.steps.map((s, i) => (
                  <button
                    key={s.id}
                    className={`step-chip ${s.id === (readingGuide.redirects.get(activeStepId) ?? activeStepId) ? "active" : ""}`}
                    onClick={() => {
                      if (guidePartFocus) exitGuidePartView();
                      setStepId(s.id);
                      setDetailsOpen(true);
                      setPanel("step");
                    }}
                  >
                    <span className="step-number">{i + 1}</span>
                    <div>
                      <strong>{s.title}</strong>
                      <small>
                        {
                          project.pieces.filter(
                            (p) => p.stepId === s.id && !p.offcut,
                          ).length
                        }{" "}
                        parts
                      </small>
                    </div>
                  </button>
                ))}
              </div>
              <div className="timeline-foot">
                <span>{readingGuide.steps.filter(({ complete }) => complete).length} steps reviewed</span>
              </div>
            </>
          )}
        </section>
      </main>
      <aside
        id="workshop-inspector"
        ref={inspectorFocus.inspectorRef}
        className={`inspector${inspectorFocus.focused ? " inspector-focused" : ""}`}
        role={inspectorFocus.focused ? "dialog" : undefined}
        aria-modal={inspectorFocus.focused ? true : undefined}
        aria-label="Inspector"
        tabIndex={-1}
        data-inspector-focused={String(inspectorFocus.focused)}
        data-inspector-returnable={String(inspectorFocus.returnable)}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || event.defaultPrevented || event.nativeEvent.isComposing ||
            inspectorFocus.focused || !window.matchMedia("(max-width: 939px)").matches) return;
          event.preventDefault();
          event.stopPropagation();
          setDetailsOpen(false);
          inspectorLauncher.current?.focus({ preventScroll: true });
        }}
      >
        <div className="inspector-focus-heading">
          <strong>Inspector</strong>
          <button type="button" className="button secondary" data-inspector-close onClick={inspectorFocus.close}><ArrowLeft size={15} />Back to workspace</button>
        </div>
        <div className="inspector-dock-actions">
          <button type="button" className="button secondary" onClick={(event) => inspectorFocus.expand(event.currentTarget)}>
            <Expand size={14} /> Expand inspector
          </button>
        </div>
        <div className="inspector-tabs">
          {(
            [
              { id: "checks", icon: ShieldCheck, label: "Checks" },
              { id: "materials", icon: ClipboardList, label: "List" },
              { id: "step", icon: Layers3, label: "Guide" },
              { id: "tools", icon: Wrench, label: "Tools" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              className={panel === t.id ? "active" : ""}
              aria-pressed={panel === t.id}
              onClick={() => {
                setReturnToConnections(false);
                setReturnToPreparation(false);
                setPanel(t.id);
              }}
            >
              <t.icon size={16} />
              <span>{t.label}</span>
            </button>
          ))}
        </div>
        <div className="inspector-scroll" ref={inspectorFocus.scrollRef}>
          {returnToConnections && liveConnectionContext && !activeRemoval && !["connections","fasteners","attachments","restraints","hinges","connectors","fit-stock","site-clearances"].includes(panel) && (
            <button type="button" className="text-button" onClick={backToConnectionReview}>← Back to connections</button>
          )}
          {panel === "connections" && liveConnectionContext && (
            <>
              <ConnectionReviewPanel project={project} scope={liveConnectionContext.scope} bearingReview={bearingReview} onBack={backFromConnectionReview}
                supportBlock={supportBlockJoints.find(({ block }) => block.id === liveConnectionContext.scope.bearingPartId)}
                onSaveHangers={(id, plan) => safe(() => change((p) => saveFloorHangerPlan(p, id, plan)))}
                onSaveHangerCapacity={(id, pair, detail) => safe(() => {
                  change((p) => saveFloorHangerCapacity(p, id, pair, detail));
                  notify(detail ? "Hanger capacity evidence saved." : "Hanger capacity evidence removed.");
                })}
                onSaveCaseworkRows={(preview) => safe(() => {
                  change((current) => {
                    if (current !== preview.source) throw Error("The project changed. Preview the screw rows again.");
                    return preview.project;
                  });
                  notify("Casework screw rows saved. Review their measurements in the guide.");
                })}
                onSaveBearingDecision={(topId, baseId, note) => safe(() => change((p) => saveBearingDecision(p, topId, baseId, note)))}
                onClearBearingDecision={(topId, baseId) => safe(() => change((p) => clearBearingDecision(p, topId, baseId)))}
                onTestRemoval={openRemovalTest}
                constructionEntryId={liveConnectionContext.constructionEntryId}
                onConstructionEntryChange={(id) => setConnectionContext((value) => value?.projectId === project.id ? {...value,constructionEntryId:id} : value)}
                backLabel={liveConnectionContext.backPanel === "prep" ? "Back to build preparation" : liveConnectionContext.backPanel === "step" ? "Back to guide" : liveConnectionContext.backPanel === "part" ? "Back to part" : liveConnectionContext.backPanel === "sections" ? "Back to sections" : "Back to checks"}
                onInspectPiece={inspectConnectionPiece} onPlanPair={(a,b,compareSides) => safe(() => planConnectionPair(a,b,compareSides))} onPlanConnectorPair={(a,b) => safe(() => planConnectorPair(a,b))} onReviewIntent={reviewConnectionIntent}
                modeledContacts={modeledContacts}
                woodJointDetails={woodJointDetails}
                onSaveWoodJointDetail={(firstId, secondId, method, note) => safe(() =>
                  change((p) => saveWoodJointDecision(p, firstId, secondId, method, note)))}
                onSaveTrimSeam={(firstId, secondId, input) =>
                  change((p) => saveTrimSeam(p, firstId, secondId, input))}
                onShowTrimSeam={(marker) => {
                  const pair = liveConnectionContext.scope.focusPair;
                  if (!marker || !pair) { setShownTrimSeam(null); return; }
                  setStage(null); setExplode(false); setMode("select");
                  setShownTrimSeam({ project, pair: [...pair].sort().join("/"), marker });
                  inspectWorkspace();
                }}
                onClearWoodJointDetail={(firstId, secondId) => safe(() =>
                  change((p) => clearWoodJointDecision(p, firstId, secondId)))}
                onFocusModeledContact={({ title, memberIds }) => openConnectionReview(
                  { title, memberIds, focusPair: memberIds },
                  liveConnectionContext.backPanel,
                )}
                seatSpanActions={new Map(findings.flatMap((finding) => finding.area?.kind === "seat-span" && finding.pieceId
                  ? [[finding.pieceId, () => showFindingArea(finding)] as const] : []))}
                onMeasureFoundation={() => openSiteClearances("connections")}
                baseRailAdjustment={{
                  draft: activeBaseRailDraft,
                  preview: (entryId, sideId) => {
                    const fit = previewGreenhouseRailFit(project, entryId, sideId);
                    setMode("select"); setStage(null); setExplode(false);
                    setSelected(sideId); setSelectedSectionId(null);
                    setBaseRailDraft({ project, entryId, sideId, fit });
                  },
                  cancel: () => setBaseRailDraft(null),
                  apply: () => safe(() => {
                    if (!baseRailPreview || activeBaseRailDraft?.project !== current.current)
                      throw Error("The project changed. Preview the rail adjustment again.");
                    change((p) => ({ ...p, pieces: p.pieces.map((item) =>
                      item.id === baseRailPreview.id ? baseRailPreview : item) }));
                    setBaseRailDraft(null);
                    notify("Rail adjusted. Both corners meet and align.");
                  }),
                }}
                onFitStockBetween={openFittedStock}
                fittedBlock={fittedConnectionEnds?.projectId === project.id ? fittedConnectionEnds : null} />
              {!guideReady && <div className="field-section"><p className="small-note">Keep editing connection details here. Regenerate the build guide when you finish these decisions.</p><button type="button" className="button secondary full" onClick={generateGuide}>Regenerate build guide</button></div>}
            </>
          )}
          {panel === "hinges" && (
            <>
              <button type="button" className="text-button" onClick={returnToConnections && liveConnectionContext ? backToConnectionReview : () => setPanel("sections")}>← {returnToConnections && liveConnectionContext ? "Back to connections" : "Back to sections"}</button>
              {displayedHingeSection && <LidMotionPanel project={project} section={displayedHingeSection} onPreview={showLidMotion} onChange={(next) => safe(() => change(next))} previewActive={activeLidPreview?.sectionId === displayedHingeSection.id} />}
              <LidHingesPanel project={project} sectionId={null} initialPlanId={hingeRequest?.planId} onSelectPlan={setDisplayedHingePlanId}
                onChange={(next) => safe(() => change(next))} onPreview={(value) => setLidMotionPreview(value ? {project,value} : null)} />
            </>
          )}
          {panel === "fasteners" && (
            <FastenersPanel
              project={project}
              selectedPieceId={piece?.id ?? null}
              selectedPlanId={selectedFastenerPlanId}
              onSelectPlan={setSelectedFastenerPlanId}
              focusedLocationId={focusedFastenerLocation?.projectId === project.id && focusedFastenerLocation.planId === selectedFastenerPlanId ? focusedFastenerLocation.locationId : null}
              onFocusLocation={onFocusFastenerLocation}
              onLayoutPreview={onFastenerLayoutPreview}
              onDriverPreview={(value) => {
                setDriverPreview(value ? { project, planId: selectedFastenerPlanId, value } : null);
                if (value) {
                  setFastenerLayoutPreview(null);
                  setStage(null);
                  setExplode(false);
                  setMode("select");
                  inspectWorkspace();
                }
              }}
              onInspectLayout={() => {
                if (window.matchMedia("(max-width: 939px)").matches) setFocusWorkspace(true);
                inspectWorkspace();
              }}
              initialPair={initialFastenerPair?.projectId === project.id ? initialFastenerPair : undefined}
              backLabel={returnToConnections && liveConnectionContext ? "Back to connections" : returnToPreparation ? "Back to build preparation" : "Back to part"}
              onBack={returnToConnections && liveConnectionContext ? backToConnectionReview : () => {
                setPanel(returnToPreparation ? "prep" : "part");
                setReturnToPreparation(false);
              }}
              onOpenTools={() => setPanel("tools")}
              onChange={(next) => safe(() => change(next))}
              pickingLocationId={entrancePick?.locationId ?? null}
              pickedEntrance={pickedEntrance?.projectId === project.id && pickedEntrance.panel === "fasteners" ? pickedEntrance : null}
              onRequestEntrancePick={(request) => {
                setDriverPreview(null);
                setPickedEntrance(null);
                setEntrancePick({...request, projectId: project.id, panel:"fasteners"});
                setMode("fastener");
                setStage(null);
                setExplode(false);
                inspectWorkspace();
              }}
              onCancelEntrancePick={() => { setEntrancePick(null); setPickedEntrance(null); setMode("select"); }}
            />
          )}
          {panel === "connectors" && <ConnectorsPanel
            project={project} selectedPieceId={piece?.id ?? null} selectedPlanId={selectedConnectorPlanId} onSelectPlan={setSelectedConnectorPlanId}
            initialPair={initialConnectorPair?.projectId === project.id ? initialConnectorPair : undefined}
            onPreview={onConnectorPreview}
            onFocusEntry={setFocusedConnectorEntryId}
            onDirtyChange={onConnectorDirtyChange}
            onChange={(next) => safe(() => change(next))}
            backLabel={returnToConnections && liveConnectionContext ? "Back to connections" : "Back to part"}
            onBack={returnToConnections && liveConnectionContext ? backToConnectionReview : () => setPanel("part")}
            onInspectPiece={(id) => { setEntrancePick(null); setPickedEntrance(null); inspectConnectionPiece(id); }}
            onOpenSupplies={() => setPanel("materials")} onOpenTools={() => setPanel("tools")}
            pickingEntryId={entrancePick?.panel === "connectors" ? entrancePick.locationId : null}
            pickedEntrance={pickedEntrance?.projectId === project.id && pickedEntrance.panel === "connectors" ? {
              planId:pickedEntrance.planId,entryId:pickedEntrance.locationId,entranceLocal:pickedEntrance.entranceLocal,driveLocal:pickedEntrance.driveLocal,nonce:pickedEntrance.nonce,
            } : null}
            onRequestEntrancePick={(request) => {
              setPickedEntrance(null); setEntrancePick({projectId:project.id,panel:"connectors",planId:request.planId,locationId:request.entryId,headPieceId:request.memberId});
              setMode("fastener"); setStage(null); setExplode(false); inspectWorkspace();
            }}
            onCancelEntrancePick={() => { setEntrancePick(null); setPickedEntrance(null); setMode("select"); }}
          />}
          {panel === "fit-stock" && <FittedStockPanel
            project={project}
            initialPair={initialFittedPair?.projectId === project.id ? initialFittedPair : undefined}
            onBack={liveConnectionContext ? backToConnectionReview : () => setPanel("part")}
            onPreview={onFittedPreview} onFacesChange={onFittedFacesChange} onDirtyChange={onFittedDirtyChange}
            pickingFace={fittedFacePick?.which ?? null} pickedFace={pickedFittedFace}
            onCancelPick={cancelFittedPick}
            onInspectPreview={inspectWorkspace}
            onRequestFacePick={({which,pieceId}) => {
              setPickedFittedFace(null); setFittedFacePick({project,which,pieceId});
              setMode("fit-face"); setStage(null); setExplode(false);
              inspectWorkspace();
            }}
            onApply={(preview) => {
              const next = commitFittedStock(project, preview.spec, preview);
              onFittedDirtyChange(false); cancelFittedPick(); setFittedPreview(null); setFittedFaces(null);
              change(next); setSelected(preview.blockId); setSelectedSectionId(null); setSelectionScope("part");
              setFittedConnectionEnds({projectId:next.id,blockId:preview.blockId,endpoints:[preview.spec.first.pieceId,preview.spec.second.pieceId]});
              setConnectionContext({projectId:next.id,scope:{title:`Connect ${partLabel(next, preview.blockId)}`,memberIds:[preview.spec.first.pieceId,preview.blockId,preview.spec.second.pieceId]},backPanel:"part"});
              setReturnToConnections(true); setPanel("connections"); setMode("select");
              notify(`${partLabel(next, preview.blockId)} added with its stock cut. Plan the connections at both ends.`);
            }}
          />}
          {panel === "restraints" && (
            <RestraintsPanel
              project={project}
              onChange={(next) => safe(() => change(next))}
              onBack={returnToConnections && liveConnectionContext ? backToConnectionReview : () => setPanel("sections")}
              backLabel={returnToConnections && liveConnectionContext ? "Back to connections" : "Back to sections"}
              initialPlanId={reviewedRestraintPlanId}
            />
          )}
          {panel === "attachments" && (
            <>
              <button
                className="text-button"
                onClick={returnToConnections && liveConnectionContext ? backToConnectionReview : () => setPanel("sections")}
              >
                ← {returnToConnections && liveConnectionContext ? "Back to connections" : "Back to sections"}
              </button>
              <AttachmentsPanel
                project={project}
                selectedPlanId={selectedAttachmentPlanId}
                onSelectPlan={setSelectedAttachmentPlanId}
                onChange={(next) => safe(() => change(next))}
                onSelectPart={(id) => {
                  setSelected(id);
                  setSelectedSectionId(null);
                  setSelectionScope("part");
                  setStage(null);
                }}
                onOpenTools={() => setPanel("tools")}
              />
            </>
          )}
          {panel === "tools" && (
            <ToolsPanel
              project={shownProposal?.project ?? project}
              onChange={shownProposal ? undefined : (next) => safe(() => change(next))}
              owned={ownedTools}
              onSetOperationOwned={(capability, have) => updateOwnedTools((inventory) => ({ ...inventory,
                operations: [...inventory.operations.filter((id) => id !== capability), ...(have ? [capability] : [])],
              }))}
              onOpenOwnedTools={() => setModal("owned-tools")}
            />
          )}
          {panel === "tools" && <details className="workshop-advanced">
            <summary>Workspace tools</summary>
            <button type="button" className="button secondary full" onClick={() => setPanel("sections")}>Manage assemblies</button>
            <p className="small-note">Move, rotate or revise a group of parts together.</p>
            {!shownProposal && <button type="button" className="button secondary full" onClick={() => setModal("trim-kits")}>Trim kits</button>}
          </details>}
          {activeRemoval && (
            <RemovalMotionPanel key={`${activeRemoval.topId}/${activeRemoval.baseId}`} project={project}
              contact={activeRemovalContact}
              preview={activeMotionPreview}
              onPreview={(value) => {
                setMotionPreview(value ? { project, value } : null);
                if (value && !activeMotionPreview) inspectWorkspace();
              }}
              onBack={backToConnectionReview}
              onSavePath={(legs) => change((p) => saveBearingRemovalPath(p, activeRemoval.topId, activeRemoval.baseId, legs))}
              onClearPath={() => change((p) => clearBearingRemovalPath(p, activeRemoval.topId, activeRemoval.baseId))}
            />
          )}
          {panel === "motion" && !activeRemoval && (
            <>
              {returnToPreparation && (
                <button type="button" className="text-button" onClick={() => {
                  setReturnToPreparation(false);
                  setPanel("prep");
                }}>← Back to build preparation</button>
              )}
              <button type="button" className="text-button" onClick={() => openSiteClearances("motion")}>Measured site clearances</button>
              {(drawerBalanceCabinets(project).length > 0 || !!project.drawerBalancePlans?.length) &&
                <button type="button" className="button secondary full" onClick={() => openDrawerBalance(selectedSectionId ?? undefined)}>
                  Compare drawer balance
                </button>}
              <MotionPanel key={project.id} project={project}
              drawerRequest={drawerBoxRequest?.projectId === project.id ? drawerBoxRequest : undefined}
              onDrawerRequestHandled={() => setDrawerBoxRequest(null)}
              seatLidRequest={seatLidTestRequest?.projectId === project.id ? seatLidTestRequest : undefined}
              onSeatLidRequestHandled={() => setSeatLidTestRequest(null)}
              onEditDoorway={(id) => { setSelectedSectionId(id); setModal("doorway"); }}
              initialTest={motionTestSelection?.project === project ? motionTestSelection : undefined}
              ventBacking={ventBacking}
              shownDrawerMountId={shownDrawerMountId}
              onShowDrawerMount={(id) => {
                setShownDrawerMountId(id);
                if (id) {
                  setStage(null);
                  setExplode(false);
                  inspectWorkspace();
                }
              }}
              shownLatchId={shownLatchId}
              onShowLatch={(id) => {
                setShownLatchId(id);
                if (id) {
                  setStage(null);
                  setExplode(false);
                  inspectWorkspace();
                }
              }}
              onShowSashGaps={(entryId) => {
                const row = findings.find(({ id }) => id === `sunlite-vent-backing-${entryId}`);
                if (row) showFindingArea(row);
              }}
              selectedIds={selectedSectionId ? project.sections.find((row) => row.id === selectedSectionId)?.pieceIds ?? [] : selected ? [selected] : []}
              preview={activeMotionPreview}
              onPreview={(value, source = project) => {
                if (value) { setShownLatchId(null); setShownDrawerMountId(null); }
                setMotionPreview(value ? { project: source, value } : null);
                if (value && (!activeMotionPreview || value.focusPair)) inspectWorkspace();
              }}
              onChange={change}
              />
            </>
          )}
          {panel === "lid-travel" && (
            <>
              <button type="button" className="text-button" onClick={() => {
                setReturnToPreparation(false);
                setPanel(returnToPreparation ? "prep" : "sections");
              }}>← {returnToPreparation ? "Back to build preparation" : "Back to sections"}</button>
              {inspectedLidSection ? (
                <>
                  <h2>{inspectedLidSection.name}</h2>
                  <LidMotionPanel project={project} section={inspectedLidSection}
                    initialInspection={lidTravelInspection?.project === project ? lidTravelInspection : undefined}
                    onPreview={showLidMotion}
                    onChange={change}
                    previewActive={activeLidPreview?.sectionId === inspectedLidSection.id} />
                </>
              ) : <p className="small-note">This lid’s section has been removed.</p>}
            </>
          )}
          {panel === "site-clearances" && (
            <>
              <button type="button" className="text-button" onClick={() => setPanel(siteReturnPanel)}>
                ← {siteReturnPanel === "motion" ? "Back to movement" : siteReturnPanel === "sections" ? "Back to sections" : siteReturnPanel === "connections" ? "Back to connections" : "Back to checks"}
              </button>
              <GreenhouseFoundationsPanel key={`foundation-${project.id}`} project={project} onChange={change}
                shownId={shownFoundationId}
                onShow={(id) => {
                  setShownFoundationId(id);
                  if (id) { setShownSiteClearanceId(null); inspectWorkspace(); }
                }}
              />
              <SiteClearancesPanel key={project.id} project={project} onChange={change}
                shownId={shownSiteClearanceId}
                onShow={(id) => { setShownSiteClearanceId(id); if (id) { setShownFoundationId(null); inspectWorkspace(); } }}
              />
            </>
          )}
          {panel === "opening-flashing" && (
            <>
              <button type="button" className="text-button" onClick={() => setPanel("sections")}>← Back to sections</button>
              <OpeningFlashingPanel key={JSON.stringify([project.id, openingFlashingTarget])}
                project={project} review={openingFlashingReview} onChange={change}
                initialSillId={openingFlashingTarget?.projectId === project.id ? openingFlashingTarget.sillId : undefined}
                onShow={(value) => {
                  setOpeningFlashingPreview(value ? { project, value } : null);
                  if (value) {
                    setStage(null);
                    setExplode(false);
                    setMode("select");
                    inspectWorkspace();
                  }
                }} />
            </>
          )}
          {pickingSectionParts && (
            <SectionPartPicker
              project={project}
              parts={looseParts}
              selectedIds={pickingSectionParts.ids}
              onToggle={toggleSectionPart}
              onCreate={createPickedSection}
              onCancel={() => setSectionPartPick(null)}
              onPickInWorkspace={inspectorFocus.focused ? inspectWorkspace : undefined}
            />
          )}
          {panel === "sections" && !pickingSectionParts && (
            <>
              {looseParts.length >= 2 && (
                <button type="button" className="button secondary full attachment-entry" onClick={startSectionPartPick}>
                  <Layers3 size={15} /> Pick parts to group
                </button>
              )}
              {mode === "trace-wall" ? (
                <WallTracePanel trace={wallTrace} onChange={setWallTrace} review={wallTraceReview.value} error={wallTraceReview.error}
                  onAdd={addTracedWall} onClose={() => setMode("select")} onPick={inspectWorkspace}
                  outline={outlineTrace ? { ...planOutlines, index: outlineIndex, face: outlineTrace.face,
                    source: outlineTrace.source, hasDxfLines, hasPdfLines,
                    onSource: (source) => {
                      setOutlineTrace({ ...outlineTrace, source, index: -1 });
                      setView(({ nonce }) => ({ preset: source === "pdf" ? "drawing" : "plan", nonce: nonce + 1 }));
                    },
                    onSelect: (index) => setOutlineTrace({ ...outlineTrace, index }),
                    onFace: (face) => setOutlineTrace({ ...outlineTrace, face }),
                    onManual: () => startWallTrace(),
                  } : undefined} />
              ) : <>
                <button className="button secondary full attachment-entry" onClick={() => startWallTrace()}>Trace an interior wall</button>
                {canFrameOutline && <button className="button secondary full attachment-entry" onClick={() => startWallTrace("outline")}>Frame a room from {outlineSourceName === "plan" ? "a plan" : outlineSourceName}</button>}
              </>}
              <button className="button secondary full attachment-entry" onClick={() => setPanel("motion")}>Test door or drawer movement</button>
              <button className="button secondary full attachment-entry" onClick={() => {
                setSuggestedCabinetDoors(undefined);
                setCabinetPullEdit(undefined);
                setModal("cabinet-doors");
              }}>Fit cabinet doors</button>
              {backingWalls.length > 0 && <button className="button secondary full attachment-entry" onClick={() => {
                setBackingHeight(undefined);
                setBackingFocus(undefined);
                setModal("cabinet-backing");
              }}>Plan wall cabinet backing</button>}
              {bracePosts.length >= 2 && <button className="button secondary full attachment-entry" onClick={() => {
                setBraceStart({ sectionId: selectedSectionId ?? undefined });
                setModal("furniture-brace");
              }}>Plan furniture diagonal brace</button>}
              {scribePanels.length > 0 && <button className="button secondary full attachment-entry" onClick={() => {
                setInitialScribePanel(scribePanels.find(({ id }) => id === selected)?.id ??
                  scribePanels.find(({ id }) => project.sections.some((section) => section.id === selectedSectionId && section.pieceIds.includes(id)))?.id ?? null);
                setModal("scribe-filler");
              }}>Fit cabinet scribe filler</button>}
              <button className="button secondary full attachment-entry" onClick={() => openConnectors()}>Plan A21Z connector</button>
              <button className="button secondary full attachment-entry" onClick={() => openFasteners()}>
                Plan wood-fastener locations
              </button>
              <button
                className="button secondary full attachment-entry"
                onClick={() => openAttachments()}
              >
                Plan shelf supports
              </button>
              <button className="text-button" onClick={openRestraints}>
                Plan furniture anti-tip restraints
              </button>
              <AppliedDesignsPanel
                project={project}
                onRevise={(bindingId, entryIds) =>
                  reviseInChat({ bindingId, entryIds })
                }
                onDetach={(bindingId) =>
                  safe(() => {
                    change(detachIdeaBinding(project, bindingId));
                    notify(
                      "Saved design controls removed. Its parts, cuts and connections are retained; Undo is available.",
                    );
                  })
                }
                onAdopt={(sectionId) =>
                  safe(() => {
                    change(adoptLegacyRecipe(project, sectionId));
                    notify(
                      "This furniture section now supports saved design revisions.",
                    );
                  })
                }
              />
              <button type="button" className="button secondary full" onClick={() => openSiteClearances("sections")}>Measured site clearances</button>
              <button type="button" className="button secondary full" onClick={() => setModal("doorway")}>Plan an interior doorway</button>
              {project.sections.some(({ generator }) => generator?.doorUnit) &&
                <button type="button" className="button secondary full" onClick={() => setModal("door-casing")}>Plan door casing</button>}
              {project.sections.some(({ generator }) => generator?.doorUnit) &&
                <button type="button" className="button secondary full" onClick={() => setModal("door-hardware")}>Check door hardware</button>}
              {project.sections.some(({ generator }) => generator?.doorUnit) &&
                <button type="button" className="button secondary full" onClick={() => setModal("floor-door-stop")}>Plan a floor door stop</button>}
              {project.sections.some(({ doorCasing }) => doorCasing) &&
                <button type="button" className="button secondary full" onClick={() => setModal("casing-seal")}>Seal fitted casing</button>}
              {project.sections.some(({ generator }) => generator?.type === "wall") &&
                <button type="button" className="button secondary full" onClick={() => setModal("wall-drywall")}>Plan wall drywall</button>}
              {project.sections.some(({ generator }) => generator?.type === "wall") &&
                <button type="button" className="button secondary full" onClick={() => setModal("wall-siding")}>Plan wall siding</button>}
              <button type="button" className="button secondary full" onClick={() => { setWaterRunTarget(undefined); setModal("wall-water"); }}>Plan a wall water line</button>
              {((project.waterRuns?.length ?? 0) >= 2 || !!project.waterFittings?.length) &&
                <button type="button" className="button secondary full" onClick={() => { setWaterFittingTarget(undefined); setWaterFittingTee(false); setModal("water-fitting"); }}>Connect PEX runs</button>}
              {!!(project.waterRuns?.some(({ materialId }) => materialId === waterStop.pipe) || project.waterStops?.length) &&
                <button type="button" className="button secondary full" onClick={() => { setWaterStopTarget(undefined); setModal("water-stop"); }}>Fit a fixture shutoff</button>}
              <button type="button" className="button secondary full" onClick={() => { setSinkDrainTarget(undefined); setModal("sink-drain"); }}>Fit a sink drain</button>
              {!shownProposal && <button type="button" className="button secondary full" onClick={openPlumbingRoughIn}>Fixture rough-in</button>}
              {!!(project.waterRuns?.length || project.waterPressureTests?.length) &&
                <button type="button" className="button secondary full" onClick={() => { setWaterPressureTarget(undefined); setModal("water-pressure"); }}>Water pressure test</button>}
              {!!project.waterRuns?.length &&
                <button type="button" className="button secondary full" onClick={() => setModal("water-support")}>Review PEX support spacing</button>}
              <button type="button" className="button secondary full" onClick={() => configureWindowWall()}>Plan a window wall</button>
              <button type="button" className="button secondary full" onClick={() => openOpeningFlashing()}>Plan opening flashing</button>
              <button type="button" className="button secondary full" onClick={() => {
                setBottomPlateTarget(shownPlateSeal?.projectId === project.id && !shownPlateSeal.drywallFace ? shownPlateSeal.id : undefined);
                setModal("bottom-plate-seal");
              }}>Seal a bottom plate</button>
              {(["top", "bottom"] as const).map((face) =>
                (project[drywallPlateDetails[face].key]?.length || project.pieces.some((part) => !part.offcut && isDrywall(part.material))) ?
                  <button key={face} type="button" className="button secondary full" onClick={() => {
                    setTopPlateTarget(shownPlateSeal?.projectId === project.id && shownPlateSeal.drywallFace === face ? shownPlateSeal.id : undefined);
                    setModal(face === "top" ? "top-plate-seal" : "drywall-bottom-plate-seal");
                  }}>Seal a {face} plate to drywall</button> : null)}
              {(project.sections.some(({ generator }) => generator?.type === "foundation") || !!project.rimAirSeals?.length) &&
                <button type="button" className="button secondary full" onClick={() => {
                  setRimSealTarget(undefined);
                  setModal("rim-air-seal");
                }}>Plan rim air sealing</button>}
              {visibleRimSeal && <button type="button" className="text-button" onClick={() => setShownRimSeal(undefined)}>Hide rim foam cuts</button>}
              <button type="button" className="button secondary full" onClick={() => {
                openSubfloorReview(shownSubfloor?.projectId === project.id ? shownSubfloor.panelId : selected ?? undefined);
              }}>Check subfloor support</button>
              {visibleSubfloorJoint && <button type="button" className="button secondary full" onClick={() => {
                openBuildPreparationItem({ kind: "part", id: visibleSubfloorJoint.panelId }, false);
                inspectorFocus.expand();
              }}>Edit this sheet</button>}
              {visibleSubfloor && <button type="button" className="text-button" onClick={() => setShownSubfloor(null)}>{visibleAdhesive ? "Hide adhesive routes" : visibleNails ? "Hide nail marks" : visibleJoists ? "Hide joist bearing" : visibleSubfloorJoint ? "Hide panel joint" : "Hide subfloor support"}</button>}
              {visibleBottomPlate && <button type="button" className="text-button" onClick={() => setShownPlateSeal(null)}>Hide bottom plate seam</button>}
              {visibleDrywallPlate && <button type="button" className="text-button" onClick={() => setShownPlateSeal(null)}>Hide {visibleDrywallPlate.face} plate seam</button>}
              <SillGasketPanel key={`sill-gaskets-${project.id}-${sillGasketFocus?.nonce ?? 0}`} project={project} review={sillGasketReview}
                initiallyOpen={sillGasketFocus?.projectId === project.id}
                initialPartId={sillGasketFocus?.projectId === project.id ? sillGasketFocus.partId : undefined}
                shownId={shownSillGasketId} onChange={change} onShow={(id) => {
                  setShownSillGasketId(id);
                  if (id) {
                    if (guidePartFocus) exitGuidePartView();
                    setStage(null);
                    setExplode(false);
                    setMotionPreview(null);
                    setLidMotionPreview(null);
                    setSectionMotionPreview(null);
                    inspectWorkspace();
                  }
                }} />
              <CaseworkTipUpPanel key={`casework-tip-up-${project.id}`} project={project}
                onChange={change} previewActive={activeSectionMotion?.target === "casework"}
                onStartPreview={startSectionMotionPreview}
                onPreview={(value) => setSectionMotionPreview((current) => value
                  ? { project, value, target: "casework" }
                  : current?.target === "casework" ? null : current)}
              />
              <InstallationRoutePanel key={`installation-route-${project.id}-${installationRouteFocus?.nonce ?? 0}`} project={project}
                initiallyOpen={installationRouteFocus?.projectId === project.id}
                initialRouteId={installationRouteFocus?.projectId === project.id ? installationRouteFocus.routeId : undefined}
                onChange={change} previewActive={activeSectionMotion?.target === "route"}
                onStartPreview={startSectionMotionPreview}
                onPreview={(value) => setSectionMotionPreview((current) => value
                  ? { project, value, target: "route" }
                  : current?.target === "route" ? null : current)}
              />
              <CountertopSealPanel key={`countertop-seals-${project.id}-${countertopSealFocus?.nonce ?? 0}`} project={project}
                initiallyOpen={countertopSealFocus?.projectId === project.id}
                initialPlanId={countertopSealFocus?.projectId === project.id ? countertopSealFocus.planId : undefined}
                initialTopId={countertopSealFocus?.projectId === project.id ? countertopSealFocus.topId : selected ?? undefined}
                onChange={change} onApply={(candidate, source) => {
                  if (current.current !== source) throw Error("The project changed. Check the countertop runs again.");
                  change(candidate);
                  notify("Countertop seal saved in the build guide.");
                }}
                onShow={(marker) => {
                  setShownCountertopSeam(marker ? { project, marker } : null);
                  if (marker) {
                    setStage(null);
                    setExplode(false);
                    setSectionMotionPreview(null);
                    inspectWorkspace();
                  }
                }}
              />
              <SaunaBenchTravelPanel key={`bench-carry-${project.id}`} project={project}
                onChange={change} previewActive={activeSectionMotion?.target === "bench"}
                onStartPreview={startSectionMotionPreview}
                onPreview={(value) => setSectionMotionPreview((current) => value
                  ? { project, value, target: "bench" }
                  : current?.target === "bench" ? null : current)}
              />
              <SaunaHeaterPanel key={`sauna-heater-${project.id}`} project={project} onChange={change} shownId={shownSaunaHeaterId}
                onShow={(id) => {
                  setShownSaunaHeaterId(id);
                  if (id) setShownSaunaVentilationId(null);
                  if (id) { setStage(null); setExplode(false); inspectWorkspace(); }
                }}
              />
              <SaunaVentilationPanel key={`sauna-vents-${project.id}`} project={project} onChange={change} shownId={shownSaunaVentilationId}
                onShow={(id) => {
                  setShownSaunaVentilationId(id);
                  if (id) {
                    setShownSaunaHeaterId(null);
                    setStage(null);
                    setExplode(false);
                    inspectWorkspace();
                  }
                }}
              />
              <RodFitsPanel key={`rod-fits-${project.id}`} project={project} onChange={change} shownId={shownRodSupportId}
                onShow={(id) => {
                  setShownRodSupportId(id);
                  if (id) { setStage(null); setExplode(false); inspectWorkspace(); }
                }}
              />
              {selectedSectionId && movementTools}
              <SectionsPanel
                project={project}
                selectedId={selectedSectionId}
                onSelect={selectSection}
                onChange={(next) => safe(() => {
                  const edited=next.sections.find((row)=>!project.sections.some((old)=>old.id===row.id))??next.sections.find((row)=>row.id===selectedSectionId);
                  if(!edited){change(next);return;}
                  const moving = movingSectionIds(next, edited);
                  const clear=separateWood(next,next.pieces.filter((part)=>moving.has(part.id)));
                  if(clear.blocked)throw Error("This section would overlap existing wood.");
                  change(clear.adjusted?transformSection(next,edited.id,edited.origin.map((n,i)=>n+clear.offset[i]) as V3,edited.rotation):next);
                })}
                onLidPreview={showLidMotion}
                onEditCabinetPulls={(section) => {
                  setCabinetPullEdit({ sectionId: section.id });
                  setModal("cabinet-doors");
                }}
                lidPreviewSectionId={activeLidPreview?.sectionId ?? null}
                onGenerate={reviseSection}
                onReviewWindowOpening={(section) => {
                  const members = generatedWindowMembers(project, section);
                  if (!members) { notify("Restore the modeled sill, two jack studs and flat head before planning flashing.", true); return; }
                  openOpeningFlashing(members.sill);
                }}
                onReviewFloorBase={(section) => openConnectionReview({
                  title: `${section.name} connections`, ownerId: section.id, memberIds: section.pieceIds,
                })}
                onMoveTool={() => setMode("move")}
                translationPreview={sectionTranslationPreview}
                onTranslationPreview={(preview) => {
                  if (preview) {
                    setMode("select");
                    setStage(null);
                    setExplode(false);
                    setLidMotionPreview(null);
                    setSectionMotionPreview(null);
                  }
                  setSectionTranslation(preview);
                }}
                onApplyTranslation={(preview) => safe(() => {
                  if (preview.source !== current.current || preview !== sectionTranslationPreview)
                    throw Error("The project changed. Preview the section move again.");
                  change(preview.project);
                  setSectionTranslation(null);
                })}
                onUngroup={(id) => safe(() => {
                  const section = current.current.sections.find((row) => row.id === id);
                  if (!section) return;
                  change(ungroupSection(current.current, id));
                  setSelectedSectionId(null);
                  setSelectionScope("part");
                  setMode("select");
                  notify(`${section.name} ungrouped. Its parts are ready to move individually.`);
                })}
                onPartTool={() => {
                  setSelectionScope("part");
                  setSelectedSectionId(null);
                  setMode("select");
                  setPanel("part");
                }}
              />
            </>
          )}
          {panel === "adu" && project.aduWorkflow && aduReview && !shownProposal && <AduWorkflowPanel key={project.id}
            workflow={project.aduWorkflow} review={aduReview} onChecks={() => setPanel("checks")} onCode={openProjectCodeReferences}
            view={aduView} onView={setAduView} utilityPanel={<AduUtilitiesPanel utilities={project.aduWorkflow.utilities} review={aduReview.utilities}
              onSave={(utilities) => safe(() => {
                change((live) => saveAduUtilities(live, utilities));
                notify("Utility connections saved.");
              })}
              onShow={(id) => openRoughIn(undefined, { routeKeys: [roughInKey({ trade: aduUtilityTrade(id), id: aduUtilityRecordId(id) })] })} />}
            onRoughIn={() => openRoughIn()}
            onRevision={(value) => safe(() => {
              change((live) => saveAduDrawingRevision(live, value));
              notify("Drawing revision saved.");
            })}
            onRecord={(id, reference, basis) => safe(() => change((live) => saveAduEvidence(live, id, reference, basis)))}
            onReopen={(id) => safe(() => change((live) => reopenAduEvidence(live, id)))}
            onSaveGap={(id, progress) => safe(() => {
              change((live) => saveAduGap(live, id, progress));
              notify("Tracking item saved.");
            })}
            onAddGap={(title) => safe(() => {
              change((live) => addAduGap(live, title));
              notify("Tracking item added.");
            })} />}
          {panel === "rough-in" && shownProposal && <section className="workshop-overview" aria-label="Rough-in">
            <h2>Rough-in</h2>
            <p>Apply or discard the Workshop proposal before editing rough-in.</p>
            <button type="button" className="text-button" onClick={() => setPanel("checks")}>Back to Checks</button>
          </section>}
          {panel === "rough-in" && !shownProposal && <RoughInPanel records={roughIn.records} findings={roughIn.findings}
            visible={roughIn.visible} focus={roughIn.focus} onFocus={showRoughInFocus}
            onVisibility={roughIn.setVisibility}
            onBack={() => setPanel("checks")}>
            {aduReview && <button type="button" className="button secondary full" onClick={openAduWorkflow}>Return to ADU sequence</button>}
            {aduReview && <button type="button" className="button secondary full" onClick={() => showAduWorkflow("utilities")}>Edit ADU utility connections</button>}
            <button type="button" className="button secondary full" onClick={openPlumbingRoughIn}>Fixture rough-in</button>
            <ElectricalRoughInEditor key={`${project.id}:${roughIn.entry.nonce}`}
              project={project} entry={roughIn.entry} preview={roughIn.preview}
              picking={!!pickingRoughIn} onPick={pickRoughInPoint} onPreview={roughIn.setPreview}
              onFocus={(id) => showRoughInFocus({ routeKeys: [roughInKey({ trade: "electrical", id })] })}
              onApply={(preview) => {
                if (preview.source !== current.current || preview !== roughIn.preview)
                  throw Error("The project changed. Preview the electrical layout again.");
                change({ ...preview.source, electricalRoughIn: preview.layout });
                roughIn.setPreview(undefined);
                notify("Electrical rough-in saved.");
              }} />
            <button type="button" className="button secondary full" onClick={() => openAskedBuildReview({ kind: "hvac-layout" })}>
              HVAC duct layout
            </button>
          </RoughInPanel>}
          {panel === "checks" && (
            <>
              {aduReview && !shownProposal && <section className="workshop-check-card" aria-label="ADU milestones">
                <button type="button" className="button secondary full" onClick={openAduWorkflow}>Review ADU milestones</button>
                <p>{aduReview.next ? `Next milestone · ${aduReview.next.title}.` : "Occupancy evidence recorded."}</p>
              </section>}
              {shownProposal?.buildReview && (!chatOpen || inspectorFocus.focused) &&
                <BuildQuestionResult answer={shownProposal.buildReview.answer} onAction={(action) => safe(() => openAskedBuildReview(action))} />}
              <WorkshopChecks findings={draftChecks?.findings ?? findings} coverage={draftChecks?.coverage ?? connectionReview}
                preview={!!shownProposal} onFinding={(finding) => openWorkspaceFinding(finding)}
                onConnections={() => openConnectionReview({ title: "Connections in this project", memberIds: connectionReview.parts.map(({ pieceId }) => pieceId), ownerId: project.id, stageKey: "all-connections" })}
                onRepair={legacyShelfTarget ? () => previewShelfChange(legacyShelfTarget) : undefined} />
              {!shownProposal && printPlacementReviews.some(({ path }) => path.obstruction) &&
                <section className="workshop-check-card" aria-label="Assembly placement checks">
                  <header><Move3D size={16} /><strong>Assembly placement</strong></header>
                  {printPlacementReviews.filter(({ path }) => path.obstruction).map(({ piece, label, detail }) => (
                    <div key={piece.id}>
                      <button type="button" className="workshop-check-link" onClick={() => launchTimeline(undefined, false, piece.id)}>
                        Blocked placement · {label} · {piece.name}<ChevronRight size={13} />
                      </button>
                      <small>{detail}</small>
                    </div>
                  ))}
                </section>}
              {!shownProposal && <section className="workshop-check-card" aria-label="Plumbing checks">
                <button type="button" className="button secondary full" onClick={openPlumbingRoughIn}>Fixture rough-in</button>
                {project.plumbingFixture && <button type="button" className="text-button"
                  aria-pressed={shownPlumbing === project.id} onClick={() => {
                    setStage(null); setExplode(false);
                    setShownPlumbing((id) => id === project.id ? undefined : project.id);
                  }}>{shownPlumbing === project.id ? "Hide fixture routes" : "Show fixture routes"}</button>}
              </section>}
              {!shownProposal && <div className="motion-actions">
                <button type="button" className="button secondary" onClick={() => openAskedBuildReview({ kind: "hvac-layout" })}>
                  HVAC duct layout
                </button>
                {(savedHvacOverlay || !!project.hvacLayout?.fittings.length) && <button type="button" className="text-button"
                  onClick={() => {
                    if (savedHvacOverlay) setShownHvac(undefined);
                    else {
                      setShownHvac({ projectId: project.id });
                      setStage(null); setExplode(false);
                      inspectWorkspace();
                    }
                  }}>{savedHvacOverlay ? "Hide HVAC layout" : "Show saved HVAC layout in 3D"}</button>}
              </div>}
              {!shownProposal && <button type="button" className="button secondary full" onClick={() => openRoughIn()}>Open Rough-in</button>}
              {!shownProposal && measuredShelves.map(({ id, name, bins, target }) =>
                <BinMeasurements key={`${id}/${JSON.stringify(bins)}`} name={name} bins={bins}
                  onPreview={(input) => previewShelfChange(target, input)} />)}
              <DeckGuardPanel key={`${project.id}/deck-guard/${guardPostTarget.nonce}`} project={shownProposal?.project ?? project}
                initial={guardPostTarget.id} focused={guardPostTarget.nonce > 0}
                onSave={shownProposal ? undefined : (id, input) => safe(() => change((live) => saveDeckGuard(live, id, input)))} />
              <DeckGuardBayPanel key={`${project.id}/guard-bay/${guardBayTarget.nonce}`} project={shownProposal?.project ?? project}
                initial={guardBayTarget.id} focused={guardBayTarget.nonce > 0}
                onSave={shownProposal ? undefined : (id, input) => safe(() => change((live) => saveGuardBay(live, id, input)))} />
              {showStairPlanner && stairPlanner}
              <DeckStairLandingPanel key={`${project.id}/stair-landings/${stairLandingTarget.nonce}`} project={shownProposal?.project ?? project}
                initial={stairLandingTarget} focused={stairLandingTarget.nonce > 0}
                openFlight={({ upperId, lowerId, risers, widthIn }) => openDeckStair(upperId, lowerId, risers, widthIn)}
                onSave={shownProposal ? undefined : (upper, landing, lower, input) => safe(() => change((live) => saveStairLanding(live, upper, landing, lower, input)))} />
              <FloorReceiverLoadPanel project={shownProposal?.project ?? project}
                wood={shownProposal ? undefined : woodSupport} onPart={shownProposal ? undefined : inspectStock}
                onFastenerPlan={shownProposal ? undefined : (id) => openFasteners(id)}
                windDrafts={!shownProposal ? postWindDrafts.filter(({ projectId }) => projectId === project.id).map((draft) => ({ draft,
                  onClose: () => setPostWindDrafts((previous) => previous.filter((row) => row !== draft)),
                })) : undefined}
                anchorTrial={!shownProposal && anchorTrial?.trial.projectId === project.id ? { ...anchorTrial,
                  onClose: () => setAnchorTrial(undefined),
                  onFooting: () => openFloorPostCheck(anchorTrial.trial.reviewId, true),
                } : undefined}
                footingTrial={!shownProposal && footingTrial?.trial.projectId === project.id ? { ...footingTrial,
                  onClose: () => setFootingTrial(undefined),
                  onSave: (footing, concrete) => safe(() => {
                    const live = current.current;
                    const post = footingTrialPost(live, footingTrial.trial);
                    if (!post) throw Error("The post load case changed. Run the footing comparison again.");
                    change(saveFloorFootingTrial(live, post, footingTrial.trial, footing, concrete));
                    setFootingTrial(undefined);
                    openFloorPostCheck(post.id, false, "footing-concrete");
                  }),
                } : undefined}
                onReview={shownProposal ? undefined : (action) => safe(() => openAskedBuildReview(action))}
                onChange={shownProposal ? undefined : (next) => safe(() => change(next))} />
              <FloorOpeningPanel project={shownProposal?.project ?? project} onPart={shownProposal ? undefined : inspectStock}
                onLoad={shownProposal ? undefined : (opening, load) => safe(() => change((live) => {
                  const current = floorOpeningReviews(live, opening.panelId).find(({ load: review }) => review.cutKey === opening.load.cutKey);
                  if (!current || current.load.membersKey !== opening.load.membersKey)
                    throw Error("The opening framing changed. Confirm the load case again.");
                  return saveFloorOpeningLoad(live, current.load, load);
                }))}
                onAllowance={shownProposal ? undefined : (opening, pair, joint, allowance) => safe(() => change((live) => {
                  const current = floorOpeningReviews(live, opening.panelId).find(({ load: review }) => review.cutKey === opening.load.cutKey);
                  if (!current) throw Error("The opening changed. Reopen its framing review.");
                  return saveFloorOpeningAllowance(live, current.load, pair, joint, allowance);
                }))}
                onPair={shownProposal ? undefined : (memberIds, title) => openConnectionReview({ title, memberIds, focusPair: memberIds }, "checks")} />
              <FloorBearingPartitionPanel project={shownProposal?.project ?? project} key={`${project.id}/floor-bearing-partition/${bearingWallTarget.nonce}`}
                initial={bearingWallTarget.id} onSave={shownProposal ? undefined : (id, input) => safe(() => {
                  change((live) => saveFloorBearingPartition(live, id, input));
                })} onPair={shownProposal ? undefined : (memberIds, title) => openConnectionReview({ title, memberIds, focusPair: memberIds }, "checks")} />
              <PartitionFramingPanel project={shownProposal?.project ?? project} coverage={draftChecks?.coverage ?? connectionReview}
                onChange={shownProposal ? undefined : (next) => safe(() => change(next))}
                onPreviewBacking={(sectionId, layout) => { void sendWorkshopMessage("Preview bottom plate blocking", { sectionId, layout }); }}
                onPair={shownProposal ? undefined : (memberIds, title) => openConnectionReview({ title, memberIds, focusPair: memberIds })} />
              <details className="workshop-advanced" open={areaFinding || pipeAirSealFocus || shownVentDatums || shownDryerDuct ? true : undefined}>
                <summary>More checks and tools</summary>
                {!showStairPlanner && stairPlanner}
              <ProjectCodePanel
                key={project.id}
                project={project}
                measurement={measurement}
                measuredDistance={measured?.distance ?? null}
                onChange={change}
                onWaterPressure={() => { setWaterPressureTarget(undefined); setModal("water-pressure"); }}
                shownDryerDuct={!!shownDryerDuct}
                onShowDryerDuct={(show) => {
                  setDryerDuctProjectId(show ? project.id : null);
                  if (show) {
                    setVentDatumProjectId(null);
                    setStage(null);
                    setExplode(false);
                    setView((previous) => ({ preset: "iso", nonce: previous.nonce + 1 }));
                    inspectWorkspace();
                  }
                }}
                shownVentDatums={!!shownVentDatums}
                onShowVentDatums={(show) => {
                  setVentDatumProjectId(show ? project.id : null);
                  if (show) {
                    setDryerDuctProjectId(null);
                    setStage(null);
                    setExplode(false);
                    setView((previous) => ({ preset: "iso", nonce: previous.nonce + 1 }));
                  }
                }}
              />
              {(project.pieces.some(isFloorRegisterPanel) || !!project.floorRegisterPlans?.length) &&
                <button type="button" className="button secondary" onClick={() => {
                  setStage(null); setExplode(false); setModal("floor-register");
                }}>Plan floor register</button>}
              {floorRegisterMarker && <button type="button" className="text-button" onClick={() => setShownFloorRegister(undefined)}>
                Hide floor register layout
              </button>}
              <button type="button" className="button secondary" onClick={() => {
                setStage(null); setExplode(false); setModal("round-duct");
              }}>Plan round duct run</button>
              {roundDuctMarker && <button type="button" className="text-button" onClick={() => setShownRoundDuct(undefined)}>Hide duct run</button>}
              {((project.roundDuctRuns?.length ?? 0) >= 2 || !!project.roundDuctElbows?.length) &&
                <button className="button secondary" type="button" onClick={() => {
                  setStage(null); setExplode(false); setModal("round-duct-elbow");
                }}>Fit round duct elbow</button>}
              {ductElbowMarker && <button type="button" className="text-button"
                onClick={() => setShownDuctElbow(undefined)}>Hide duct elbow</button>}
              {project.roundDuctRuns?.some(({ input }) => hasReviewedRoundDuctStock(input)) && <button type="button" className="button secondary"
                onClick={() => setModal("round-duct-seal")}>Plan duct sealing</button>}
              {(project.projectCode?.trades.includes("roofing") || !!project.roofValleys?.length) &&
                <button type="button" className="button secondary full" onClick={() => setModal("roof-valley")}>Plan roof valley lining</button>}
              {roofValleyMarker && <button type="button" className="text-button" onClick={() => setShownRoofValley(undefined)}>Hide valley centerline</button>}
              {(project.projectCode?.trades.includes("roofing") || !!project.roofVentFlashings?.length) &&
                <button type="button" className="button secondary full" onClick={() => setModal("roof-vent-flashing")}>Plan roof vent flashing</button>}
              {roofVentMarker && <button type="button" className="text-button" onClick={() => setShownRoofVent(undefined)}>Hide roof vent layout</button>}
              <button type="button" className="button secondary full" onClick={() => openSiteClearances("checks")}>Measured site clearances</button>
              {!!project.waterRuns?.length &&
                <button type="button" className="button secondary full" onClick={() => setModal("water-support")}>Review PEX support spacing</button>}
              <PipeAirSealPanel key={`pipe-air-seal-${project.id}-${pipeAirSealFocus?.nonce ?? 0}`} project={project}
                initiallyOpen={pipeAirSealFocus?.projectId === project.id}
                initialPlanId={pipeAirSealFocus?.projectId === project.id ? pipeAirSealFocus.planId : undefined}
                onApply={(candidate, source) => {
                  if (current.current !== source) throw Error("The project changed. Review the opening again.");
                  change(candidate);
                }}
                onShow={(marker) => {
                  setShownPipeSeal(marker ? { project, marker } : null);
                  if (marker) {
                    setStage(null);
                    setExplode(false);
                    setSectionMotionPreview(null);
                    inspectWorkspace();
                  }
                }} />
              <div className="check-summary">
                <span className="warning-dot" />
                {warnings.length} things to review<span>Concept plan</span>
              </div>
              <button type="button" className="button secondary full" disabled={!canReviewConnections} onClick={() => openConnectionReview({title:"Connections in this project",memberIds:connectionReview.parts.map((part) => part.pieceId),ownerId:project.id,stageKey:"all-connections"})}>Review connection decisions</button>
              {liningBackingContent && <details className="field-section">
                <summary>Sauna lining backing</summary>
                {liningBackingContent}
              </details>}
              <button type="button" className="button secondary full" onClick={() => openConnectors()}>Plan A21Z connector</button>
              <button type="button" className="button secondary full" onClick={() => openFittedStock()}>Fit stock between faces</button>
              <EaveBlockPanel
                project={project}
                preview={eaveBlock}
                onPreview={(fit) => {
                  setEaveBlockDraft(fit ? { project, fit } : null);
                  if (!fit?.outlines.length) return;
                  setShownAreaFinding(null);
                  setStage(null);
                  setExplode(false);
                  setView((previous) => ({ preset: "iso", nonce: previous.nonce + 1 }));
                  inspectWorkspace();
                }}
                onAdd={(fit) => safe(() => {
                  if (eaveBlockDraft?.project !== current.current || eaveBlockDraft.fit !== fit)
                    throw Error("The project or joint changed. Preview the fit again.");
                  change(fit.project);
                  setEaveBlockDraft(null);
                  const added = "fits" in fit ? fit.fits.length : 1;
                  const pending = "fits" in fit ? fit.skipped.length : 0;
                  const label = added === 1 ? "Eave block added" : `${added} eave blocks added`;
                  notify(pending
                    ? `${label}. ${pending === 1 ? "One joint still needs" : `${pending} joints still need`} a fit review.`
                    : `${label}. Review both sides under greenhouse roof attachments.`);
                })}
              />
              <div className="findings">
                {findings.map((f) => (
                  <Fragment key={f.id}>
                  <button
                    className={`finding ${f.severity}`}
                    aria-pressed={f.area ? areaFinding === f : undefined}
                    onClick={() => openWorkspaceFinding(f)}
                  >
                    {f.severity === "info" ? (
                      <Info size={16} />
                    ) : (
                      <AlertTriangle size={16} />
                    )}
                    <div>
                      <strong>{f.title}</strong>
                      <p>{f.detail}</p>
                      {f.area && <small>{f.area.kind === "panel-bearing"
                        ? shownCheckArea === f.area ? "Hide bearing" : "Show bearing in 3D"
                        : f.area.kind === "panel-floor-bearing"
                          ? shownCheckArea === f.area ? "Hide contacts" : "Show contacts in 3D"
                        : f.area.kind === "roof-plane"
                          ? shownCheckArea === f.area ? "Hide roof area" : "Show roof area in 3D"
                        : f.area.kind === "roof-deck-end"
                          ? shownCheckArea === f.area ? "Hide panel end" : "Show panel end in 3D"
                        : f.area.kind === "seat-span" || f.area.kind === "shelf-span"
                          ? shownCheckArea === f.area ? "Hide spans" : "Show spans in 3D"
                          : f.area.kind === "rafter-eave" || f.area.kind === "rafter-ridge" || f.area.kind === "roof-deck-joint"
                            ? shownCheckArea === f.area ? "Hide joints" : "Show joints in 3D"
                            : shownCheckArea === f.area ? "Hide gap" : "Show gap in 3D"}</small>}
                    </div>
                    {(f.pieceId || f.area || f.openingFlashingSillId) && <ChevronRight size={13} />}
                  </button>
                  {f === areaFinding && f.pieceId && supportTargets.length > 0 && (
                    <PanelSupportBlockFields
                      key={JSON.stringify([f.pieceId, supportTargets.map(({ id }) => id)])}
                      project={project}
                      target={{ kind: "panel", id: f.pieceId }}
                      stops={supportTargets}
                      preview={supportBlock}
                      onPreview={previewSupportFit}
                      onAdd={addSupportFit}
                    />
                  )}
                  {f === areaFinding && f.area?.kind === "roof-deck-joint" && !!f.area.lines?.length && (
                    <RoofDeckBlockingPanel key={f.id} project={project} jointId={f.id} preview={roofDeckBlock}
                      onPreview={previewRoofDeckFit} onAdd={addRoofDeckFit} />
                  )}
                  </Fragment>
                ))}
              </div>
              </details>
            </>
          )}
          {panel === "part" && clearanceRetest?.projectId === project.id && (
            <div className="field-section">
              <p className="small-note">Retest from the closed position with your current layout.</p>
              <div className="inline">
                <button type="button" className="button secondary" onClick={retestClearance}>Retest clearance</button>
                <button type="button" className="text-button" onClick={() => setClearanceRetest(null)}>Dismiss</button>
              </div>
            </div>
          )}
          {panel === "part" &&
            (!piece ? (
              <div className="panel-intro empty-part">
                <MousePointer2 size={30} />
                <h2>Meet your materials.</h2>
                <p>
                  Select a part in the workspace to change dimensions, make a
                  cut, or specify a connection.
                </p>
              </div>
            ) : (
              <>
                <div className="part-title">
                  <span className="eyebrow">
                    {piece.offcut ? "REUSABLE OFFCUT" : "SELECTED PART"}
                  </span>
                  <h2>{piece.name}</h2>
                </div>
                {project.waterStops?.some(({ pieceId }) => pieceId === piece.id) &&
                  <button type="button" className="button secondary full" onClick={() => {
                    setWaterStopTarget(project.waterStops?.find(({ pieceId }) => pieceId === piece.id)?.id);
                    setModal("water-stop");
                  }}>Review fixture shutoff</button>}
                {project.sinkDrains?.some(({ bodyId, tubeId }) => bodyId === piece.id || tubeId === piece.id) &&
                  <button type="button" className="button secondary full" onClick={() => {
                    setSinkDrainTarget(project.sinkDrains?.find(({ bodyId, tubeId }) => bodyId === piece.id || tubeId === piece.id)?.id);
                    setModal("sink-drain");
                  }}>Review sink drain</button>}
                <label className="field">
                  Part name
                  <input
                    value={piece.name}
                    onChange={(e) => {
                      if (e.target.value)
                        updatePart({ name: e.target.value.slice(0, 120) });
                    }}
                  />
                </label>
                {selectedTreatment && (
                  <div className="field-section">
                    <h4>Field treatment</h4>
                    <p className="small-note">{selectedTreatment.detail}</p>
                    {treatmentGeometry && <button type="button" className="button secondary" onClick={() => {
                      if (showingFieldTreatment) setShownFieldTreatment(null);
                      else openBuildPreparationItem({ kind: "field-treatment", id: piece.id }, returnToPreparation);
                    }}>
                      {showingFieldTreatment ? "Hide treatment surfaces" : "Show treatment surfaces"}
                    </button>}
                  </div>
                )}
                {partElevationPreview && <section className="field-section" aria-label="Part height preview">
                  <h4>Part height preview</h4>
                  <p role="status">{partElevationPreview.stop || (partElevationPreview.changed ? "Proposed vertical move" : "Part is already at this height")}</p>
                  <p className="small-note">Bottom {formatStockLength(partElevationPreview.startBottom)} → {formatStockLength(partElevationPreview.bottom)} · Top {formatStockLength(partElevationPreview.top)} above floor</p>
                  {!!project.workZone && partElevationPreview.top > project.workZone.height + 1e-6 &&
                    <p className="small-note">The top extends above the work zone.</p>}
                  <div className="button-row">
                    {partElevationPreview.changed && <button type="button" className="button primary"
                      onClick={() => {
                        if (!canLeaveWorkingDraft()) return;
                        if (partElevationPreview.source !== current.current)
                          return notify("The project changed. Preview the height again.", true);
                        move(piece.id, partElevationPreview.part.position, piece.rotation, true);
                        setPartElevation(null);
                      }}>{partElevationPreview.stop ? "Move to stop" : "Apply height"}</button>}
                    <button type="button" className="text-button" onClick={() => setPartElevation(null)}>Cancel preview</button>
                  </div>
                </section>}
                {movementTools}
                {canPlaceWoodFace(piece) && <PartFacePlacement key={piece.id}
                  project={project} piece={piece} preview={facePlacementPreview}
                  onPreview={(value) => {
                    if (value) setPartElevation(null);
                    setFacePlacement(value ? { project, value } : null);
                    if (value) {
                      setMode("select");
                      setStage(null);
                      setExplode(false);
                      if (inspectorFocus.focused) inspectWorkspace();
                    }
                  }}
                  onApply={(value) => safe(() => {
                    if (facePlacement?.project !== current.current || facePlacementPreview !== value)
                      throw Error("The project changed. Preview the placement again.");
                    if (piece.position.some((coordinate, axis) => Math.abs(coordinate - value.part.position[axis]) > 1e-7))
                      change((p) => ({ ...p, pieces: p.pieces.map((part) => part.id === value.part.id ? value.part : part) }));
                    setFacePlacement(null);
                  })}
                />}
                {findings.find((finding)=>finding.id==="collision")?.pieceIds?.includes(piece.id)&&<div className="placement-warning" role="status">This wood overlaps another part. <button className="button secondary" onClick={()=>move(piece.id,piece.position,piece.rotation)}>Separate overlapping wood</button></div>}
                <div className="field-section">
                  <h4>
                    <Ruler size={14} />
                    Part dimensions <span>local axes · in</span>
                  </h4>
                  <div className="number-row">
                    {["Width X", "Height Y", "Depth Z"].map((label, i) => (
                      <Num
                        key={label}
                        label={label}
                        value={piece.size[i]}
                        min={0.001}
                        max={240}
                        disabled={
                          ["fastener", "connector", "equipment"].includes(
                            material(piece.material).stockKind,
                          ) ||
                          ((isBatt(piece.material) || isDrywall(piece.material)) && i === stockAxes(piece).thickness) ||
                          (material(piece.material).orderRollWidth !== undefined && i === 2) ||
                          (material(piece.material).shape === "tube-envelope" &&
                            i !== 1)
                        }
                        onChange={(n) =>
                          safe(() => {
                            const size = [...piece.size] as V3;
                            size[i] = n;
                            updatePart({ size });
                          })
                        }
                      />
                    ))}
                  </div>
                  <small className="muted">
                    {material(piece.material).shape === "tube-envelope"
                      ? "Outside diameter is fixed by this product; tube wall thickness and support capacity remain unverified. Use Cut part to shorten it."
                      : isBatt(piece.material) || isDrywall(piece.material)
                        ? "Keep the stock thickness. Use Cut part to trim the length or width and keep the offcut."
                      : material(piece.material).shape === "door-leaf-envelope"
                        ? "The prehung leaf has fixed dimensions. Position it in its rough opening and use Test movement to check the swing."
                      : material(piece.material).shape === "pedestal-bench-envelope"
                        ? "Move or rotate the assembled kit. Measurements and clearance checks use its documented outer dimensions."
                      : material(piece.material).orderRollWidth
                        ? "Edit the visible face. The foil thickness is a drawing convention, and cut sizes include the folds below."
                      : ["fastener", "connector"].includes(
                            material(piece.material).stockKind,
                          )
                        ? "Product dimensions are fixed. Select a different hardware size from the library."
                        : piece.cutPlanes.length
                          ? "Stock blank dimensions. The rendered cut profile and measuring tool show the retained geometry."
                          : "Actual dimensions in inches; nominal lumber names are shown in the library."}
                  </small>
                  {material(piece.material).orderRollWidth && (
                    <>
                      <p className="small-note">Flat cut blank · {foilBlankSize(piece).slice(0, 2).map(formatPreciseInches).join(" × ")}</p>
                      <div className="number-row">
                        {([["xStart", "Fold at X start"], ["xEnd", "Fold at X end"],
                          ["yStart", "Fold at Y start"], ["yEnd", "Fold at Y end"]] as const).map(([key, label]) => (
                          <Num key={key} label={label} min={0} max={12}
                            value={piece.foilReturns?.[key] ?? 0}
                            onChange={(value) => safe(() => updatePart({
                              foilReturns: {
                                xStart: 0, xEnd: 0, yStart: 0, yEnd: 0,
                                ...piece.foilReturns,
                                [key]: value,
                              },
                            }))} />
                        ))}
                      </div>
                    </>
                  )}
                  {material(piece.material).cuttable &&
                    !isBatt(piece.material) && !isDrywall(piece.material) &&
                    material(piece.material).shape !== "tube-envelope" && (
                      <label className="field">
                        Stock length / grain or flute axis
                        <select
                          aria-label="Stock length axis"
                          value={piece.cutStock?.sourceAxes?.[2] ?? piece.stockLengthAxis ?? ""}
                          disabled={!!piece.cutStock?.sourceAxes}
                          onChange={(e) =>
                            safe(() =>
                              updatePart({
                                stockLengthAxis:
                                  e.target.value === ""
                                    ? null
                                    : (Number(e.target.value) as 0 | 1 | 2),
                              }),
                            )
                          }
                        >
                          <option value="">Infer from blank dimensions</option>
                          <option value="0">Local X</option>
                          <option value="1">Local Y</option>
                          <option value="2">Local Z</option>
                        </select>
                        <small>
                          Keep stock length aligned with grain or flutes, even
                          when a cut blank is wider than it is long. Rotation
                          moves these local axes with the part.
                        </small>
                      </label>
                    )}
                </div>
                <div className="field-section">
                  <h4>
                    <Move3D size={14} />
                    Position
                  </h4>
                  <div className="number-row">
                    {["X", "Y", "Z"].map((label, i) => (
                      <Num
                        key={label}
                        label={label}
                        value={piece.position[i]}
                        onChange={(n) => {
                          const position = [...piece.position] as V3;
                          position[i] = n;
                          updatePart({ position });
                        }}
                      />
                    ))}
                  </div>
                  <div className="number-row">
                    {["Pitch", "Yaw", "Roll"].map((label, i) => (
                      <Num
                        key={label}
                        label={label}
                        value={(piece.rotation[i] * 180) / Math.PI}
                        min={-360}
                        max={360}
                        unit="°"
                        onChange={(n) => {
                          const rotation = [...piece.rotation] as V3;
                          rotation[i] = (n * Math.PI) / 180;
                          updatePart({ rotation });
                        }}
                      />
                    ))}
                  </div>
                </div>
                {!piece.offcut && <GuidePlacementEditor project={project} pieceId={piece.id} onChange={(next) => safe(() => change(next))}
                  onOpenStage={guideReady ? (id) => { setStepId(id); setPanel("step"); } : undefined}
                  onRegenerateGuide={!guideReady ? () => safe(() => {
                    const next = generateBuildGuide(project);
                    change(next); setStepId(next.pieces.find((part) => part.id === piece.id)!.stepId); setPanel("step");
                  }) : undefined} />}
                {guideReady && !piece.offcut && (
                  <details className="field-section">
                    <summary>Initial step assignment</summary>
                    <label className="field">
                      Initial display step
                      <select
                        value={piece.stepId}
                        onChange={(e) => updatePart({ stepId: e.target.value })}
                      >
                        {project.steps.map((s, i) => (
                          <option key={s.id} value={s.id}>
                            {i + 1}. {s.title}
                          </option>
                        ))}
                      </select>
                    </label>
                    <p className="small-note">Build stage above controls regenerated guides. This selector changes the current editing timeline.</p>
                  </details>
                )}
                {(material(piece.material).cuttable || canEditThroughOpenings(piece)) && (
                  <div className="field-section cut-section">
                    <h4>
                      <Scissors size={15} />
                      Shape this stock
                    </h4>
                    <p>
                      {canEditThroughOpenings(piece) && !material(piece.material).cuttable
                        ? "Preview through-cuts in the retained face."
                        : canEditThroughOpenings(piece)
                          ? "Preview trims, through-cuts, and reusable offcuts."
                          : "Preview the retained dimensions and reusable offcuts."}
                    </p>
                    <button
                      className="button primary full"
                      onClick={() => setModal("cut")}
                    >
                      Cut / resize stock
                    </button>
                    {material(piece.material).cuttable && (
                      <button type="button" className="button secondary full" onClick={() => openPartStockPlan(piece.id)}>
                        View stock cut plan
                      </button>
                    )}
                  </div>
                )}
                {selectedCutReview && <JoistCutSummary result={selectedCutReview} />}
                {piece.offcut && <button className="button secondary full" onClick={()=>reuseOffcut(piece.id)}>Use offcut in build</button>}
                {selectedBackingBlock && selectedBackingPlan && <section className="field-section" aria-label="Backing connections">
                  <h4>Backing connections</h4>
                  <button type="button" className="button secondary full" onClick={() => {
                    setBackingFocus({ wallId: selectedBackingPlan.input.wallId, planId: selectedBackingPlan.id });
                    setModal("cabinet-backing");
                  }}>Check cabinet screw reach</button>
                  {[selectedBackingBlock.first, selectedBackingBlock.second].map((id) =>
                    project.pieces.some((member) => member.id === id && !member.offcut) &&
                    <button key={id} type="button" className="button secondary full"
                      onClick={() => safe(() => planConnectionPair(piece.id, id, true))}>
                      Review fastening at {partLabel(project, id)}
                    </button>)}
                </section>}
                {selectedBrace && <section className="field-section" aria-label="Brace connections">
                  <h4>Brace connections</h4>
                  {[selectedBrace.input.firstId, selectedBrace.input.secondId].map((id) =>
                    project.pieces.some((member) => member.id === id && !member.offcut) &&
                    <button key={id} type="button" className="button secondary full"
                      onClick={() => safe(() => planConnectionPair(piece.id, id, true))}>
                      Plan fasteners at {partLabel(project, id)}
                    </button>)}
                </section>}
                {selectedShelfDivider && <section className="field-section" aria-label="Shelf divider connections">
                  <h4>Shelf divider connections</h4>
                  {[selectedShelfDivider.shelfId, selectedShelfDivider.baseId].flatMap((id) => id && project.pieces.some((part) => part.id === id && !part.offcut) ? [id] : []).map((id) =>
                    <button key={id} type="button" className="button secondary full" onClick={() => safe(() => planConnectionPair(piece.id, id, true))}>
                      Review fastening at {partLabel(project, id)}
                    </button>)}
                </section>}
                <WoodSupportPanel project={project} review={woodSupport} pieceId={piece.id} onInspect={inspectStock}
                  onShowTrace={() => toggleSupportTrace(piece.id)} showingTrace={supportTraceActive}
                  onReviewBearing={bearingReview.pairs.some(({ top, base }) => piece.id === top.id || piece.id === base.id)
                    || bearingReview.withoutContact.some(({ topId, baseId }) => piece.id === topId || piece.id === baseId)
                    ? () => openConnectionReview({ title: `Bearing joints for ${partLabel(project, piece.id)}`, memberIds: [piece.id], bearingPartId: piece.id })
                    : undefined}>
                  <GravityBearingPanel key={`${project.id}/${piece.id}/${selectedBearingFocus?.nonce ?? 0}`}
                    project={project} pieceId={piece.id} wood={woodSupport} requestedCase={selectedBearingFocus?.caseName}
                    onSave={(input, caseName) => safe(() => change((current) => saveGravityBearing(current, piece.id, input, caseName)))}
                    onOpenBearing={(id, caseName) => openWoodSupportReview(id, true, caseName)}
                    onOpenScrews={(supportId, id) => safe(() => id ? openFasteners(id) : planConnectionPair(piece.id, supportId, true))} />
                  {supportTargets.length > 0 && <PanelSupportBlockFields
                    key={JSON.stringify([piece.id, supportTargets.map(({ id }) => id)])}
                    project={project} target={{ kind: "part", id: piece.id }} stops={supportTargets}
                    preview={supportBlock} onPreview={previewSupportFit} onAdd={addSupportFit} />}
                </WoodSupportPanel>
                {sagPanel && <ShelfSagPanel key={sagPanel.pieceId} project={project} {...sagPanel} onChange={change}
                  focus={shelfSagFocus === sagPanel.pieceId}
                  divider={shelfDivider}
                  onPreviewDivider={(fit) => {
                    setShelfDividerDraft(fit ? { project, fit } : null);
                    if (!fit) return;
                    setStage(null);
                    setExplode(false);
                    setView((previous) => ({ preset: "iso", nonce: previous.nonce + 1 }));
                  }}
                  onCommitDivider={(fit) => safe(() => {
                    if (shelfDividerDraft?.project !== current.current || shelfDividerDraft.fit !== fit)
                      throw Error("The shelf or its supports changed. Preview the divider again.");
                    change(fit.project);
                    setShelfDividerDraft(null);
                    notify("Shelf divider added to the build.");
                  })}
                />}
                <details className="connection-settings">
                  <summary>Connect parts</summary>
                  <div className="field-section">
                    {connectionReview.parts.some((part) => part.pieceId === piece.id) && <button type="button" className="button secondary full" onClick={() => openConnectionReview({title:`${partLabel(project,piece.id)} · ${piece.name}`,memberIds:[piece.id]})}>Review nearby connections</button>}
                    <button className="button secondary full" onClick={() => openFasteners()}>
                      Plan wood-fastener locations
                    </button>
                    <button className="button secondary full" onClick={() => openConnectors()}>Plan A21Z connector</button>
                    <p>Set actual entrance points and drive directions for wood screws, with measured seating and pilot data.</p>
                    <h4>
                      <Link2 size={14} />
                      Specify a connection
                    </h4>
                    <p>
                      Connections require two parts within ½ inch. Set quantity
                      and hardware type.
                    </p>
                    <label className="field">
                      Connection hardware
                      <select
                        aria-label="Connection hardware"
                        value={hardware}
                        onChange={(e) => {
                          const id = e.target.value as MaterialId;
                          setHardware(id);
                          setScrewLength(material(id).fastenerLength ?? 3);
                        }}
                      >
                        {catalog
                          .filter((m) =>
                            ["fastener", "connector"].includes(m.stockKind),
                          )
                          .map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name} · {m.subtitle}
                            </option>
                          ))}
                      </select>
                    </label>
                    <select
                      aria-label="Connect to part"
                      value={connectionTarget}
                      onChange={(e) => setConnectionTarget(e.target.value)}
                    >
                      <option value="">Choose a second part…</option>
                      {project.pieces
                        .filter((x) => x.id !== piece.id && !x.offcut)
                        .map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.name}{" "}
                            {distance(piece, x) <= 0.5 ? "· touching" : ""}
                          </option>
                        ))}
                    </select>
                    <div className="number-row">
                      <Num
                        label="Hardware count"
                        value={screws}
                        min={1}
                        max={100}
                        unit="pcs"
                        onChange={(n) => setScrews(Math.round(n))}
                      />
                      <div className="field">
                        <span>Stock size</span>
                        <strong>{material(hardware).subtitle}</strong>
                      </div>
                    </div>
                    <button
                      className="button secondary full"
                      disabled={!connectionTarget}
                      onClick={() =>
                        safe(() => {
                          change(
                            connect(
                              project,
                              piece.id,
                              connectionTarget,
                              activeStepId,
                              screws,
                              screwLength,
                              hardware === "nail" ||
                                material(hardware).fastenerType === "nail"
                                ? "nail"
                                : material(hardware).stockKind === "connector"
                                  ? "bracket"
                                  : "screw",
                              hardware,
                            ),
                          );
                          notify("Connection added to the build guide");
                        })
                      }
                    >
                      <Wrench size={14} />
                      Add connection
                    </button>
                    {project.joints
                      .filter((j) => j.a === piece.id || j.b === piece.id)
                      .map((j) => (
                        <div className="joint-row" key={j.id}>
                          <span>
                            {j.quantity} × {j.kind}
                            {j.kind === "bracket" ? "s" : ` · ${j.length} in`}
                          </span>
                          <button
                            aria-label="Remove connection"
                            onClick={() =>
                              change((p) => ({
                                ...p,
                                joints: p.joints.filter((x) => x.id !== j.id),
                              }))
                            }
                          >
                            <X size={13} />
                          </button>
                        </div>
                      ))}
                  </div>
                </details>
                <div className="inline part-actions">
                  <button
                    className="button secondary"
                    onClick={() => safe(clonePiece)}
                  >
                    <Copy size={14} />
                    Duplicate
                  </button>
                  <button className="button danger" onClick={deletePiece}>
                    <Trash2 size={14} />
                    Remove
                  </button>
                </div>
              </>
            ))}
          {panel === "materials" && (
            <>
              <WorkshopMaterialList project={shownProposal?.project ?? project} rows={draftMaterials?.rows ?? rows}
                supplies={draftMaterials?.supplies ?? supplyPurchases} onRoughIn={shownProposal ? undefined : () => openRoughIn()}
                onAddFastenerPacks={shownProposal ? undefined : (id) => safe(() => change((live) => {
                  const next = addMissingFastenerPacks(live, id);
                  return next !== live && guideIsCurrent(live) ? generateBuildGuide(next) : next;
                }))}
                onReviewFasteners={shownProposal ? undefined : () => openFasteners()} />
              {!shownProposal && <button type="button" className="button primary full" onClick={(event) => {
                event.currentTarget.focus({ preventScroll: true });
                setModal("shopping-checklist");
              }}>
                <Package size={14} /> Shopping checklist
              </button>}
              {!shownProposal && <button type="button" className="button secondary full" onClick={() => setModal("trim-kits")}>
                Trim kits{project.sections.some(({ trimKit }) => trimKit) ? ` · ${project.sections.filter(({ trimKit }) => trimKit).length} added` : ""}
              </button>}
              {!shownProposal && <button type="button" className="button secondary full" onClick={() => setModal("painting")}>
                Plan painting{project.paintPlans?.length ? ` · ${project.paintPlans.length} saved` : ""}
              </button>}
              {!shownProposal && <details className="workshop-advanced">
                <summary>Cut lists, pricing and shopping</summary>
              {project.connectorPlans.length > 0 && <details className="field-section">
                <summary>Planned A21Z connector purchases</summary>
                {plannedConnectorPurchases.products.filter((row) => row.requiredUnits || row.selectedPacks || row.excludedUnits).map((row) => <p key={row.productId}>{row.productName}: {row.requiredUnits} provisional units · {row.requiredPacks} required packs · {row.selectedPacks} selected · {row.shortfallPacks} missing. {row.excludedUnits} units excluded.</p>)}
                <p>One complete screw or nail reference per angle. Manual supply rows alone purchase packs; entered wood paths do not establish connector fit.</p>
                <button className="button secondary full" onClick={() => openConnectors()}>Review A21Z connector plans</button>
              </details>}
              {plannedPinPurchases.length > 0 && (
                <div className="notice attachment-purchase-notice">
                  <div>
                    <strong>Planned shelf-pin purchases</strong>
                    {plannedPinPurchases.map((pins) => (
                      <div key={pins.productId}>
                        <p>{pins.productName}</p>
                        <p>
                          {pins.plannedPins} planned pins · Required packs:{" "}
                          {pins.requiredPacks} · Selected packs:{" "}
                          {pins.selectedPacks} · Missing packs: {pins.shortfallPacks}.
                        </p>
                        {!pins.retailerSupported && (
                          <p className="small-note">
                            The exact pin pack has no reviewed offer at this
                            retailer. Review its source before choosing a purchase.
                          </p>
                        )}
                        {pins.canAddMissing && (
                          <button
                            className="button secondary full"
                            aria-label={`Add missing pin packs for ${pins.productName}`}
                            onClick={() =>
                              safe(() =>
                                change(addMissingAttachmentPinPacks(project, pins.productId)),
                              )
                            }
                          >
                            Add missing pin packs
                          </button>
                        )}
                      </div>
                    ))}
                    <button
                      className="text-button"
                      onClick={() => openAttachments()}
                    >
                      Review shelf support purchases
                    </button>
                  </div>
                </div>
              )}
              {project.restraintPlans.length > 0 && (
                <div className="notice attachment-purchase-notice">
                  <div>
                    <strong>Planned restraint-kit purchases</strong>
                    <p>
                      {plannedRestraintPurchases.plannedKits} provisional
                      locations · Selected kits:{" "}
                      {plannedRestraintPurchases.selectedKits} · Missing kits:{" "}
                      {plannedRestraintPurchases.shortfallKits}.
                    </p>
                    <p className="small-note">
                      Each complete kit is counted once. The location count is a
                      design choice; fitting, joinery and installation remain
                      under review.
                    </p>
                    <button className="text-button" onClick={openRestraints}>
                      Review restraint purchases
                    </button>
                    {plannedRestraintPurchases.canAddMissing && (
                      <button
                        className="button secondary full"
                        onClick={() =>
                          safe(() => change(addMissingRestraintKits(project)))
                        }
                      >
                        Add missing restraint kits
                      </button>
                    )}
                  </div>
                </div>
              )}
              {glazingProfiles && (
                <SunliteProfilePanel key={`glazing-profiles-${project.id}`} project={project} review={glazingProfiles}
                  onChange={change} shownId={shownProfileRun?.id ?? null}
                  onShow={(run) => showGlazingRun(run?.id ?? null)}
                />
              )}
              {glazingTape && (
                <SunliteTapePanel key={`glazing-tape-${project.id}`} project={project} review={glazingTape}
                  onChange={change} onShow={showGlazingRun} shownId={shownProfileRun?.id ?? null} />
              )}
              {(bandingGuide.length > 0 || project.pieces.some(isBandingPanel)) && (
                <EdgeBandingPanel key={`edge-banding-${project.id}`} project={project} shown={shownBandingEdge} onChange={change}
                  onShowMotion={(value) => {
                    setSectionMotionPreview((current) => value ? { project, value, target: "banding" }
                      : current?.target === "banding" ? null : current);
                    if (value) {
                      setBandingMark(null);
                      setShownProfileRunId(null);
                      setMode("select");
                      startSectionMotionPreview();
                    }
                  }}
                  onShow={(edge) => {
                    setBandingMark(edge ? { project, edge } : null);
                    if (edge) {
                      setSectionMotionPreview(null);
                      setShownProfileRunId(null);
                      setStage(null);
                      setExplode(false);
                      inspectWorkspace();
                    }
                  }} />
              )}
              {glazingEstimate && (
                <SunliteTakeoffPanel
                  estimate={glazingEstimate}
                  backingNotes={[
                    ...roofBacking.map((review) => `${review.title} · ${roofBackingSummary(review)} See Checks for the gap locations.`),
                    ...ventBacking.map((review) => `${review.title} · ${ventBackingSummary(review)}`),
                  ]}
                  onAdd={() => safe(() => change(addEstimatedSunlitePurchases(project)))}
                />
              )}
              {glazingEstimate && (
                <SunliteThermalPanel key={`glazing-thermal-${project.id}`} project={project} review={glazingThermal} onChange={change} />
              )}
              {(glazingEstimate || glazingMounts.length > 0) && (
                <SunliteMountPanel key={`glazing-mounts-${project.id}`} project={project} reviews={glazingMounts} panelId={sunliteMountPanelId} onSelectPanel={setSunliteMountPanelId} onChange={change}
                  onShow={(id) => {
                    const finding = findings.find((row) => row.id === `sunlite-mount-${id}`);
                    if (finding) showFindingArea(finding);
                  }}
                />
              )}
              {!!project.saunaHeaterPlans?.length && (
                <details className="field-section">
                  <summary>Sauna heater sourcing</summary>
                  {project.saunaHeaterPlans.some((plan) => plan.productId === saunaSourcing.productId) ? (
                    <>
                      <p className="small-note">
                        Package candidates {saunaHeaterStock.needed} · Selected {saunaHeaterStock.selected}.
                      </p>
                      <p className="small-note">
                        <a href={saunaSourcing.listing} target="_blank" rel="noreferrer">
                          Home Depot · KITJH60-HD
                        </a>
                      </p>
                      <p className="small-note">{harviaKit.installationReview}</p>
                    </>
                  ) : (
                    <p className="small-note">The saved heater has no verified package reference at the selected retailer.</p>
                  )}
                  {saunaHeaterStock.missing > 0 && (
                    <button type="button" className="button secondary full"
                      onClick={() => safe(() => change(addMissingSaunaHeaters(project, saunaSourcing.productId)))}>
                      Add sauna heater package reference
                    </button>
                  )}
                </details>
              )}
              {liningBackingLines.length > 0 && project.retailer === "home-depot" && (
                <SaunaLiningPurchasePanel key={`sauna-lining-purchases-${project.id}`} project={project} onChange={change} />
              )}
              {(rodSockets.needed > 0 || rodSockets.selected > 0) && (
                <details className="field-section">
                  <summary>Everbilt rod sockets · {rodSockets.missing ? `${rodSockets.missing} to add` : `${rodSockets.selected} selected`}</summary>
                  <p className="small-note">
                    Everbilt 311V · {rodSockets.needed} pairs planned · {rodSockets.selected} selected.
                    Each pair has one open and one closed socket. Dry-fit the delivered pieces.
                  </p>
                  {rodSockets.missing > 0 && project.retailer === "home-depot" && (
                    <button className="button secondary full"
                      onClick={() => safe(() => change(addMissingRodSockets(project)))}>
                      Add missing Everbilt socket pairs
                    </button>
                  )}
                </details>
              )}
              {project.rodFitPlans?.some((plan) => !plan.rodMaterial) && (
                <details className="field-section">
                  <summary>Closet rod flange pairs · {rodFlanges.needed} measured</summary>
                  <p className="small-note">
                    Project Source 23723PHSLG · {rodFlanges.needed} pairs planned · {rodFlanges.selected} selected.
                    Each pair contains one open and one closed flange.
                  </p>
                  {rodFlanges.missing > 0 && <p className="small-note">No reviewed Home Depot listing for this exact hardware.</p>}
                </details>
              )}
              {(rodBrackets.needed > 0 || rodBrackets.selected > 0) && (
                <details className="field-section">
                  <summary>Intermediate rod brackets · {rodBrackets.needed} planned</summary>
                  <p className="small-note">
                    Project Source 27587PHLLG · Planned positions {rodBrackets.needed} · Selected {rodBrackets.selected}.
                    The bracket includes the rod clip. Fasteners are separate.
                  </p>
                  {rodBrackets.missing > 0 && <p className="small-note">No reviewed Home Depot listing for this exact hardware.</p>}
                </details>
              )}
              {(everbiltRodBrackets.needed > 0 || everbiltRodBrackets.selected > 0) && (
                <details className="attachment-purchases">
                  <summary>Everbilt 14317 closet rod brackets</summary>
                  <p>Measured positions {everbiltRodBrackets.needed} · Selected {everbiltRodBrackets.selected}.</p>
                  {everbiltRodBrackets.missing > 0 && project.retailer === "home-depot" && (
                    <button className="button secondary full" onClick={() => safe(() => change(addMissingEverbiltRodBrackets(project)))}>
                      Add missing Everbilt rod brackets
                    </button>
                  )}
                </details>
              )}
              {project.retailer === "home-depot" && (
                <>
                  <TrimSealantPanel key={`trim-sealant-${project.id}`} project={project} onChange={change} />
                  <WoodGluePanel key={`wood-glue-${project.id}-${glueReview?.nonce}`} project={project}
                    jointId={glueReview?.projectId === project.id ? glueReview.jointId : undefined} joints={woodJointDetails} onChange={change}
                    onShow={(marker) => {
                      setGlueFaceMark(marker ? { project, marker } : null);
                      if (marker) {
                        setStage(null);
                        setExplode(false);
                        setMode("select");
                        inspectWorkspace();
                      }
                    }} />
                </>
              )}
              <SuppliesPanel
                project={project}
                onChange={(next) => safe(() => change(next))}
              />
              {supplyPurchases.some((row) => row.isTool) && (
                <SuppliesPanel project={project} kind="tools" onChange={(next) => safe(() => change(next))} />
              )}
              {rows.map((r) => (
                <div className="bom-row" key={r.id} data-stock-material={r.id} tabIndex={-1}>
                  <div>
                    <strong>{materialStockDisplayName(r.id)}</strong>
                    <span>
                      {r.quantity} {purchaseUnitLabel(material(r.id).unit, r.quantity)}{r.onHandStockUnits > 0 && " to buy"}{" "}
                      · {r.pieces} {r.pieces === 1 ? "part" : "parts"}
                      {r.offcuts > 0 && ` · ${r.offcuts} ${r.offcuts === 1 ? "offcut" : "offcuts"}`}
                    </span>
                  </div>
                  {r.onHandStockUnits > 0 && (
                    <small>{r.onHandStockUnits} stock {r.onHandStockUnits === 1 ? "source" : "sources"} on hand</small>
                  )}
                  {r.packCount > 1 && (
                    <small>
                      {r.physicalStockUnits} individual items needed ·{" "}
                      {r.purchasedStockUnits} supplied in {r.quantity} purchase{" "}
                      {r.quantity === 1 ? "unit" : "units"} ·{" "}
                      {r.surplusStockUnits} spare
                    </small>
                  )}
                  {r.oversize > 0 && (
                    <em>{r.oversize} {r.oversize === 1 ? "part exceeds" : "parts exceed"} this stock size</em>
                  )}
                  {r.supplier && (r.quantity > 0 || !r.onHandStockUnits) && (
                    <details className="stock-supplier-details">
                      <summary>Supplier details</summary>
                      <small>Confirm availability with supplier</small>
                      <a href={r.supplier.url} target="_blank" rel="noreferrer">
                        View at {r.supplier.seller} <ExternalLink size={11} />
                      </a>
                    </details>
                  )}
                  {project.retailer === "home-depot" && r.pieces >= 2 && (
                    <StockGroupComparison
                      key={project.id}
                      project={project}
                      source={r.id}
                      inventoryTick={inventoryTick}
                      onRecordSnapshot={(stock) => {
                        setInventoryTarget(stock);
                        setModal("inventory");
                      }}
                      onApplyMixed={(source, candidate) => safe(() => {
                        if (current.current !== source) throw Error("The project changed. Review the updated stock comparison.");
                        change(candidate);
                        notify("Stock lengths updated. The guide includes the new cut order.");
                      })}
                      onReplace={(source, replacement) => safe(() => {
                        change((p) => {
                          if (p !== project) throw Error("The project changed. Review the updated stock comparison.");
                          return previewGroupStockReplacement(p, source, replacement).project;
                        });
                        notify("Stock updated for the compared parts.");
                      })}
                    />
                  )}
                  <SheetLayouts row={r} project={project} />
                  {(sourceIdsByMaterial.get(r.id) ?? []).map((sourceId, index) => (
                    <details className="recorded-source-layout" key={sourceId}>
                      <summary>Recorded cut source {index + 1} · {
                        project.plannedCutSources?.some((plan) => plan.sourceId === sourceId) ? "cuts planned" : "parts and offcuts"
                      }</summary>
                      <CutStockLayout project={project} sourceId={sourceId} inspection={currentCutSources}
                        savedOrder={currentSavedStockOrders.get(sourceId)}
                        onStockOnHand={(onHand) => markStockOnHand(sourceId, onHand)}
                        onCompleteCut={() => completeStockCuts(sourceId)}
                        onReleaseCut={releaseStockCuts}
                        onSelectPart={(id) => {
                          setSelected(id); setSelectedSectionId(null); setSelectionScope("part");
                          setPanel("part"); setStage(null); setMode("select");
                        }} />
                    </details>
                  ))}
                  {r.rolls.length > 0 && (
                    <details className="roll-layout">
                      <summary>{material(r.id).orderRollWidth ? "Foil roll cut layout" : `Roll layout · ${r.rolls.length} rolls`}</summary>
                      <p>
                        {material(r.id).orderRollWidth
                          ? `${material(r.id).orderRollWidth} in wide · ${r.quantity} linear ft for the quote. Confirm supplied lengths and flat cuts, including folds.`
                          : "24 in × 25 ft stock. Feasible shelf layout; snip cuts use zero kerf. Not a global waste optimum."}
                      </p>
                      {r.rolls.map((roll, i) => (
                        <div className="roll-plan" key={i}>
                          <strong>
                            {material(r.id).orderRollWidth ? "Requested length" : `Roll ${i + 1}`} ·{" "}
                            {format(roll.length - roll.usedLength)} uncut tail
                          </strong>
                          <div
                            className="roll-strip"
                            role="img"
                            aria-label={`Roll ${i + 1} cutting layout`}
                          >
                            {roll.placements.map((cut) => (
                              <span
                                key={cut.id}
                                title={`${partLabel(project, cut.id)} · ${cut.name}: ${formatPreciseInches(cut.width)} × ${formatPreciseInches(cut.length)}`}
                                style={{
                                  left: `${(cut.y / roll.length) * 100}%`,
                                  top: `${(cut.x / roll.width) * 100}%`,
                                  width: `${(cut.length / roll.length) * 100}%`,
                                  height: `${(cut.width / roll.width) * 100}%`,
                                }}
                              >
                                {partLabel(project, cut.id)}
                              </span>
                            ))}
                          </div>
                          <ol>
                            {roll.placements.map((cut) => {
                              const folds = material(r.id).orderRollWidth
                                ? foilReturnText(project.pieces.find((piece) => piece.id === cut.id)?.foilReturns) : "";
                              return <li key={cut.id}>
                                {partLabel(project, cut.id)} · {cut.name} ·{" "}
                                {formatPreciseInches(cut.width)} ×{" "}
                                {formatPreciseInches(cut.length)}
                                {folds && ` · Folds ${folds}`}
                              </li>;
                            })}
                          </ol>
                        </div>
                      ))}
                    </details>
                  )}
                  {r.bins.some((bin) => !bin.sourceId) && (
                    <details>
                      <summary>
                        {material(r.id).shape === "tube-envelope"
                          ? `Tube stock estimate · ${r.bins.filter((bin) => !bin.sourceId).length}`
                          : `Cut layout · ${r.bins.filter((bin) => !bin.sourceId).length} boards`}
                      </summary>
                      {r.bins.filter((bin) => !bin.sourceId).map((b, i) => (
                        <div className="cut-board" key={i}>
                          <small>
                            {material(r.id).shape === "tube-envelope" ? "Tube" : "Board"}{" "}
                            {i + 1} · {format(b.remaining)} remaining
                          </small>
                          <div>
                            {b.cuts.map((c) => (
                              <span
                                key={c.id}
                                style={{ flex: c.length }}
                                title={`${c.name} · ${format(c.length)}`}
                              >
                                {format(c.length)}
                              </span>
                            ))}
                            {b.remaining > 0 && (
                              <i style={{ flex: b.remaining }} />
                            )}
                          </div>
                        </div>
                      ))}
                    </details>
                  )}
                  <StockCutSequenceList project={project} row={r} sequences={cutSequences.get(r.id) ?? []}
                    onRecordMany={recordStockUnits}
                    onSaveLoss={saveStockCutLoss} onRecord={recordStockUnit} />
                  <WoodStockKerf project={project} row={r} onApply={applyWoodStockKerf} />
                </div>
              ))}
              <details className="field-section">
                <summary>Project cost estimate</summary>
                <PricingSummary coverage={pricing} />
                {pricedTools.length > 0 && <p className="small-note">
                  {money(pricedTools.reduce((total, row) => total + (row.total ?? 0), 0))} estimated for tools.
                </p>}
              </details>
              <button
                className="button secondary full"
                onClick={() =>
                  download(
                    `${baseName}-shopping.csv`,
                    shoppingCsv(project),
                    "text/csv",
                  )
                }
              >
                <Download size={14} />
                Export shopping list
              </button>
              <button
                className="button secondary full"
                onClick={() => setModal("handoff")}
              >
                <ExternalLink size={14} />
                Prepare {retailerName(project.retailer)} list
              </button>
              <div className="materials-store-actions">
                <button className="text-button" onClick={() => {
                  setInventoryTarget(undefined);
                  setModal("inventory");
                }}>Record store snapshot</button>
                <button className="text-button" onClick={() => setModal("catalog")}>Review product references</button>
              </div>
              </details>}
            </>
          )}
          {returnToPreparation && ["part", "materials", "tools", "checks"].includes(panel) && (
            <button type="button" className="text-button" onClick={() => {
              setReturnToPreparation(false);
              setPanel("prep");
            }}>← Back to build preparation</button>
          )}
          {panel === "step" && !shownProposal && (preparation.length > 0 || hasOpeningLid) && (
            <button type="button" className="button secondary full" onClick={() => setPanel("prep")}>
              Review build preparation
            </button>
          )}
          {panel === "prep" && (
            <BuildPreparationPanel groups={preparation} onOpen={openBuildPreparationItem} onBack={() => setPanel("step")} />
          )}
          {panel === "step" && (!guideReady || shownProposal) && (
            <>
              <div className="panel-intro">
                <Layers3 size={28} />
                <h2>Build guide</h2>
                <p>{shownProposal ? "Apply the proposal to make a guide with cuts, placement and fastening instructions."
                  : "Generate the guide from the parts in your workbench."}</p>
                <button
                  className="button primary full"
                  disabled={shownProposal ? !!shownProposal.blocked : !hasBuildParts}
                  onClick={shownProposal ? () => applyChatProposal() : generateGuide}
                >
                  {shownProposal ? "Apply and generate guide" : "Generate build guide"}
                </button>
              </div>
              <button type="button" className="button secondary full" disabled={!canReviewConnections} onClick={() => openConnectionReview({title:"Connections in this project",memberIds:connectionReview.parts.map((part) => part.pieceId),ownerId:project.id,stageKey:"all-connections"})}>Review connection decisions</button>
              <div className="field-section">
                <h4>Parts in your design</h4>
                {project.pieces.map((x) => (
                  <button
                    key={x.id}
                    className="step-part"
                    data-part-id={x.id}
                    aria-label={`${partLabel(project, x.id)} · ${x.name}`}
                    onClick={() => select(x.id)}
                  >
                    <Box size={14} />
                    <span>
                      {partLabel(project, x.id)} · {x.name}
                    </span>
                    <ChevronRight size={13} />
                  </button>
                ))}
              </div>
            </>
          )}
          {panel === "step" && guideReady && !shownProposal && (
            <>
              <div className="button-row">
                <button type="button" className="button secondary" onClick={() => setBookletOpen(true)}>Read booklet</button>
                <button type="button" className="button secondary" onClick={() => launchTimeline(activeStepId)}>Play this step</button>
              </div>
              <GuidePartLabels project={project} stepId={activeStepId}
                focusedId={activeGuidePart?.row.pieceId} onLocate={locateGuidePart}
                onPrint={(id) => printPartLabels(project, id)} />
              <div className="part-title">
                <h2>{readingGuide.steps.find(({ id }) => id === activeStepId)?.title ?? currentStep.title}</h2>
              </div>
              {[...readingGuide.redirects.values()].includes(activeStepId) && <details className="field-section">
                <summary>Saved instructions for this step</summary>
                {project.steps.filter(({ id }) => readingGuide.redirects.get(id) === activeStepId).map((step) =>
                  <button key={step.id} className="text-button" type="button" onClick={() => setStepId(step.id)}>{step.title}</button>)}
              </details>}
              <StepStockPanel rows={stockByStep.get(activeStepId)} onInspect={openPartStockPlan} onOpenOffcutCuts={openOffcutCutOrder} />
              {currentStep.generated?.kind === "electrical-rough-in-review" &&
                <button type="button" className="button secondary" onClick={() => openRoughIn()}>Review electrical layout</button>}
              {activeStepOrder && <p className="placement-warning" role="status">{activeStepOrder.detail}</p>}
              {liningBackingContent && currentStep.generated?.kind === "assembly-stage" &&
                currentStep.generated.stageKey === "cedar-lining" && (
                  <details className="field-section">
                    <summary>Sauna lining backing</summary>
                    {liningBackingContent}
                  </details>
                )}
              {currentStep.generated?.kind === "wood-fastener-preparation" && (
                <button className="button secondary full" onClick={() => openFasteners(currentStep.generated?.planId ?? null)}>
                  Edit wood-fastener locations
                </button>
              )}
              {currentStep.generated?.kind === "connector-preparation" && <button className="button secondary full" onClick={() => openConnectors(currentStep.generated?.planId ?? null)}>Edit A21Z connector plan</button>}
              {windowFlashingPhaseKinds.some((kind) => kind === currentStep.generated?.kind) &&
                <button className="button secondary full" onClick={() => openOpeningFlashing(currentStep.generated?.planId)}>
                  Open window flashing measurements
                </button>}
              <label className="field">
                Step title
                <input
                  value={currentStep.title}
                  onChange={(e) => {
                    if (e.target.value)
                      change((p) => ({
                        ...p,
                        steps: p.steps.map((s) =>
                          s.id === activeStepId
                            ? { ...s, title: e.target.value.slice(0, 120) }
                            : s,
                        ),
                      }));
                  }}
                />
              </label>
              <label className="field">
                Build instructions
                <textarea
                  rows={7}
                  placeholder="What happens in this step? Add measurements, tools, and things to watch for."
                  value={currentStep.notes}
                  onChange={(e) =>
                    change((p) => ({
                      ...p,
                      steps: p.steps.map((s) =>
                        s.id === activeStepId
                          ? { ...s, notes: e.target.value.slice(0, 5000) }
                          : s,
                      ),
                    }))
                  }
                />
              </label>
              <GuideFastenerSchedule actions={printFastenerSteps.get(activeStepId)} />
              <GuideConnectionSchedule
                project={project}
                stepId={activeStepId}
                coverage={connectionReview}
                onOpenConnections={openConnectionReview}
                onInspectPiece={inspectConnectionPiece}
                onReviewIntent={(intent) => reviewConnectionIntent(intent,scopeForGuideIntent(intent))}
              />
              <button
                className={`button full ${currentStep.complete ? "green" : "primary"}`}
                onClick={() =>
                  change((p) => ({
                    ...p,
                    steps: p.steps.map((s) =>
                      s.id === activeStepId
                        ? { ...s, complete: !s.complete }
                        : s,
                    ),
                  }))
                }
              >
                <CheckCircle2 size={16} />
                {currentStep.complete
                  ? "Completed · mark unfinished"
                  : "Mark step complete"}
              </button>
              <div className="inline">
                <button
                  className="button secondary"
                  disabled={project.steps[0].id === activeStepId}
                  onClick={() => {
                    const i = project.steps.findIndex(
                      (s) => s.id === activeStepId,
                    );
                    change((p) => {
                      const steps = [...p.steps];
                      [steps[i - 1], steps[i]] = [steps[i], steps[i - 1]];
                      return { ...p, steps };
                    });
                  }}
                >
                  <ArrowLeft size={13} />
                  Earlier
                </button>
                <button
                  className="button secondary"
                  disabled={project.steps.at(-1)!.id === activeStepId}
                  onClick={() => {
                    const i = project.steps.findIndex(
                      (s) => s.id === activeStepId,
                    );
                    change((p) => {
                      const steps = [...p.steps];
                      [steps[i + 1], steps[i]] = [steps[i], steps[i + 1]];
                      return { ...p, steps };
                    });
                  }}
                >
                  Later
                  <ArrowRight size={13} />
                </button>
              </div>
              <button
                className="text-button"
                onClick={() => {
                  setGuidePartFocus(null);
                  setStage(
                    project.steps.findIndex((s) => s.id === activeStepId),
                  );
                }}
              >
                <Eye size={14} />
                Show build through this step
              </button>
              <div className="field-section">
                <h4>Parts in this step</h4>
                {project.pieces
                  .filter((x) => x.stepId === activeStepId)
                  .map((x) => (
                    <button
                      className="step-part"
                      data-part-id={x.id}
                      aria-label={`${partLabel(project, x.id)} · ${x.name}`}
                      key={x.id}
                      onClick={() => {
                        setSelectionScope("part");
                        setSelectedSectionId(null);
                        setSelected(x.id);
                        setPanel("part");
                      }}
                    >
                      <Box size={14} />
                      <span>
                        {partLabel(project, x.id)} · {x.name}
                      </span>
                      <ChevronRight size={13} />
                    </button>
                  ))}
              </div>
              {project.history.some((h) => h.stepId === activeStepId) && (
                <div className="field-section">
                  <h4>Recorded operations</h4>
                  {project.history
                    .filter((h) => h.stepId === activeStepId)
                    .slice(-30)
                    .map((h) => (
                      <p key={h.id}>{h.offcutCut?.releasedAt && <strong>Released · </strong>}{h.message}</p>
                    ))}
                </div>
              )}
              {project.steps.length > 1 && (
                <button
                  className="button danger full"
                  onClick={() => {
                    const target = project.steps.find(
                      (s) => s.id !== activeStepId,
                    )!.id;
                    change((p) => ({
                      ...p,
                      steps: p.steps.filter((s) => s.id !== activeStepId),
                      pieces: p.pieces.map((x) =>
                        x.stepId === activeStepId
                          ? { ...x, stepId: target }
                          : x,
                      ),
                      history: p.history.map((h) =>
                        h.stepId === activeStepId
                          ? { ...h, stepId: target }
                          : h,
                      ),
                      joints: p.joints.map((j) =>
                        j.stepId === activeStepId
                          ? { ...j, stepId: target }
                          : j,
                      ),
                    }));
                    setStepId(target);
                    setStage(null);
                    notify(
                      "Step removed. Its parts and connections were moved to the first remaining step.",
                    );
                  }}
                >
                  <Trash2 size={14} />
                  Remove step
                </button>
              )}
            </>
          )}
        </div>
        <div className="inspector-footer">
          <Leaf size={16} />
          <span>
            Plan thoughtfully.
            <br />
            <strong>Build something good.</strong>
          </span>
        </div>
      </aside>
      <footer className="statusbar">
        <span>
          <span className="green-dot" />
          {project.pieces.filter((p) => !p.offcut).length} parts <b>·</b>{" "}
          <ConnectionSummary coverage={connectionReview} onReview={() => openConnectionReview({title:"Connections in this project",memberIds:connectionReview.parts.map((part) => part.pieceId),ownerId:project.id,stageKey:"all-connections"})} /> <b>·</b>{" "}
          {project.pieces.filter((p) => p.offcut).length} offcuts
        </span>
        <span>Concept workspace · engineering review required</span>
        <button onClick={() => setModal("help")}>
          Made for the making <ArrowRight size={12} />
        </button>
      </footer>
      {!modal && !toast?.aboveWorkflow && notification}
      {bookletPrint && <PrintableBuildBooklet project={bookletPrint} />}
      <BuildBooklet key={project.id} project={project} open={!!bookletOpen && guideReady} onClose={() => setBookletOpen(false)}
        cutListStepId={shelfCutListStepId} startAtCutList={bookletOpen === "cut-list"}
        stepId={activeStepId} stockByStep={stockByStep} coverage={connectionReview} fieldChecks={binShelfGuideLines(project, findings)} toolsByStep={printToolsByStep}
        onShowStep={showGuideStep} onLocatePart={(row) => { setBookletOpen(false); setDetailsOpen(true); setFocusWorkspace(false); setPanel("step"); locateGuidePart(row); }}
        onToggleComplete={(id) => safe(() => change((live) => ({
          ...live, steps: live.steps.map((step) => step.id === id ? { ...step, complete: !step.complete } : step),
        })))}
        onPlayStep={(id, partId) => launchTimeline(id, true, partId)} onInspectStock={(id) => { setBookletOpen(false); openPartStockPlan(id); }} onPrint={() => window.print()} />
      {designTestsOpen && <DesignTests key={project.id} project={project} selection={selected}
        onKeepSettings={(settings) => change((live) => ({ ...live, designTestSettings: settings }))}
        onClose={() => setDesignTestsOpen(false)} onTimeline={() => { setDesignTestsOpen(false); launchTimeline(); }} />}
      <BuildTimeline project={exportGuide} coverage={connectionReview} open={!!timelineLaunch} onClose={() => {
        if (timelineLaunch?.returnToBooklet) setBookletOpen(true);
        setTimelineLaunch(null);
      }} initialStepId={timelineLaunch?.stepId} initialPartId={timelineLaunch?.partId} />
      <dialog ref={exportWindow} id="workshop-export" className="modal export-dropdown" aria-labelledby="workshop-export-title"
        popover={nativePopover ? "auto" : undefined} open={!nativePopover && exportOpen ? true : undefined}
        onToggle={(event) => setExportOpen(event.newState === "open")}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (!nativePopover && event.key === "Escape") closeExport(true);
        }}>
        <button className="modal-close icon-button" type="button" aria-label="Close dialog" onClick={() => closeExport(true)}><X size={18} /></button>
        <h2 id="workshop-export-title">Export project</h2>
        {guideExport.error && (
          <p className="form-error" role="alert">
            {guideExport.error} JSON and shopping exports remain
            available.
          </p>
        )}
        {[
          {
            title: "Editable project",
            description:
              `${connectorDraftDirty ? "Save the connector draft to include its edits; this export contains the current project. " : ""}JSON · reopen in Yardwork`,
            icon: Box,
            action: () =>
              download(
                `${baseName}.json`,
                JSON.stringify(project, null, 2),
                "application/json",
              ),
          },
          {
            title: "Shopping list",
            description:
              "CSV · quantities and product links",
            icon: ClipboardList,
            action: () =>
              download(
                `${baseName}-shopping.csv`,
                shoppingCsv(project),
                "text/csv",
              ),
          },
          ...(rectangularCutList?.count ? [{
            title: "Rectangular cut list",
            description: "Importable CSV · " + rectangularCutList.count + " board and sheet blanks" +
              (rectangularCutList.skipped ? " · " + rectangularCutList.skipped + " active parts outside this format" : ""),
            icon: ClipboardList,
            action: () => download(`${baseName}-cut-list.csv`, rectangularCutList.text, "text/csv"),
          }] : []),
          ...(snapshotExport ? [{
            title: "Store snapshots",
            description: `JSON · ${snapshotExport.count} observations at the selected Home Depot store${snapshotExport.excluded ? ` · ${snapshotExport.excluded} unusable observations excluded` : ""}`,
            icon: Download,
            action: () => download(`${baseName}-store-snapshots.json`, snapshotExport.text, "application/json"),
          }] : []),
          {
            title: `Prepare ${retailerName(project.retailer)} list`,
            description:
              "Shopping checklist and product matches",
            icon: ExternalLink,
            action: () => setModal("handoff"),
          },
          {
            title: "Print / save booklet as PDF",
            description: "Illustrated assembly steps and parts list",
            icon: BookOpen,
            action: () => {
              closeExport(true);
              setBookletPrint(exportGuide);
            },
          },
          {
            title: "Build guide",
            description:
              "Markdown · steps and part sizes",
            icon: Layers3,
            action: () =>
              download(
                `${baseName}-guide.md`,
                guideMarkdown(exportGuide, { workshopOrder: true }) +
                  toolGuideMarkdown(exportGuide, Date.now(), ownedTools) +
                  sheetPlansMarkdown(printStockRows, exportGuide) +
                  recordedSourceMarkdown,
                "text/markdown",
              ),
          },
          {
            title: "Print technical report",
            description: "Detailed checks, measurements, and schedules",
            icon: Download,
            action: () => {
              closeExport(true);
              setTimeout(() => window.print(), 100);
            },
          },
          ...(exportGuide.pieces.some((piece) => !piece.offcut) && !guideExport.error ? [{
            title: "Print part labels",
            description: "Cut-out tags with part IDs, dimensions, and build steps",
            icon: Download,
            action: () => {
              closeExport(true);
              printPartLabels(exportGuide);
            },
          }] : []),
          ...(project.attachmentPlans.length
            ? [
                {
                  title: "Shelf support schedule CSV",
                  description:
                    "CSV · shelf support positions and measurements",
                  icon: Ruler,
                  action: () =>
                    download(
                      `${baseName}-shelf-supports.csv`,
                      attachmentScheduleCsv(project),
                      "text/csv",
                    ),
                },
              ]
            : []),
          ...(connectionReview.parts.length || connectionReview.intents.length ? [{
            title: "Connection review CSV",
            description: "CSV · parts and connection status",
            icon: ClipboardList,
            action: () => download(`${baseName}-connection-review.csv`, connectionCoverageCsv(project, connectionReview), "text/csv"),
          }] : []),
          ...(project.fastenerPlans.length ? [{
            title: "Wood-fastener schedule CSV",
            description: "CSV · screw positions and paths",
            icon: Ruler,
            action: () => download(`${baseName}-wood-fasteners.csv`, fastenerScheduleCsv(project), "text/csv"),
          }] : []),
          ...(project.connectorPlans.length ? [{
            title: "Connector wood-entry CSV",
            description: "CSV · connector screw and nail positions",
            icon: Ruler,
            action: () => download(`${baseName}-connectors.csv`, connectorScheduleCsv(project), "text/csv"),
          }] : []),
          ...(project.lidHingePlans.length || project.hingeStockSources.length ? [{
            title: "Measured hinge schedule CSV",
            description: "CSV · hinge cuts and mount points",
            icon: Ruler,
            action: () => download(`${baseName}-hinges.csv`, hingeScheduleCsv(project), "text/csv"),
          }] : []),
        ].map((item) => (
          <button
            className="export-choice"
            disabled={
              !!guideExport.error &&
              ["Build guide", "Print / save booklet as PDF", "Print technical report"].includes(
                item.title,
              )
            }
            key={item.title}
            onClick={item.action}
          >
            <item.icon size={22} />
            <div>
              <strong>{item.title}</strong>
              <small>{item.description}</small>
            </div>
            <ArrowUpFromLine size={16} />
          </button>
        ))}
      </dialog>
      {modal && (
        <dialog
          className={[
            "modal-backdrop",
            modal === "place-material" ? "workshop-placement-backdrop" : "",
            modal === "plumbing-rough-in" ? "placement-backdrop plumbing-rough-in-backdrop" : "",
            ["place-material", "board-cut-list", "panel-offcut", "floor-register", "round-duct", "round-duct-elbow", "hvac-layout"].includes(modal) ? "placement-backdrop" : "",
            modal === "place-material" || modal === "panel-offcut" ? "material-placement-backdrop" : "",
          ].filter(Boolean).join(" ")}
          ref={workshopWindow}
          aria-labelledby="modal-title"
          onCancel={(event) => { event.preventDefault(); setModal(null); }}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setModal(null);
          }}
        >
          <section
            key={modal}
            className={`modal ${modal === "assistant" || modal === "drawer-cabinet" || modal === "drawer-balance" || modal === "cabinet-doors" || modal === "wall-drywall" || modal === "wall-siding" || modal === "scribe-filler" || modal === "cabinet-backing" || modal === "furniture-brace" || modal === "door-casing" || modal === "trim-kits" || modal === "door-hardware" || modal === "floor-door-stop" || modal === "casing-seal" || modal === "drawing" || modal === "doorway" || modal === "wall-water" || modal === "water-fitting" || modal === "water-stop" || modal === "sink-drain" || modal === "bottom-plate-seal" || modal === "rim-air-seal" || modal === "roof-valley" || modal === "roof-vent-flashing" || modal === "subfloor-support" || modal === "water-pressure" || modal === "water-support" || (modal === "import" && (importKind === "drawing" || importKind === "cut-list")) || modal === "cut" || modal === "part-stock" || modal === "offcut-reuse" || modal === "offcut-release" || modal === "handoff" || modal === "studies" ? "wide" : ""} ${modal === "project-ideas" ? "project-ideas-modal" : ""}`}
            data-material-placement={modal === "place-material" || modal === "panel-offcut" || undefined}
          >
            <button
              className="modal-close icon-button"
              aria-label="Close dialog"
              onClick={() => setModal(null)}
            >
              <X size={20} />
            </button>
            {modal === "place-material" && pendingMaterial?.projectId === project.id && (
              <MaterialPlacement key={pendingMaterial.dimension?.id ?? pendingMaterial.group.id}
                group={pendingMaterial.group} project={project} inspection={currentCutSources}
                position={pendingMaterial.position} finishedLength={pendingMaterial.finishedLength} measuredLength={pendingMaterial.measuredLength}
                offcutId={pendingMaterial.offcutId} initialQuantity={pendingMaterial.quantity} initialStock={pendingMaterial.stock}
                dimensionSource={pendingMaterial.dimension && {
                  ...pendingMaterial.dimension,
                  groups: dimensionLumberGroups,
                  onGroupChange: (groupId) => safe(() => openDimensionStock(pendingMaterial.dimension!.id, groupId, pendingMaterial.quantity)),
                }} onPreview={previewMaterial} onPlace={(id, placement, orientation) => safe(() => {
                  const stockName = materialPlacementName(pendingMaterial.group, id);
                  const source = pendingMaterial.dimension;
                  if (source) {
                    const fresh = workspaceDimensionForCut(current.current, source.id);
                    const moved = orientation === "along-mark" && (["a", "b"] as const).some((end) =>
                      source[end].some((value, axis) => Math.abs(value - fresh[end][axis]) > 1e-6));
                    if (moved || Math.abs(fresh.length - source.length) > 1e-6)
                      throw Error("The saved dimension changed. Open the cut preview again.");
                  }
                  const name = source ? `${stockName} · ${source.name}`.slice(0, 120) : stockName;
                  add(id, name, pendingMaterial.position, placement, orientation);
                })} />
            )}
            {(modal === "start-measured-shelf" || modal === "shelf-dimensions") && (
              <MeasuredShelfForm initial={modal === "shelf-dimensions" ? measuredShelf : undefined} onPreview={previewMeasuredShelf} />
            )}
            {modal === "drawer-cabinet" && drawerCabinet?.projectId === project.id && (
              <DrawerCabinetPanel project={project} request={drawerCabinet.request} onApply={(candidate, source, planId) => {
                const planBeforeSave = candidate.motionPlans?.find(({ id }) => id === planId);
                if (!planBeforeSave) throw Error("The cabinet is missing its drawer movement plan.");
                const next = change((live) => {
                  if (live !== source) throw Error("The workspace changed. Preview the cabinet again.");
                  return candidate;
                });
                const plan = next.motionPlans!.find(({ id }) => id === planId)!;
                const result = runMotionTest(next, plan);
                setStage(null);
                setExplode(false);
                setMode("select");
                setSelected(null);
                setSelectedSectionId(null);
                setView((view) => ({ preset: "iso", nonce: view.nonce + 1 }));
                setModal(null);
                setPanel("motion");
                setMotionTestSelection({ project: next, plan, result });
                setMotionPreview(result.review ? { project: next, value: result.review.preview(0) } : null);
                notify("Cabinet and drawer added as editable parts.");
              }} />
            )}
            {modal === "casing-seal" && <CasingSealPanel project={project} initialSection={selectedSectionId}
              onChange={(candidate, source) => {
                if (current.current !== source) throw Error("The project changed. Preview the finish seal again.");
                change(candidate);
                setModal(null);
                notify("Casing finish plan updated.");
              }} />}
            {modal === "cabinet-doors" && <CabinetDoorsPanel project={project}
              key={cabinetPullEdit?.sectionId ?? "new-cabinet-doors"}
              section={project.sections.find(({ id }) => id === cabinetPullEdit?.sectionId)}
              pullInset={cabinetPullEdit?.inset} suggestion={suggestedCabinetDoors} onApply={(candidate, source, planId) => {
              if (current.current !== source) throw Error("The project changed. Preview the cabinet doors again.");
              const next = change(candidate);
              const plan = next.motionPlans?.find(({ id }) => id === planId);
              setStage(null);
              setExplode(false);
              setMode("select");
              setSelected(null);
              setSelectedSectionId(null);
              setModal(null);
              if (plan) {
                const result = runMotionTest(next, plan);
                setPanel("motion");
                setMotionTestSelection({ project: next, plan, result });
                setMotionPreview(result.review ? { project: next, value: result.review.preview(0) } : null);
              }
              notify(cabinetPullEdit
                ? "Cabinet pull positions updated in the build guide."
                : "Cabinet doors added. Hinge marks and movement tests are in the build guide.");
            }} />}
            {modal === "drawer-balance" && <DrawerBalancePanel project={project} initialSection={activeDrawerBalance}
              onSave={(next, source) => safe(() => {
                if (current.current !== source) throw Error("The cabinet changed. Preview drawer balance again.");
                change(next);
                setModal(null);
                notify("Drawer balance saved to the build guide.");
              })} />}
            {modal === "floor-door-stop" && <DoorFloorStopPanel project={project}
              initialWall={(() => {
                const selected = project.sections.find(({ id }) => id === selectedSectionId);
                return selected?.doorFloorStop?.wallId ?? selected?.doorCasing?.wallId ?? selected?.wallDrywall?.wallId ?? selectedSectionId;
              })()}
              onChange={(candidate, source, wallId, removed) => {
                if (current.current !== source) throw Error("The project changed. Preview the floor stop again.");
                const next = change(candidate);
                const plan = next.motionPlans?.find(({ mechanism }) => mechanism.kind === "hinge" && mechanism.doorway?.sectionId === wallId);
                setSelectedSectionId(wallId);
                setSelected(null);
                setMode("select");
                setStage(null);
                setExplode(false);
                setModal(null);
                if (plan) {
                  const result = runMotionTest(next, plan);
                  setPanel("motion");
                  setMotionTestSelection({ project: next, plan, result });
                  setMotionPreview(result.review ? { project: next, value: result.review.preview(0) } : null);
                }
                notify(removed ? "Floor stop removed." : "Floor stop saved. Placement marks are in the build guide.");
              }} />}
            {modal === "door-hardware" && <DoorHardwarePanel project={project}
              initialWall={project.sections.find(({ id }) => id === selectedSectionId)?.doorCasing?.wallId ?? selectedSectionId}
              onApply={(draft, source) => {
                if (current.current !== source) throw Error("The project changed. Preview the hardware again.");
                const next = change(draft.project);
                const plan = next.motionPlans?.find(({ id }) => id === draft.swing.plan.id) ?? draft.swing.plan;
                const result = runMotionTest(next, plan, plan.testSetup);
                setSelectedSectionId(draft.wall.id);
                setSelected(null);
                setMode("select");
                setStage(null);
                setExplode(false);
                setModal(null);
                setPanel("motion");
                setMotionTestSelection({ project: next, plan, setup: plan.testSetup, result });
                setMotionPreview(result.review ? { project: next, value: result.review.preview(0) } : null);
                notify("Door hardware and swing updated.");
              }} />}
            {modal === "door-casing" && <DoorCasingPanel project={project}
              initialWall={project.sections.find(({ id }) => id === selectedSectionId)?.doorCasing?.wallId ?? selectedSectionId}
              onApply={(candidate, source, sectionId) => {
                if (current.current !== source) throw Error("The project changed. Preview the casing again.");
                change(candidate);
                setSelectedSectionId(sectionId);
                setSelected(null);
                setSelectionScope("section");
                setStage(null);
                setExplode(false);
                setMode("select");
                setModal(null);
                notify("Casing added. Review the miter cuts and door swing in the build guide.");
              }} />}
            {modal === "trim-kits" && <TrimKitsPanel project={project}
              selectedParts={selectedForChat} selectedSection={selectedSectionId}
              onDoorCasing={project.sections.some(({ generator }) => generator?.doorUnit) ? () => setModal("door-casing") : undefined}
              onInspect={(sectionId) => {
                setSelectedSectionId(sectionId);
                setSelected(null);
                setSelectionScope("section");
                setStage(null);
                setExplode(false);
                setMode("select");
                setModal(null);
                setPanel("sections");
              }}
              onApply={(candidate, source, sectionId) => {
                if (current.current !== source) throw Error("The project changed. Preview the trim again.");
                change(generateBuildGuide(candidate));
                setSelectedSectionId(sectionId);
                setSelected(null);
                setSelectionScope("section");
                setStage(null);
                setExplode(false);
                setMode("select");
                setModal(null);
                notify("Trim kit added to the model, materials list and build guide.");
              }} />}
            {modal === "scribe-filler" && <ScribeFillerPanel project={project} initialPanelId={initialScribePanel}
              onApply={(candidate, source, partId) => {
                if (current.current !== source) throw Error("The project changed. Preview the filler again.");
                change(candidate);
                setSelected(partId);
                setSelectedSectionId(null);
                setSelectionScope("part");
                setMode("select");
                setStage(null);
                setExplode(false);
                setModal(null);
                setPanel("part");
                notify("Filler added. Its cut marks are in the build guide.");
              }} />}
            {modal === "cabinet-backing" && <CabinetBackingPanel project={project} wallId={backingFocus?.wallId ?? selectedSectionId}
              height={backingHeight} activePlanId={backingFocus?.planId}
              onApply={(draft) => {
                if (current.current !== draft.source) throw Error("The project changed. Preview the mounting points again.");
                change(draft.project);
                setMode("select");
                setStage(null);
                setExplode(false);
                if (draft.blocks.length) {
                  setSelected(draft.blocks[0].block.id);
                  setSelectedSectionId(null);
                  setSelectionScope("part");
                  setPanel("part");
                }
                setModal(null);
                notify("Mounting plan saved. The labeled marks and cuts are in the build guide.");
              }}
              onRemove={(id) => change({ ...project, cabinetBacking: project.cabinetBacking?.filter((row) => row.id !== id), guideFingerprint: null })}
              onSaveScrews={(candidate, source) => {
                if (current.current !== source) throw Error("The project changed. Compare the screw measurements again.");
                change(candidate);
                notify("Screw check saved in the build guide.");
              }}
              onClearScrews={(id) => change({ ...project, guideFingerprint: null,
                cabinetBacking: project.cabinetBacking?.map((row) => row.id === id ? { ...row, fastening: undefined } : row) })} />}
            {modal === "furniture-brace" && <FurnitureBracePanel project={project} {...braceStart}
              onApply={(candidate, source, partId) => {
                if (current.current !== source) throw Error("The project changed. Preview the brace again.");
                change(candidate);
                setSelected(partId);
                setSelectedSectionId(null);
                setSelectionScope("part");
                setMode("select");
                setStage(null);
                setExplode(false);
                setModal(null);
                setPanel("part");
                notify("Brace added. Review both ends before planning the fasteners.");
              }} />}
            {modal === "wall-siding" && <WallSidingPanel project={project} initialWall={selectedSectionId}
              onBrowse={() => setModal("catalog")}
              onApply={(wall, plan) => safe(() => {
                change((live) => ({ ...live, guideFingerprint: null,
                  sections: live.sections.map((section) => section.id === wall.id ? { ...section, wallSiding: plan } : section),
                }));
                setModal(null);
                setSelectedSectionId(wall.id);
                notify("Siding plan saved.");
              })} />}
            {modal === "wall-drywall" && <WallDrywallPanel project={project} initialWall={selectedSectionId}
              onBrowse={() => setModal("catalog")}
              start={askedDrywall?.projectId === project.id ? askedDrywall.request : undefined}
              onApply={(candidate, source, sectionId) => {
                if (current.current !== source) throw Error("The project changed. Preview the drywall again.");
                change(candidate);
                setSelectedSectionId(sectionId);
                setSelected(null);
                setSelectionScope("section");
                setStage(null);
                setExplode(false);
                setMode("select");
                setModal(null);
                notify("Drywall plan saved. Review the cuts and screw locations in the build guide.");
              }} />}
            {modal === "doorway" && <DoorwayPanel project={project} initialSectionId={selectedSectionId} onApply={(draft) => safe(() => {
              if (current.current !== project) throw Error("The project changed. Preview the doorway again.");
              const next = change(draft.impact.candidate);
              const plan = next.motionPlans?.find(({ id }) => id === draft.plan?.id);
              setSelectedSectionId(draft.section.id);
              setSelected(null);
              setSelectionScope("section");
              setStage(null);
              setExplode(false);
              setMode("select");
              setModal(null);
              if (plan) {
                const result = runMotionTest(next, plan, plan.testSetup);
                setPanel("motion");
                setMotionTestSelection({ project: next, plan, setup: plan.testSetup, result });
                setMotionPreview(result.review ? { project: next, value: result.review.preview(0) } : null);
              } else setPanel("sections");
              notify(plan ? "Doorway and swing saved. Review the opening before building." : "Doorway framing saved. Review the cuts and build guide.");
            })} />}
            {modal === "wall-water" && <WallWaterPanel project={project} initialWall={selectedSectionId} initialRun={waterRunTarget}
              onApply={(draft) => safe(() => {
                if (current.current !== project) throw Error("The workspace changed. Preview the water line again.");
                change(draft.project);
                setStage(null);
                setExplode(false);
                setMode("select");
                setSelected(draft.run.pipeId);
                setSelectedSectionId(null);
                setSelectionScope("part");
                setPanel("part");
                setModal(null);
                notify("Water line added with its bores, shields and cut length.");
              })}
              onRemove={(run) => safe(() => {
                change((live) => removeWaterRun(live, run));
                setSelected(null);
                setStage(null);
                setPanel("sections");
                setModal(null);
                notify("Planned water line removed.");
              })} />}
            {modal === "water-fitting" && <WaterFittingPanel project={project} initialFitting={waterFittingTarget} startWithTee={waterFittingTee}
              onApply={(draft) => safe(() => {
                if (current.current !== project) throw Error("The workspace changed. Preview the connection again.");
                change(draft.project);
                setStage(null);
                setExplode(false);
                setMode("select");
                setSelected(draft.fitting.pieceId);
                setSelectedSectionId(null);
                setSelectionScope("part");
                setPanel("part");
                setModal(null);
                notify("PEX connection and pipe cuts updated.");
              })}
              onRemove={(fitting) => safe(() => {
                change((live) => removeWaterFitting(live, fitting));
                setSelected(null);
                setStage(null);
                setPanel("sections");
                setModal(null);
                notify("Fitting removed. The pipe cuts stay in the plan.");
              })} />}
            {modal === "subfloor-support" && <SubfloorPanel project={project} initialId={subfloorTarget} initialJoistSeat={subfloorSeatTarget}
              initialJoistRestraint={subfloorRestraintTarget} initialJoistDesign={subfloorDesignTarget}
              onShow={showSubfloor} onShowJoint={(id, key) => showSubfloor(id, "joint", undefined, key)} onPreviewBlock={(fit) => {
                showSubfloor(fit.panelId);
                setSubfloorBlockDraft({ project, fit });
                setView((previous) => ({ preset: "iso", nonce: previous.nonce + 1 }));
              }} onTrack={(id, enabled) => safe(() => {
                change((live) => trackSubfloorPanel(live, id, enabled));
                notify(enabled ? "Subfloor check saved to the project and guide." : "Subfloor check removed from the guide.");
              })} onAdhesive={(id, signature) => safe(() => {
                change((live) => saveSubfloorAdhesive(live, id, signature));
                notify(signature ? "Subfloor adhesive plan saved." : "Subfloor adhesive plan removed.");
              })} onShowFastening={showSubfloor} onFastening={(id, plan) => safe(() => {
                change((live) => saveSubfloorFastening(live, id, plan));
                notify(plan ? "Subfloor fastener plan saved." : "Subfloor fastener plan removed.");
              })} onInspectJoistSupport={(id) => { setModal(null); inspectStock(id); }}
              onJoistRestraint={(panelId, key, input) => safe(() => {
                change((live) => {
                  const reviews = subfloorJoistReviews(live, undefined, floorReviewPanels(live));
                  const row = floorJoistRestraintChecks(live, reviews).get(panelId)?.find((end) => end.key === key);
                  if (!row) throw Error("This joist end changed. Open the restraint review again.");
                  return saveFloorJoistRestraint(live, row, input);
                });
                notify(input ? "Joist restraint detail saved." : "Joist restraint detail removed.");
              })}
              onJoistSeat={(panelId, key, input) => safe(() => {
                change((live) => {
                  const reviews = subfloorJoistReviews(live);
                  const review = reviews.find((row) => row.panelId === panelId);
                  if (!review) throw Error("The saved subfloor review changed. Open the joist seat again.");
                  return saveFloorJoistSeatEvidence(live, review, key, input, floorJoistSeatConflicts(reviews));
                });
                notify(input ? "Joist bearing limits saved." : "Joist bearing limits removed.");
              })}
              onJoistUplift={(panelId, key, input) => safe(() => {
                change((live) => {
                  const reviews = subfloorJoistReviews(live);
                  const review = reviews.find((row) => row.panelId === panelId);
                  if (!review?.load) throw Error("The saved floor load case changed. Open the joist seat again.");
                  const tie = review.rows.flatMap(({ uplift }) => uplift ?? []).find((row) => row.key === key);
                  if (input && tie && floorJoistSeatConflicts(reviews).has(floorJoistCaseMemberKey(floorServiceCaseKey(review.load), tie.joistId)))
                    throw Error("Reconcile the tributary widths before recording a tie for this joist load case.");
                  return saveFloorJoistUplift(live, review, key, input);
                });
                notify(input ? "Joist uplift tie saved." : "Joist uplift tie removed.");
              })}
              onJoistDesign={(panelId, joistId, input) => safe(() => {
                change((live) => {
                  const reviews = subfloorJoistReviews(live);
                  const review = reviews.find((row) => row.panelId === panelId);
                  if (!review) throw Error("The saved floor load case changed. Open the joist design review again.");
                  return saveFloorJoistDesign(live, review, joistId, input, floorJoistSeatConflicts(reviews));
                });
                notify(input ? "Joist design values saved." : "Joist design values removed.");
              })}
              onShowJoists={(id, preview) => showSubfloor(id, "joists", preview)} onJoists={(id, selection) => safe(() => {
                change((live) => saveSubfloorJoists(live, id, selection));
                notify(selection?.load ? "Joist loads saved." : selection?.load === null ? "Joist loads removed."
                  : selection ? "Joist check saved." : "Joist check removed.");
              })} />}
            {modal === "floor-register" && <FloorRegisterPanel key={project.id} project={project} panelId={selected ?? undefined}
              initialId={shownFloorRegister?.projectId === project.id ? shownFloorRegister.id : undefined}
              onPreview={setFloorRegisterDraft}
              onSave={(input, id, useReferenceBoot) => safe(() => {
                const next = change((live) => saveFloorRegister(live, input, id, useReferenceBoot));
                const saved = next.floorRegisterPlans?.at(-1);
                if (saved) setShownFloorRegister({ projectId: project.id, id: saved.id });
                setModal(null);
                notify("Floor register opening and seal plan saved.");
              })}
              onRemove={(id) => safe(() => {
                change((live) => removeFloorRegister(live, id));
                setFloorRegisterDraft(undefined);
                if (shownFloorRegister?.id === id) setShownFloorRegister(undefined);
              })}
              onCutout={(id, dimensions) => safe(() => {
                change((live) => recordFloorRegisterCutout(live, id, activeStepId, dimensions));
                setLibrary("cuts");
                setModal(null);
                notify("Measured register cutout added to the Cut pool.");
              })}
              onShow={(id) => {
                setShownFloorRegister({ projectId: project.id, id });
                setStage(null); setExplode(false); setPanel("checks"); setModal(null);
              }} />}
            {modal === "hvac-layout" && <HvacLayoutPanel key={project.id} project={project} measurement={measurement.a}
              onFocus={(partId) => setSelected(partId ?? null)}
              onPreview={(records, focus) => setHvacPreview(records && { source: project, records, focus })}
              onApply={(source, layout, note) => safe(() => {
                change((live) => {
                  if (live !== source) throw Error("The project changed. Preview the HVAC layout again.");
                  return applyHvacLayout(live, layout, note);
                });
                setShownHvac({ projectId: project.id });
                setModal(null);
                notify("HVAC duct layout saved.");
              })} />}
            {modal === "round-duct" && <RoundDuctPanel key={project.id} project={project} measurement={measurement}
              initialId={shownRoundDuct?.projectId === project.id ? shownRoundDuct.id : undefined}
              onPreview={setRoundDuctDraft}
              onSave={(input, id) => safe(() => {
                const next = change((live) => saveRoundDuct(live, input, id));
                const run = next.roundDuctRuns?.at(-1);
                if (run) setShownRoundDuct({ projectId: project.id, id: run.id });
                setModal(null);
                notify(hasReviewedRoundDuctStock(input) ? "Duct run and cut list saved." : "Measured duct run saved.");
              })}
              onRemove={(id) => safe(() => {
                change((live) => removeRoundDuct(live, id));
                if (shownRoundDuct?.id === id) setShownRoundDuct(undefined);
              })}
              onShow={(id) => {
                setShownRoundDuct({ projectId: project.id, id });
                setStage(null); setExplode(false); setPanel("checks"); setModal(null);
              }} />}
            {modal === "round-duct-elbow" && <RoundDuctElbowPanel key={project.id} project={project}
              onPreview={setDuctElbowDraft}
              onSave={(input, id) => safe(() => {
                const next = change((live) => saveRoundDuctElbow(live, input, id));
                const elbow = next.roundDuctElbows?.at(-1);
                if (elbow) setShownDuctElbow({ projectId: project.id, id: elbow.id });
                setShownRoundDuct(undefined);
                setModal(null);
                notify("Measured elbow saved. Review both connections in the build guide.");
              })}
              onRemove={(id) => safe(() => {
                change((live) => ({ ...live, guideFingerprint: null,
                  roundDuctElbows: live.roundDuctElbows?.filter((elbow) => elbow.id !== id),
                }));
                if (shownDuctElbow?.id === id) setShownDuctElbow(undefined);
              })} />}
            {modal === "round-duct-seal" && <RoundDuctSealPanel key={project.id} project={project}
              onSave={(input) => safe(() => {
                change((live) => saveRoundDuctSeal(live, input));
                setModal(null);
                notify("Duct sealant estimate added to the build guide.");
              })} />}
            {modal === "roof-vent-flashing" && <RoofVentFlashingPanel key={project.id} project={project}
              initialId={shownRoofVent?.projectId === project.id ? shownRoofVent.id : undefined}
              measuredPoint={measurement.a}
              onSave={(input, id) => safe(() => {
                change((live) => saveRoofVentFlashing(live, input, id));
                notify("Vent flashing saved. The opening layout is in the build guide.");
              })}
              onRemove={(id) => safe(() => change((live) => removeRoofVentFlashing(live, id)))}
              onShow={(id) => {
                setShownRoofVent({ projectId: project.id, id });
                setPanel("checks");
                setStage(null);
                setExplode(false);
                setLidMotionPreview(null);
                setMotionPreview(null);
                setSectionMotionPreview(null);
                setModal(null);
                inspectWorkspace();
              }} />}
            {modal === "roof-valley" && <RoofValleyPanel key={project.id} project={project}
              initialId={shownRoofValley?.projectId === project.id ? shownRoofValley.id : undefined}
              onSave={(input) => safe(() => {
                change((live) => saveRoofValley(live, input));
                notify("Valley lining plan saved. The cuts are in the build guide.");
              })}
              onRemove={(id) => safe(() => change((live) => removeRoofValley(live, id)))}
              onShow={(id) => {
                setShownRoofValley({ projectId: project.id, id });
                setPanel("checks");
                setStage(null);
                setExplode(false);
                setLidMotionPreview(null);
                setMotionPreview(null);
                setSectionMotionPreview(null);
                setModal(null);
                inspectWorkspace();
              }} />}
            {modal === "rim-air-seal" && <RimAirSealPanel key={project.id} project={project}
              initialSectionId={rimSealTarget?.sectionId ?? selectedSectionId ?? undefined} initialSide={rimSealTarget?.side}
              onSave={(input) => safe(() => {
                change((live) => saveRimAirSeal(live, input));
                notify("Rim air seal saved. The foam cuts are in the build guide.");
              })}
              onRemove={(target) => safe(() => change((live) => removeRimAirSeal(live, target)))}
              onRecord={(source, label, scraps) => {
                change((live) => recordRimFoamCuts(live, source, label, scraps));
                notify(scraps.length ? "Cuts recorded. Measured remnants are in Cut pool." : "Foam cuts recorded.");
              }}
              onShow={(target) => {
                setShownRimSeal({ projectId: project.id, key: rimAirSealKey(target) });
                setPanel("sections");
                setStage(null);
                setExplode(false);
                setLidMotionPreview(null);
                setMotionPreview(null);
                setSectionMotionPreview(null);
                setModal(null);
                inspectWorkspace();
              }} />}
            {modal === "bottom-plate-seal" && <BottomPlateSealPanel project={project} selectedPart={selected} initialId={bottomPlateTarget}
              onSave={(draft) => safe(() => {
                if (current.current !== project) throw Error("The workspace changed. Preview the seam again.");
                change(draft.project);
                showPlateSeal(draft.record.id);
                notify("Bottom plate air seal saved.");
              })}
              onShow={showPlateSeal}
              onRemove={(id) => safe(() => {
                change((live) => removeBottomPlateSeal(live, id));
                setShownPlateSeal(null);
                setModal(null);
                notify("Bottom plate air seal removed.");
              })} />}
            {(modal === "top-plate-seal" || modal === "drywall-bottom-plate-seal") && (() => {
              const face = modal === "top-plate-seal" ? "top" : "bottom";
              const { key } = drywallPlateDetails[face];
              return <TopPlateSealPanel key={face} project={project} selectedPart={selected} initialId={topPlateTarget} face={face}
                onSave={(draft) => safe(() => {
                  if (current.current !== project) throw Error("The workspace changed. Preview the seam again.");
                  change(draft.project);
                  showPlateSeal(draft.record.id, face);
                  notify(face === "top" ? "Top plate air seal saved." : "Drywall-to-bottom-plate seal saved.");
                })}
                onShow={(id) => showPlateSeal(id, face)}
                onRemove={(id) => safe(() => {
                  change((live) => ({ ...live, [key]: live[key]?.filter((record) => record.id !== id), guideFingerprint: null }));
                  setShownPlateSeal(null);
                  setModal(null);
                  notify("Drywall plate seal removed.");
                })} />;
            })()}
            {modal === "plumbing-rough-in" && <PlumbingRoughInPanel key={project.id} project={project} measurement={measurement}
              anchorIds={dimensionDraft.followParts || mode === "measure" ?
                { a: dimensionDraft.anchors?.a?.pieceId, b: dimensionDraft.anchors?.b?.pieceId } : undefined}
              onMeasure={() => setMode("measure")}
              onPreview={(draft) => setPlumbingDraft(draft ? { basis: project, preview: draft.project } : undefined)}
              onApply={(draft) => safe(() => {
                if (current.current !== project) throw Error("The workspace changed. Preview the fixture again.");
                change(draft.project);
                setShownPlumbing(project.id);
                setMode("select");
                setModal(null);
                notify("Fixture rough-in saved.");
              })}
              onPressure={(id) => { setWaterPressureTarget(id); setModal("water-pressure"); }} />}
            {modal === "sink-drain" && <SinkDrainPanel project={project} measurement={measurement} initialDrain={sinkDrainTarget}
              onApply={(draft) => safe(() => {
                if (current.current !== project) throw Error("The workspace changed. Preview the sink drain again.");
                change(draft.project);
                setStage(null);
                setExplode(false);
                setMode("select");
                inspectStock(draft.record.bodyId);
                setModal(null);
                notify("Sink drain and wall-tube cut added.");
              })}
              onRemove={(record) => safe(() => {
                change((live) => removeSinkDrain(live, record));
                setSelected(null);
                setStage(null);
                setPanel("sections");
                setModal(null);
                notify("Sink drain removed. The usable tube stays in the Cut pool.");
              })} />}
            {modal === "water-stop" && <WaterStopPanel project={project} initialStop={waterStopTarget}
              onApply={(draft) => safe(() => {
                if (current.current !== project) throw Error("The workspace changed. Preview the shutoff again.");
                change(draft.project);
                setStage(null);
                setExplode(false);
                setMode("select");
                inspectStock(draft.stop.pieceId);
                setModal(null);
                notify("Fixture shutoff and pipe cut added.");
              })}
              onRemove={(stop) => safe(() => {
                change((live) => removeWaterStop(live, stop));
                setSelected(null);
                setStage(null);
                setPanel("sections");
                setModal(null);
                notify("Shutoff removed. The pipe cut stays in the plan.");
              })} />}
            {modal === "water-pressure" && <WaterPressurePanel project={project} initialRecord={waterPressureTarget}
              onChange={(next) => { change(next); notify("Water test record added to the guide."); }} />}
            {modal === "water-support" && <WaterSupportPanel project={project}
              onPlanRun={(runId) => { setWaterRunTarget(runId); setModal("wall-water"); }}
              onInspect={(pieceId) => {
                setModal(null); setStage(null); setExplode(false); setMode("select");
                inspectStock(pieceId);
              }} />}
            {modal === "catalog" && <CatalogReferences project={project}
              onUsePickup={(observation) => safe(() => {
                change((live) => recordHomeDepotCatalogPickup(live, observation));
                notify("Home Depot pickup snapshot saved to the purchase list.");
              })}
              onPlace={(id, reference) => {
                if (shownProposal) { notify("Apply or discard the proposal before placing stock.", true); return; }
                if (!canLeaveWorkingDraft()) return;
                const target = workspaceCamera.current?.getTarget();
                const inches = (feet: number) => snap ? Math.round(feet * 12) : feet * 12;
                add(id, materialStockDisplayName(id), target ? [inches(target.x), 0, inches(target.z)] : [0, 0, 0],
                  undefined, undefined, reference);
              }}
              onSave={(reference) => safe(() => {
                change((live) => ({
                  ...live,
                  homeDepotReferences: [...(live.homeDepotReferences ?? []).filter((item) =>
                    homeDepotReferenceKey(item) !== homeDepotReferenceKey(reference)), reference],
                }));
                notify("Home Depot product saved to the project.");
              })}
              onRemove={(id) => safe(() => {
                change((live) => ({ ...live, homeDepotReferences: live.homeDepotReferences?.filter((item) => homeDepotReferenceKey(item) !== id) }));
                notify("Home Depot product reference removed.");
              })} />}
            {modal === "project-ideas" && (
              <ProjectIdeas
                savedMeasurements={project.homeImprovementMeasurements}
                onStudy={(id) => { setStudyId(id); setModal("studies"); }}
                onWorkshop={openIdeaChat}
                onTool={openIdeaTool}
                onSaveBrief={(brief, improvement) => {
                  const { notes, homeImprovementMeasurements } = current.current;
                  const previous = improvement && homeImprovementMeasurements?.[improvement.title];
                  const changed = improvement && (previous?.current !== improvement.values.current ||
                    previous?.target !== improvement.values.target || previous?.actual !== improvement.values.actual);
                  const alreadyInNotes = notes.includes(brief);
                  if (alreadyInNotes && !changed) return "Already in project notes.";
                  const nextNotes = alreadyInNotes ? notes : [notes, brief].filter(Boolean).join("\n\n");
                  if (nextNotes.length > 10000) return "Project notes are full. Free up space in Project settings.";
                  if (!canLeaveWorkingDraft()) return "Finish the current edit before adding to project notes.";
                  if (chatRequest.current || activeChatDraft) return "Finish the current Workshop request or preview before adding to project notes.";
                  change((live) => ({
                    ...live,
                    notes: nextNotes,
                    ...(improvement && { homeImprovementMeasurements: {
                      ...live.homeImprovementMeasurements, [improvement.title]: improvement.values,
                    } }),
                  }));
                  return "Added to project notes.";
                }}
              />
            )}
            {modal === "studies" && (
              <BuildStudies
                project={project}
                initialStudy={studyId}
                onOpen={(next) => {
                  if (replace(next))
                    notify(
                      "Study opened as an editable project. The draft you left is available under Open project.",
                    );
                }}
                onClose={() => setModal(null)}
              />
            )}
            {modal === "cut" && piece && (
              <CutStudio
                project={project}
                pieceId={piece.id}
                onApply={(next, kind) =>
                  safe(() => {
                    change(next);
                    setModal(null);
                    if (kind === "opening-recovery") setLibrary("cuts");
                    notify(
                      kind === "round"
                        ? "Round opening updated."
                        : kind === "rectangle"
                          ? "Rectangular cut updated."
                          : kind === "trim-reuse"
                            ? "Cuts and offcut assignments saved to the build guide."
                            : kind === "opening-recovery"
                              ? "Measured opening cutout added to the Cut pool."
                              : "Cuts applied. The retained part stays selected; offcuts are available for reuse.",
                    );
                  })
                }
                onClose={() => setModal(null)}
              />
            )}
            {modal === "part-stock" && stockPlanPiece && (
              <PartStockPlan key={stockPlanPiece.id}
                project={project}
                piece={stockPlanPiece}
                row={rows.find(({ id }) => id === stockPlanPiece.material)}
                sequences={cutSequences.get(stockPlanPiece.material)}
                inspection={currentCutSources}
                initialOffcutId={stockPlanOffcutId}
                onSaveLoss={saveStockCutLoss}
                onApplyWoodKerf={applyWoodStockKerf}
                onRecord={recordStockUnit}
                onStockOnHand={markStockOnHand}
                onCompleteCut={completeStockCuts}
                onReleaseCut={releaseStockCuts}
                onReviewOffcut={openOffcutReleaseReview}
                onReplaceStock={(pieceId, stockId) => safe(() => {
                  change((p) => previewPartStockReplacement(p, pieceId, stockId).project);
                  notify("Part stock updated. The finished blank stays in place.");
                })}
                onAssignOffcut={(pieceId, offcutId) => safe(() => {
                  change((p) => assignPartStockOffcut(p, pieceId, offcutId));
                  notify("Offcut assigned. Check the updated cut source and shopping list.");
                })}
              />
            )}
            {modal === "measured-offcut" && (
              <MeasuredOffcutForm onAdd={(id, dimensions, name) => {
                change((p) => addMeasuredOffcut(p, activeStepId, id, dimensions, name));
                setModal(null);
                notify("Measured stock added to the Cut pool.");
              }} />
            )}
            {modal === "panel-offcut" && (panelOffcut && panelOffcutDraft ? (
              <PanelOffcutForm key={panelOffcut.id} project={project} offcut={panelOffcut} stepId={activeStepId}
                center={panelOffcutDraft.center} initialWidth={panelOffcutDraft.width} initialLength={panelOffcutDraft.length}
                onPreview={previewOffcutPanel} onApply={(preview) => safe(() => {
                  if (current.current !== project) throw Error("The Cut pool changed. Preview the panel again.");
                  change(preview.next);
                  setSelectionScope("part");
                  setSelectedSectionId(null);
                  setSelected(preview.panel.id);
                  setMode("select");
                  setModal(null);
                  notify("Panel placed from the Cut pool. Its cuts are in the build guide.");
                })} />
            ) : <h2 id="modal-title">Offcut unavailable</h2>)}
            {modal === "usable-offcut" && (usableOffcut ? (
              <UsableOffcutForm key={usableOffcut.id} project={project} piece={usableOffcut}
                onApply={(next, source) => safe(() => {
                  if (current.current !== source) throw Error("The Cut pool changed. Check the measurement again.");
                  change(next);
                  if (selected === usableOffcut.id) setSelected(null);
                  setLibrary("cuts");
                  setModal(null);
                  notify("Usable blank saved to the Cut pool and build guide.");
                })} />
            ) : <h2 id="modal-title">Offcut unavailable</h2>)}
            {modal === "offcut-split" && (splitOffcut && offcutSplitDraft ? (
              <OffcutSplitForm key={splitOffcut.id} project={project} piece={splitOffcut} preset={offcutSplitDraft.preset}
                onApply={(next, source) => safe(() => {
                  if (current.current !== source) throw Error("The Cut pool changed. Preview the split again.");
                  change(next);
                  if (selected === splitOffcut.id) setSelected(null);
                  setLibrary("cuts");
                  setModal(null);
                  notify("The pieces are in the Cut pool. The cuts are in the build guide.");
                })} />
            ) : <h2 id="modal-title">Offcut unavailable</h2>)}
            {modal === "offcut-cut-order" && <OffcutCutOrder rows={currentOffcutCuts} cutIds={offcutOrderIds}
              unavailable={currentUnavailableOffcuts} onReview={openOffcutReleaseReview}
              onShowAll={() => setOffcutOrderIds(undefined)} onComplete={(id) => safe(() => {
                change((p) => completeOffcutCut(p, id));
                notify("Offcut cuts marked complete.");
              })} />}
            {modal === "board-cut-list" && boardCutDraft && (
              <BoardCutListReview plan={boardCutDraft.plan} name={boardCutDraft.name} onApply={() => safe(() => {
                if (current.current !== boardCutDraft.source)
                  throw Error("The project changed. Preview the cut list again.");
                change(boardCutDraft.next);
                setSelectionScope("part");
                setSelectedSectionId(null);
                setSelected(boardCutDraft.parts[0].id);
                setModal(null);
                notify("Pieces placed. The build guide and shopping list now include the cuts and offcuts.");
              })} />
            )}
            {modal === "offcut-reuse" && offcutReuseReview && (
              <OffcutReuseReview plan={offcutReuseReview.plan} offcutId={offcutReuseReview.offcutId}
                initialOnHandOnly={offcutReuseReview.onHandOnly}
                onPreviewSplit={openOffcutSplit}
                onApply={(chosen) => safe(() => {
                if (current.current !== chosen.source)
                  throw Error("The project changed. Reopen the Cut pool review for updated assignments.");
                change(chosen.project);
                setModal(null);
                notify("Offcut plan applied. The Cut pool and shopping list are updated.");
              })} />
            )}
            {modal === "offcut-release" && offcutReleasePreview && (
              <OffcutReleaseReview preview={offcutReleasePreview} onApply={(plan) => safe(() => {
                if (current.current !== plan.source)
                  throw Error("The project changed. Reopen the offcut assignment to review the current stock.");
                change(plan.project);
                setModal(null);
                notify(plan.disposition === "return"
                  ? "Uncut stock returned to the Cut pool. The affected parts can be planned again."
                  : "Offcut marked unavailable. The affected parts now need replacement stock.");
              })} />
            )}
            {modal === "zone" && (
              <WorkZoneForm
                project={project}
                onApply={(workZone) => {
                  change((p) => ({ ...p, workZone }));
                  setView((v) => ({ preset: "iso", nonce: v.nonce + 1 }));
                }}
                onClose={() => setModal(null)}
              />
            )}
            {(modal === "assistant" || modal === "base") && (
              <>
                {modal === "base" && (
                  <h2 id="modal-title">{proposal?.targetSectionId ? "Revise floor base" : "Configure a floor base"}</h2>
                )}
                {modal === "assistant" && <>
                  <div className="modal-icon">
                    <Sparkles size={25} />
                  </div>
                  <span className="eyebrow">
                  FROM AN IDEA TO INDIVIDUAL PIECES
                </span>
                <h2 id="modal-title">What are we building?</h2>
                <p>
                  Revise a wall or base using dimensions. For furniture and
                  broader ideas, use Workshop chat.
                </p>
                {!browserWorkshop ? <PlannerConnection /> : <div className="provider-pill">
                  <span className="green-dot" />
                  Local dimensioned templates
                </div>}
                <label className="field target-section-field">
                  Apply to
                  <select
                    aria-label="Prompt target"
                    value={assistantTarget}
                    onChange={(e) => {
                      setAssistantTarget(e.target.value);
                      setProposal(null);
                    }}
                  >
                    <option value="">Add a new wall or base</option>
                    {project.sections
                      .filter((s) => s.generator)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          Revise {s.name}
                        </option>
                      ))}
                  </select>
                </label>
                {assistantTarget && (
                  <div className="notice">
                    <Info size={16} />
                    <p>
                      Revise only{" "}
                      {
                        project.sections.find((s) => s.id === assistantTarget)
                          ?.name
                      }
                      . Placement and its build step are retained. New parts
                      replace the existing section parts and remove their screw
                      connections. Undo is available. Custom instructions are
                      retained; recheck dimensions in your notes.
                    </p>
                  </div>
                )}
                <textarea
                  className="prompt-input"
                  aria-label="Describe your build"
                  rows={4}
                  value={prompt}
                  onChange={(e) => {
                    setPrompt(e.target.value);
                    setProposal(null);
                  }}
                />
                <div className="prompt-examples">
                  {["Wall 8 ft wide, 6 ft tall", "Base 6 by 4 ft"].map((s) => (
                    <button
                      key={s}
                      onClick={() => {
                        setPrompt(s);
                        setProposal(null);
                      }}
                    >
                      {s}
                    </button>
                  ))}
                  <button type="button" onClick={() => {
                    setPrompt(windowWallExample);
                    setProposal(null);
                  }}>Wall with a window</button>
                  {!assistantTarget && <button type="button" onClick={() => {
                    setPrompt(doorAndWindowExample);
                    setProposal(null);
                  }}>Wall with a door and window</button>}
                  {!!assistantTarget && <button type="button" onClick={() => {
                    setPrompt(doorwayExample);
                    setProposal(null);
                  }}>Add a doorway</button>}
                </div>
                <button
                  className="button primary full"
                  disabled={busy || !prompt.trim()}
                  onClick={() => void generate()}
                >
                  {busy ? (
                    <Loader2 size={16} className="spin" />
                  ) : (
                    <Sparkles size={16} />
                  )}
                  Preview proposal
                </button>
                {!browserWorkshop && <button type="button" className="text-button"
                  disabled={busy || !prompt.trim()} onClick={() => void generate(true)}>
                  Use built-in template
                </button>}
                </>}
                {proposal && (
                  <div className="proposal">
                    {modal === "base" && proposal.targetSectionId && (
                      <p>Rebuilding replaces the parts in this base at its current placement. Undo is available.</p>
                    )}
                    {modal === "assistant" && <div>
                      <CheckCircle2 size={19} />
                      <strong>
                        {proposal.command.type === "coop"
                          ? "Backyard coop concept"
                          : proposal.command.type === "wall"
                            ? "Framed wall assembly"
                            : "Floor base assembly"}
                      </strong>
                    </div>}
                    {proposal.command.type === "foundation" ? (
                      <FloorBaseFields
                        command={proposal.command}
                        canSuggestStock={project.retailer === "home-depot"}
                        onChange={(command) => setProposal({ ...proposal, command })}
                      />
                    ) : <p>
                      {proposal.command.type === "coop"
                        ? "Fixed 6 × 4 ft footprint · elevated coop concept. This replaces the current canvas; undo is available."
                        : `${format(proposal.command.width)} wide × ${format(proposal.command.height)} tall · ${proposal.command.spacing} in spacing. ${proposal.targetSectionId ? "Replaces the selected section at its current placement." : "Added beside existing parts."}`}
                    </p>}
                    {proposal.command.type === "wall" && <WindowWallFields
                      command={proposal.command} onChange={(command) => setProposal({ ...proposal, command })} />}
                    {proposal.command.doorOpening && <DoorOpeningFields opening={proposal.command.doorOpening}
                      onChange={(doorOpening) => setProposal({ ...proposal, command: { ...proposal.command, doorOpening } })} />}
                    {(proposal.command.windowOpening || proposal.command.doorOpening) && (
                      <details className="field-section">
                        <summary>{proposal.command.doorOpening && proposal.command.windowOpening ? "Wall cuts and scraps"
                          : proposal.command.doorOpening ? "Doorway cuts and scraps" : "Window wall cuts and scraps"}</summary>
                        <label className="checkbox-field">
                          <input type="checkbox" checked={proposal.reuseWindowOffcuts ?? false}
                            onChange={({ currentTarget }) => setProposal({ ...proposal, reuseWindowOffcuts: currentTarget.checked })} />
                          Use matching Cut pool scraps for new members
                        </label>
                        {preview?.impact?.offcuts && (
                          <ul aria-label={proposal.command.doorOpening && proposal.command.windowOpening ? "Matching wall scraps"
                            : proposal.command.doorOpening ? "Matching doorway scraps" : "Matching window wall scraps"}>
                            {preview.impact.offcuts.assignments.length ? preview.impact.offcuts.assignments.map(({ partId, target, from }) =>
                              <li key={partId}>{target} from {from}</li>) : <li>There are no matching scraps for these cuts.</li>}
                          </ul>
                        )}
                        {preview?.impact?.wallCuts.map(({ id, quantity, bins, oversizedParts }) => (
                          <div key={id}>
                            <p>{quantity} {quantity === 1 ? "board" : "boards"} of {material(id).name} for unassigned members</p>
                            <ol aria-label={proposal.command.doorOpening && proposal.command.windowOpening ? "Wall board cuts"
                              : proposal.command.doorOpening ? "Doorway board cuts" : "Window wall board cuts"}>
                              {bins.map(({ cuts, remaining }, index) => (
                                <li key={index}>{cuts.map(({ name, length }) =>
                                  `${name.replace(/^.*? · /, "")}, ${formatStockLength(length)}`).join(" / ")}
                                {" · "}{remaining ? `Keep ${formatStockLength(remaining)}` : "Full board used"}</li>
                              ))}
                            </ol>
                            {oversizedParts.length > 0 && <p className="small-note">
                              {oversizedParts.length} {oversizedParts.length === 1 ? "member exceeds" : "members exceed"} this stock length.
                            </p>}
                          </div>
                        ))}
                      </details>
                    )}
                    {preview?.impact && (
                      <div className="proposal-impact">
                        <p>
                          {preview.impact.removed
                            ? `Replace ${preview.impact.removed} parts with ${preview.impact.added} new parts.`
                            : `Add ${preview.impact.added} individual parts.`}{" "}
                          {preview.impact.removedConnections
                            ? `Remove ${preview.impact.removedConnections} screw connection(s).`
                            : ""}
                        </p>
                        {preview.impact.basePurchase.length > 0 && (
                          <ul className="floor-base-stock-estimate" aria-label="Floor base stock estimate">
                            {preview.impact.basePurchase.map(({ id, quantity, oversize }) => {
                              const stock = material(id);
                              const link = shoppingOfferForMaterial(stock, project.retailer)?.offer;
                              return <li key={id}>
                                {quantity} {quantity === 1 ? "board" : "boards"} · {stock.name}
                                {oversize > 0 && ` · ${oversize} cuts exceed this stock`}
                                {link && <> · <a href={link.url} target="_blank" rel="noreferrer">Product #{link.productId}</a></>}
                              </li>;
                            })}
                          </ul>
                        )}
                        {preview.impact.findings.slice(0, 3).map((f) => (
                          <p key={f.id}>
                            <AlertTriangle size={12} />
                            {f.title}
                          </p>
                        ))}
                      </div>
                    )}
                    {preview?.error && (
                      <p className="form-error" role="alert">{preview.error}</p>
                    )}
                    <small>
                      {modal === "assistant" && `${proposal.provider} · `}
                      {proposal.message}
                    </small>
                    <button
                      className="button primary full"
                      disabled={!!preview?.error}
                      onClick={() =>
                        safe(() => {
                          const next = (proposal.command.windowOpening || proposal.command.doorOpening) && preview?.impact
                            ? preview.impact.candidate : applyCommand(
                            project,
                            proposal.command,
                            proposal.targetSectionId,
                          );
                          change(next);
                          const section = proposal.targetSectionId
                            ? next.sections.find(
                                (s) => s.id === proposal.targetSectionId,
                              )
                            : next.sections.at(-1);
                          setStepId(
                            section
                              ? next.pieces.find((p) =>
                                  section.pieceIds.includes(p.id),
                                )!.stepId
                              : next.steps.at(-1)!.id,
                          );
                          setSelectedSectionId(section?.id ?? null);
                          setStage(null);
                          setSelected(null);
                          setView((v) => ({
                            preset: "iso",
                            nonce: v.nonce + 1,
                          }));
                          setModal(null);
                          if (section) {
                            setPanel("sections");
                            setSelectionScope("section");
                          }
                          notify(
                            proposal.targetSectionId
                              ? proposal.command.windowOpening
                                ? "Window wall updated. Review any changed cuts or flashing."
                                : "Section regenerated. The rest of your project is preserved."
                              : "Assembly created. Each part and step is editable.",
                          );
                        })
                      }
                    >
                      <Plus size={15} />
                      {proposal.targetSectionId
                        ? "Replace selected section"
                        : "Add to workspace"}
                    </button>
                  </div>
                )}
                {modal === "assistant" && <p className="small-note">
                  Choose an AI provider in Project settings for broader requests.
                </p>}
              </>
            )}
            {modal === "settings" && (
              <>
                <h2 id="modal-title">Project settings</h2>
                {!aduReview && !shownProposal && <button type="button" className="button secondary full" onClick={() => safe(() => {
                  change(addAduWorkflow);
                  setModal(null);
                  openAduWorkflow();
                })}>Add detached ADU workflow</button>}
                <button type="button" className="button secondary full" onClick={() => setModal("owned-tools")}>
                  <Wrench size={15} /> Tools you own
                </button>
                {!browserWorkshop && <div className="field-section"><h3>Planner connection</h3><PlannerConnection /></div>}
                <button
                  className="button secondary full"
                  onClick={() => setModal("zone")}
                >
                  Set work zone
                </button>
                <label className="field">
                  Project name
                  <input
                    value={project.name}
                    onChange={(e) => {
                      if (e.target.value)
                        change((p) => ({
                          ...p,
                          name: e.target.value.slice(0, 120),
                        }));
                    }}
                  />
                </label>
                <div className="two-col">
                  <label className="field">
                    Store ZIP
                    <ZipInput
                      value={project.zip}
                      onChange={(zip) => change((p) => ({ ...p, zip }))}
                    />
                    <small>Default: 84121</small>
                  </label>
                  <label className="field">
                    Store number
                    <input
                      aria-label="Exact store number"
                      value={project.store}
                      placeholder="e.g. 4409"
                      onChange={(e) =>
                        change((p) => ({
                          ...p,
                          store: e.target.value.slice(0, 80),
                        }))
                      }
                    />
                    <small>Use the Home Depot store number.</small>
                  </label>
                </div>
                {!browserWorkshop && <HomeDepotStoreChooser store={project.store} zip={project.zip}
                  onSelect={({ store, zip }) => change((p) => ({ ...p, store, zip }))} />}
                <label className="field">
                  Project notes
                  <textarea
                    rows={4}
                    value={project.notes}
                    onChange={(e) =>
                      change((p) => ({
                        ...p,
                        notes: e.target.value.slice(0, 10000),
                      }))
                    }
                  />
                </label>
                <div className="notice">
                  <Info size={17} />
                  <p>
                    {health?.catalog
                      ? "A catalog provider is configured. Refresh checks its data for your exact store."
                      : "Browse reviewed products and check store availability on the retailer’s site."}
                  </p>
                </div>
                <div className="project-library-actions">
                  <button type="button" className="button secondary" onClick={() => setModal("catalog")}>
                    <Package size={14} /> Browse product catalog
                  </button>
                  {health?.catalog && <button type="button" className="button secondary" disabled={busy} onClick={refreshCatalog}>
                    <RotateCcw size={14} /> Refresh store availability
                  </button>}
                </div>
                <button
                  className="button primary full"
                  onClick={() => setModal(null)}
                >
                  Done
                </button>
              </>
            )}
            {modal === "owned-tools" && <OwnedToolsSettings inventory={ownedTools} onChange={updateOwnedTools}
              onDone={() => setModal(null)} />}
            {modal === "inventory" && (
              <InventoryForm
                project={project}
                target={inventoryTarget}
                onSave={(entry) => {
                  change((p) => ({
                    ...recordMaterialObservation(p, entry),
                    zip: entry.zip,
                    retailer: entry.retailer ?? "home-depot",
                    store: entry.store,
                  }));
                  setModal(null);
                  if (!inventoryTarget) setPanel("materials");
                  notify("Snapshot recorded. It is valid for this store and ZIP for 24 hours.");
                }}
              />
            )}
            {modal === "projects" && (
              <>
                <h2 id="modal-title">Projects</h2>
                <p>
                  {browserWorkshop
                    ? "Projects and drafts are saved in this browser. Export an editable project to move it to another device."
                    : "Projects saved on this server. Browser drafts stay on this device until you save or export them."}
                </p>
                <div className="project-library-actions">
                  <button
                    className="button primary"
                    onClick={() => replace(blank())}
                  >
                    <Plus size={15} />
                    New project
                  </button>
                  <button type="button" className="button secondary" onClick={() => {
                    if (replace(detachedAduStarter())) openAduWorkflow();
                  }}><Plus size={15} /> New detached ADU</button>
                  <button
                    className="button secondary"
                    onClick={() => {
                      setImportKind("project");
                      setModal("import");
                    }}
                  >
                    <ArrowDownToLine size={15} /> Import a plan
                  </button>
                  {browserWorkshop ? (
                    <button className="button secondary" onClick={() => void downloadLibraryFile("/api/workshop-backup", "yardwork-browser-workshop.yardwork-backup.gz")}>
                      <Download size={15} /> Download workshop backup
                    </button>
                  ) : (
                    <a className="button secondary" href="/api/workshop-backup" download>
                      <Download size={15} /> Download workshop backup
                    </a>
                  )}
                </div>
                {previousDraft &&
                  previousDraft.project.id !== project.id && (
                    <button
                      className="template-choice"
                      onClick={() => {
                        replace(previousDraft.project, previousDraft.revision, previousDraft);
                      }}
                    >
                      <FolderOpen size={22} />
                      <div>
                        <strong>Open earlier browser draft</strong>
                        <small>
                          {previousDraft.project.name} ·{" "}
                          {previousDraft.project.pieces.length} parts
                        </small>
                      </div>
                    </button>
                  )}
                {draftRecoveries.length > 0 && (
                  <details className="draft-recovery">
                    <summary>
                      Preserved browser drafts · {draftRecoveries.length}
                    </summary>
                    {draftRecoveries.map((draft) => (
                      <div className="section-description" key={draft.key}>
                        <p>{draft.problem}</p>
                        <button
                          className="text-button"
                          onClick={() =>
                            download(
                              "yardwork-original-browser-draft.json",
                              draft.raw,
                              "application/json",
                            )
                          }
                        >
                          Download original browser draft
                        </button>
                      </div>
                    ))}
                  </details>
                )}
                <div className="project-list">
                  {projects.length ? (
                    projects.map((p) =>
                      p.loadError ? (
                        <div
                          className="project-recovery"
                          role="group"
                          aria-label={`Recover ${p.name}`}
                          key={p.id}
                        >
                          <strong>{p.name}</strong>
                          <p>{p.loadError}</p>
                          {browserWorkshop ? (
                            <button className="text-button" onClick={() => void downloadLibraryFile(`/api/projects/${p.id}/original`, `yardwork-original-${p.id}.json`)}>
                              Download original saved file
                            </button>
                          ) : p.originalAvailable !== false && (
                            <a className="text-button" href={`/api/projects/${p.id}/original`} download>
                              Download original saved file
                            </a>
                          )}
                          <EarlierProjectSaves
                            project={p}
                            onOpen={(number) => void openEarlierSave(p.id, number)}
                          />
                        </div>
                      ) : (
                        <Fragment key={p.id}>
                          <button
                            onClick={async () => {
                              try {
                                const data = await api(`/api/projects/${p.id}`);
                                replace(
                                  projectSchema.parse(data.project),
                                  data.revision,
                                );
                              } catch (e) {
                                notify((e as Error).message, true);
                              }
                            }}
                          >
                            <span className="project-thumb">
                              <Cuboid size={25} />
                            </span>
                            <div>
                              <strong>{p.name}</strong>
                              <small>
                                {p.pieces} parts ·{" "}
                                {new Date(p.updatedAt).toLocaleDateString()}
                              </small>
                            </div>
                            <ChevronRight size={17} />
                          </button>
                          <EarlierProjectSaves
                            project={p}
                            onOpen={(number) => void openEarlierSave(p.id, number)}
                          />
                        </Fragment>
                      ),
                    )
                  ) : (
                    <div className="empty">
                      <FolderOpen size={30} />
                      <p>
                        Your first good build is waiting.
                        <br />
                        Save the current project to see it here.
                      </p>
                    </div>
                  )}
                </div>
                <div className="notice">
                  <Info size={15} />
                  <p>
                    Switching replaces the current browser draft. Save or export
                    it first if you want to keep changes.
                  </p>
                </div>
              </>
            )}
            {modal === "step" && (
              <>
                <h2 id="modal-title">One step closer.</h2>
                <p>
                  Add your own instructions. New parts can be assigned to this
                  step.
                </p>
                <label className="field">
                  Step title
                  <input
                    autoFocus
                    maxLength={120}
                    placeholder="e.g. Install the nesting boxes"
                    value={newStep}
                    onChange={(e) => setNewStep(e.target.value)}
                  />
                </label>
                <label className="field">
                  Instructions
                  <textarea
                    rows={5}
                    maxLength={5000}
                    placeholder="Tools, measurements, and what to do…"
                    value={newStepNotes}
                    onChange={(e) => setNewStepNotes(e.target.value)}
                  />
                </label>
                <button
                  className="button primary full"
                  disabled={!newStep.trim()}
                  onClick={() => {
                    const s = step(newStep.trim(), newStepNotes);
                    change((p) => ({ ...p, steps: [...p.steps, s] }));
                    setStepId(s.id);
                    setPanel("step");
                    setModal(null);
                  }}
                >
                  <Plus size={16} />
                  Add build step
                </button>
              </>
            )}
            {modal === "drawing" && (
              <>
                <h2 id="modal-title">Drawing reference</h2>
                <DrawingReferencePanel key={project.id} initial={project.drawingReference}
                  onSave={saveDrawingReference} onRemove={removeDrawingReference} />
              </>
            )}
            {modal === "import" && (
              <>
                <h2 id="modal-title">Import a plan</h2>
                <p>
                  Open a saved project, import a cut list, or add a scaled drawing.
                </p>
                <label className="field">
                  Import format
                  <select
                    value={importKind}
                    disabled={savingProjectCopies}
                    onChange={(e) => {
                      clearProjectImports();
                      setImportKind(e.target.value);
                    }}
                  >
                    <option value="project">Yardwork projects · JSON or ZIP</option>
                    <option value="cut-list">Cut list · CSV</option>
                    <option value="dxf">
                      2D plan reference · ASCII DXF linework
                    </option>
                    <option value="drawing">Drawing reference · PDF or image</option>
                  </select>
                </label>
                {importKind === "drawing" ? (
                  <DrawingReferencePanel key={project.id} initial={project.drawingReference}
                    onSave={saveDrawingReference} onRemove={removeDrawingReference} />
                ) : importKind === "cut-list" ? (
                  <CutListImportPanel key={project.id}
                    onDownloadTemplate={() => download("yardwork-cut-list-template.csv", cutListTemplate, "text/csv")}
                    onOpen={(candidate) => {
                      if (!replace(candidate)) return;
                      setPanel("materials");
                      notify("Cut list opened as a new project. Review the stock and cut order in List.");
                    }} />
                ) : importKind === "dxf" ? (
                  <>
                    <label className="field">
                      DXF drawing units
                      <select
                        value={dxfScale}
                        onChange={(e) => setDxfScale(Number(e.target.value))}
                      >
                        <option value={1}>Inches</option>
                        <option value={12}>Feet</option>
                        <option value={1 / 25.4}>Millimeters</option>
                        <option value={100 / 2.54}>Meters</option>
                      </select>
                    </label>
                    <p className="small-note">
                      Import model-space lines or straight 2D polylines near the origin. Closed right-angle outlines can be framed together.
                    </p>
                    <a
                      className="download-example"
                      href={workshopAsset("/examples/base-plan.dxf")}
                      download
                    >
                      Download example DXF <Download size={13} />
                    </a>
                  </>
                ) : (
                  <>
                    <p className="small-note">
                      Drop several project files or a ZIP to add new copies to your library.
                      One JSON file opens as an editable draft.
                    </p>
                    <ProjectImportReviewPanel review={projectImports} reading={readingProjectFiles}
                      saving={savingProjectCopies} onImport={() => void saveProjectImports()}
                      onOpenLibrary={() => void openProjects()} />
                  </>
                )}
                {importKind !== "drawing" && importKind !== "cut-list" && <>
                <input
                  ref={file}
                  type="file"
                  accept={importKind === "project" ? ".json,.zip" : importKind === "dxf" ? ".dxf" : ".json"}
                  multiple={importKind === "project"}
                  disabled={savingProjectCopies}
                  onChange={(e) => {
                    if (importKind === "project") {
                      const files = Array.from(e.currentTarget.files ?? []);
                      e.currentTarget.value = "";
                      void importProjectFiles(files);
                      return;
                    }
                    const f = e.target.files?.[0];
                    if (f) void importFile(f);
                  }}
                />
                <button
                  className="button primary full"
                  disabled={savingProjectCopies}
                  onClick={() => file.current?.click()}
                >
                  <ArrowDownToLine size={16} />
                  {importKind === "project" ? "Choose project files" : "Choose file to import"}
                </button>
                </>}
              </>
            )}
            {modal === "painting" && <PaintingPanel key={project.id} project={project} selected={selectedForChat}
              onSave={(input, id) => change((live) => generateBuildGuide(savePaintPlan(live, input, id)))}
              onRemove={(id) => safe(() => change((live) => generateBuildGuide({
                ...live, paintPlans: live.paintPlans?.filter((plan) => plan.id !== id),
              })))} />}
            {(modal === "shopping-checklist" || (modal === "handoff" && project.retailer === "lowes")) && (
              <ShoppingChecklist key={`${project.id}/${project.retailer}`} project={project} inventoryTick={inventoryTick}
                onRetailer={(retailer) => safe(() => change((live) => {
                  if (live.retailer === retailer) return live;
                  const next = { ...live, retailer, store: "" };
                  return guideIsCurrent(live) ? generateBuildGuide(next) : next;
                }))}
                onDownload={(text) => download(`${baseName}-${project.retailer}-checklist.txt`, text, "text/plain")} />
            )}
            {modal === "handoff" && project.retailer === "home-depot" && (
              <HomeDepotHandoff
                project={project}
                inventoryTick={inventoryTick}
                onRecordSnapshots={(batch) => change((p) => recordHomeDepotStoreSnapshots(p, batch))}
                onPick={(target, quantity) => {
                  const prior = current.current;
                  const next = recordHomeDepotPickup(prior, target, quantity);
                  if (next !== prior) change(next);
                }}
                onSelectStore={(store) => safe(() => change((p) => ({ ...p, store })))}
                onDownloadStoreChecklist={(text) => download(`${baseName}-home-depot-store.txt`, text, "text/plain")}
                onAddPurchase={(id) => safe(() => {
                  const next = addHomeDepotPurchaseNeed(current.current, id);
                  if (next === current.current) return;
                  change(next);
                  notify("Added the missing quantity to the Home Depot list.");
                })}
                onReview={(area) => {
                  setModal(null);
                  setPanel(area === "tools" ? "tools" : area === "assembly" ? "prep" : "materials");
                  inspectorFocus.expand();
                }}
                onDownload={(text) =>
                  download(
                    `${baseName}-${project.retailer ?? "home-depot"}.txt`,
                    text,
                    "text/plain",
                  )
                }
              />
            )}
            {modal === "help" && (
              <>
                <div className="modal-icon">
                  <Hammer size={25} />
                </div>
                <h2 id="modal-title">About Yardwork</h2>
                <p>
                  Yardwork is an independent, open-source concept planner. It is
                  not affiliated with The Home Depot.
                </p>
                <div className="help-grid">
                  <div>
                    <MousePointer2 size={20} />
                    <strong>Place & shape</strong>
                    <p>
                      Drag a material onto the ground. Select it, then use Move
                      (M), Rotate (R), or numeric dimensions.
                    </p>
                  </div>
                  <div>
                    <Magnet size={20} />
                    <strong>A little guidance</strong>
                    <p>
                      Snap uses a 1 in grid and nearby faces. Cuts keep offcuts.
                      Screws record connections between touching parts.
                    </p>
                  </div>
                  <div>
                    <Layers3 size={20} />
                    <strong>Every step counts</strong>
                    <p>
                      Generate steps from your finished layout, then review the
                      sequence and export a guide.
                    </p>
                  </div>
                  <div>
                    <Sparkles size={20} />
                    <strong>Build from words</strong>
                    <p>
                      Local commands handle dimensioned walls and bases. Connect
                      Ollama for AI interpretation.
                    </p>
                  </div>
                </div>
                <div className="notice">
                  <AlertTriangle size={18} />
                  <p>
                    Checks cover geometry and purchasing assumptions. Get
                    qualified review for loads, spans, foundations, code, and
                    connection design before building.
                  </p>
                </div>
                <button
                  className="button primary full"
                  onClick={() => setModal(null)}
                >
                  Done
                </button>
              </>
            )}
          </section>
          {notification}
        </dialog>
      )}
      {labelPrint && <PrintAssemblyPartLabels title={labelPrint.title} labels={labelPrint.labels} />}
      <article className="print-guide">
        <h1>{project.name}</h1>
        <p>
          Concept build guide · {project.zip} ·{" "}
          {new Date().toLocaleDateString()}
        </p>
        {project.notes.trim() && (
          <section className="saved-project-notes">
            <h2>{SAVED_PROJECT_NOTES_TITLE}</h2>
            <p className="saved-notes-context">{SAVED_PROJECT_NOTES_CONTEXT}</p>
            <p className="saved-notes-text">{project.notes}</p>
          </section>
        )}
        <strong>
          Planning only. Verify site, code, engineering, and connections before
          construction.
        </strong>
        {project.aduWorkflow && aduReview && <AduWorkflowPrint workflow={project.aduWorkflow} review={aduReview} />}
        {exportGuide.drawingReference?.calibration.visible && <section className="drawing-reference-print">
          <h2>Drawing reference</h2>
          <p>{drawingReferenceDescription(exportGuide.drawingReference)}. Use the stated dimensions when measuring the printed sheet.</p>
          <img src={exportGuide.drawingReference.image} alt="Imported drawing sheet" />
        </section>}
        {!!exportGuide.workspaceDimensions?.length && <section>
          <h2>{workspaceDimensionsTitle}</h2>
          <p>{workspaceDimensionsScope}</p>
          <ul>{exportGuide.workspaceDimensions.map((mark) => {
            const { length, detail } = workspaceDimensionSummary(exportGuide, mark);
            return <li key={mark.id}>{mark.name} · {length ?? "Review points"} · {detail}</li>;
          })}</ul>
        </section>}
        <PrintBuildPreparation groups={printPreparation} />
        {!!printPlacementReviews.length && <section>
          <h2>Placement approach review</h2>
          <ul>{printPlacementReviews.map(({ piece, label, detail }) => (
            <li key={piece.id}>{label} · {piece.name} · {detail}</li>
          ))}</ul>
        </section>}
        {!!printPainting.length && <section>
          <h2>Painting schedule</h2>
          <ul>{printPainting.map((line, index) => <li key={index}>{line}</li>)}</ul>
        </section>}
        <PrintStockCutOrders orders={printSavedStockOrders} />
        <PrintStockCutOrders orders={printRecordedStockOrders} recorded />
        <PrintStockCutSequences groups={printCutSequences} />
        <OffcutCutOrder rows={printOffcutCuts} unavailable={unavailableOffcutLines(exportGuide)} />
        {exportGuide.ideaBindings.map((binding) => (
          <section key={binding.id}>
            <h2>Saved design review · {binding.title}</h2>
            <p>
              Revision {binding.revision}. Actual part dimensions and cuts
              follow in the build sequence.
            </p>
            <ul>
              {binding.assumptions.map((text, i) => (
                <li key={`a${i}`}>Assumption: {text}</li>
              ))}
              {binding.questions.map((text, i) => (
                <li key={`q${i}`}>Open decision: {text}</li>
              ))}
              {binding.suggestions.map((text, i) => (
                <li key={`s${i}`}>Review: {text}</li>
              ))}
            </ul>
          </section>
        ))}
        {readingGuide.steps.map((s, i) => (
          <section key={s.id}>
            <h2>
              {i + 1}. {s.title}
            </h2>
            <p>{s.notes}</p>
            {!!printToolsByStep.get(s.id)?.length && <details open>
              <summary>Tools for this step</summary>
              <ul>{printToolsByStep.get(s.id)!.map((name) => <li key={name}>{name}</li>)}</ul>
            </details>}
            <StepStockPanel rows={printStockByStep.get(s.id)} />
            {printPartDiagrams.get(s.id)}
            <ul>
              {exportGuide.pieces
                .filter((x) => x.stepId === s.id && !x.offcut)
                .map((x) => (
                  <li key={x.id}>
                    {partLabel(exportGuide, x.id)} · {x.name} ·{" "}
                    {x.size.map(formatPreciseInches).join(" × ")} ·{" "}
                    {material(x.material).name}
                    {(x.cutPlanes.length > 0 || x.cutStock || pieceThroughOpenings(x).length > 0) && (
                      <pre className="print-cut-details">{printCuts(x)}</pre>
                    )}
                  </li>
                ))}
            </ul>
            <GuideFastenerSchedule actions={printFastenerSteps.get(s.id)} printable />
            <GuideConnectionSchedule
              project={exportGuide}
              stepId={s.id}
              printable
              coverage={exportConnectionReview}
            />
            {exportGuide.history
              .filter((h) => h.stepId === s.id && !printStockStepIds.has(h.id))
              .map((h) => (
                <p key={h.id}>{h.offcutCut?.releasedAt ? "Released plan" : "Operation"}: {h.message}</p>
              ))}
          </section>
        ))}
        {exportGuide.pieces.some((piece) => piece.offcut) && (
          <section>
            <h2>Recorded offcuts</h2>
            {exportGuide.pieces
              .filter((piece) => piece.offcut)
              .map((piece) => (
                <div key={piece.id}>
                  <strong>
                    {partLabel(exportGuide, piece.id)} · {piece.name}
                    {printStockAvailability(piece) === "expected" && " · Expected after cutting"}
                  </strong>
                  <pre className="print-cut-details">{printCuts(piece)}</pre>
                </div>
              ))}
          </section>
        )}
        {exportGuide.attachmentPlans.length > 0 && (
          <section>
            <h2>Planned shelf attachments</h2>
            <pre className="print-cut-details attachment-print">
              {attachmentGuideText(exportGuide, false)}
            </pre>
          </section>
        )}
        {exportGuide.restraintPlans.length > 0 && (
          <section>
            <h2>Furniture anti-tip review</h2>
            <pre className="print-cut-details attachment-print">
              {restraintGuideText(exportGuide, false)}
            </pre>
          </section>
        )}
        {exportGuide.fastenerPlans.length > 0 && (
          <section>
            <h2>Wood-fastener locations</h2>
            <pre className="print-cut-details attachment-print">{fastenerGuideText(exportGuide, false)}</pre>
          </section>
        )}
        {(exportGuide.lidHingePlans.length > 0 || exportGuide.hingeStockSources.length > 0) && (
          <section><h2>Measured lid hinge plans</h2><pre className="print-cut-details attachment-print">{hingeGuideText(exportGuide, false)}</pre></section>
        )}
        {!!printFoundations.length && (
          <section className="greenhouse-foundation-print">
            <h2>Greenhouse foundation footprint</h2>
            <p>{greenhouseFoundationScope}</p>
            {printFoundations.map(({ entryId, title, summary, rails, anchors }) => (
              <div key={entryId}>
                <p><strong>{title}</strong> · {summary}</p>
                <ul>{rails.map((rail) => <li key={rail}>{rail}</li>)}</ul>
                {anchors && (
                  <>
                    <h3>Concrete anchor layout</h3>
                    <p>{concreteAnchor.label} · {anchors.detail}</p>
                    <ul>{anchors.marks.map((mark) => <li key={mark}>{mark}</li>)}</ul>
                    <p>{concreteAnchorScope} <a href={concreteAnchor.instructions}>Manufacturer instructions</a> · <a href={concreteAnchor.evaluation}>Evaluation table</a></p>
                  </>
                )}
              </div>
            ))}
          </section>
        )}
        {!!exportGuide.siteClearances?.length && (
          <section>
            <h2>Measured site clearances</h2>
            {exportGuide.siteClearances.map((plane) => (
              <p key={plane.id}><strong>{plane.label}</strong> · {siteClearanceText(exportGuide, reviewSiteClearance(exportGuide, plane))}</p>
            ))}
          </section>
        )}
        {!!lidSiteSchedule.length && (
          <section>
            <h2>Lid swing at measured site faces</h2>
            {lidSiteSchedule.map((row) => <p key={row.id}><strong>{row.label}</strong> · {row.text}</p>)}
          </section>
        )}
        {!!lidWeightSchedule.length && (
          <section>
            <h2>Lid weight and gravity torque</h2>
            {lidWeightSchedule.map((row) => <p key={row.id}><strong>{row.label}</strong> · {row.text}</p>)}
            <p>{lidWeightScope} <a href={lidMomentReference}>Manufacturer lid moment reference</a></p>
            <h2>Lid stay torque comparison</h2>
            {lidWeightSchedule.map((row) => <p key={row.id}><strong>{row.label}</strong> · {row.stayText}</p>)}
            <p>{lidStayScope} <a href={springLidStay.manual}>Sugatsune installation manual</a></p>
            <p>Everbilt {everbiltLidSupport.model} · {everbiltLidSupport.scope} <a href={everbiltLidSupport.listing}>Home Depot listing</a></p>
          </section>
        )}
        {!!lidStayFitSchedule.length && (
          <section>
            <h2>Folding lid stay fit</h2>
            {lidStayFitSchedule.map((row) => (
              <div key={row.id}>
                <p><strong>{row.label}</strong> · {row.result}</p>
                <p>{row.settings}</p>
                {row.sourceNote && <p>{row.sourceNote}</p>}
                {row.source && <p><a href={row.source.listing}>Home Depot reference</a> · <a href={row.source.manual}>Installation drawing</a></p>}
              </div>
            ))}
            <p>{lidStayFitScope}</p>
          </section>
        )}
        {exportGuide.connectorPlans.length > 0 && <section><h2>A21Z connector plans</h2><pre className="print-cut-details attachment-print">{connectorGuideText(exportGuide, false)}</pre></section>}
        <BanquetteConstructionAppendix project={exportGuide} />
        <h2>Tools and setup checklist</h2>
        <p>
          Documented selections support capabilities, not safe operation,
          ownership or current stock. Check the actual tool, blade/bit,
          instructions and work setup.
        </p>
        <ul>
          {printToolRequirements.map((row) => (
            <li key={row.capability}>
              {row.name} · {row.necessity} ·{" "}
              {row.status === "supported"
                ? "documented selection reviewed"
                : "tool selection unresolved"}
              {` · ${toolOnHand(ownedTools, row.capability) ?? "no owned tool recorded"}`}
              {row.condition ? ` · ${row.condition}` : ""}
            </li>
          ))}
        </ul>
        <h2>Shopping list</h2>
        <PricingSummary coverage={pricing} printable />
        <ul>
          {rows.map((r) => (
              <li key={r.id}>
                {r.quantity} {purchaseUnitLabel(material(r.id).unit, r.quantity)} × {materialStockDisplayName(r.id)}
                {r.onHandStockUnits > 0 && ` · ${r.onHandStockUnits} ${r.onHandStockUnits === 1 ? "source" : "sources"} on hand`}
                {r.packCount > 1
                  ? ` · ${r.physicalStockUnits} individual items needed; ${r.packCount} per purchase unit; ${r.surplusStockUnits} spare`
                  : ""}
              </li>
          ))}
        </ul>
        {rows.map((row) => (
          <SheetLayouts
            key={row.id}
            row={row}
            project={exportGuide}
            printable
          />
        ))}
        {printCutSources.groups.size > 0 && <section className="recorded-source-print">
          <h2>Recorded cut-source layouts</h2>
          <p>Saved blank regions and offcuts share their original physical source. Review these coordinates alongside each part's retained cut profile; no chronological cutting sequence is inferred.</p>
          {[...printCutSources.groups.keys()].map((sourceId) => <CutStockLayout key={sourceId} project={exportGuide} sourceId={sourceId} inspection={printCutSources} printable />)}
        </section>}
        {glazingProfiles && <PrintSunliteProfiles review={glazingProfiles} />}
        {glazingTape && <PrintSunliteTape review={glazingTape} />}
        <PrintEdgeBanding groups={bandingGuide} project={project} />
        {glazingEstimate && <SunliteTakeoffPanel estimate={glazingEstimate} />}
        {glazingThermal && glazingEstimate && <PrintSunliteThermal review={glazingThermal} />}
        {glazingMounts.length > 0 && <PrintSunliteMounts project={project} reviews={glazingMounts} />}
        {printRoofBacking.length > 0 && (
          <section>
            <h2>SUNLITE roof seam backing</h2>
            <p>{roofBackingScope}</p>
            <ul>{printRoofBacking.map((line) => <li key={line}>{line}</li>)}</ul>
            <p><a href={sunliteRoofDetail}>Palram roof connector detail</a></p>
          </section>
        )}
        {printVentBacking.length > 0 && (
          <section className="vent-backing-print">
            <h2>Roof vent sash backing</h2>
            <p>{ventBackingScope}</p>
            <ul>{printVentBacking.map((line, index) => <li key={index}>{line}</li>)}</ul>
            <p><a href={ventBackingSource}>Palram SUNLITE installation resources</a></p>
          </section>
        )}
        {project.sections.some(({ recipe }) => recipe?.bins) && <section>
          <h2>Storage bin fit and support</h2>
          <ul>{binShelfGuideLines(project, findings).map((line) => <li key={line}>{line}</li>)}</ul>
        </section>}
        {printPanelBearing.length > 0 && (
          <section>
            <h2>Shelf and seat bearing</h2>
            <p>{panelBearingScope}</p>
            <ul>{printPanelBearing.map((line, index) => <li key={index}>{line}</li>)}</ul>
          </section>
        )}
        {printShelfSag.length > 0 && (
          <section>
            <h2>Shelf sag estimates</h2>
            <p>{shelfSagScope}</p>
            <ul>{printShelfSag.map((line, index) => <li key={index}>{line}</li>)}</ul>
            <p><a href={stiffnessSource}>Panel stiffness reference</a> · <a href={beamSource}>Bending formula</a></p>
          </section>
        )}
        {printShelfDividers.length > 0 && <section>
          <h2>Fitted shelf dividers</h2>
          <ul>{printShelfDividers.map((line, index) => <li key={index}>{line}</li>)}</ul>
          <p><a href={shelfDividerReference}>Kreg bookcase example with offset dividers</a></p>
        </section>}
        {printWoodSupport.length > 0 && (
          <section className="wood-support-print">
            <h2>Wood contact to floor</h2>
            <p>{woodSupportScope}</p>
            <ul>{printWoodSupport.map((line, index) => <li key={index}>{line}</li>)}</ul>
          </section>
        )}
        {printGravityBearing.length > 0 && <section>
          <h2>Vertical bearing loads</h2>
          <p>{gravityBearingScope}</p>
          <p>{woodBearingPressureScope}</p>
          {project.gravityBearingCases?.some(({ uplift }) => uplift) && <p>{bearingUpliftScope}</p>}
          {project.gravityBearingCases?.some(({ incoming }) => incoming?.length) && <p>{bearingTransferScope}</p>}
          {project.gravityBearingCases?.some(({ twoSeat }) => twoSeat) && <p>{twoSeatBearingScope}</p>}
          {project.gravityBearingCases?.some(({ memberDesign }) => memberDesign) && <p>{bearingMemberScope}</p>}
          {project.gravityBearingCases?.some(({ memberDesign }) => memberDesign?.stability) && <p>{beamLateralStabilityScope}</p>}
          {project.gravityBearingCases?.some(({ seatRestraints }) => seatRestraints) && <p>{seatRestraintScope}</p>}
          {project.gravityBearingCases?.some(hasSeatAttachmentScrews) && <p>{elasticFastenerGroupScope}</p>}
          <ul>{printGravityBearing.map((line, index) => <li key={index}>{line}</li>)}</ul>
          <p><a href={gravityBearingSource}>Support polygon equilibrium reference</a>{" · "}<a href={woodBearingPressureSource}>2024 NDS Supplement</a>
            {project.gravityBearingCases?.some(({ incoming }) => incoming?.length) && <>{" · "}<a href={bearingTransferSource}>Force and moment reference</a></>}
            {project.gravityBearingCases?.some(({ uplift }) => uplift) && <>{" · "}<a href={sdwsStrengthReport.url}>IAPMO ER-192 SDWS evaluation</a></>}
            {project.gravityBearingCases?.some(({ twoSeat }) => twoSeat) && <>{" · "}<a href={twoSeatBearingSource}>Linear contact pressure model</a></>}
            {project.gravityBearingCases?.some(({ memberDesign }) => memberDesign) && <>{" · "}<a href={bearingMemberSource}>Elastic beam calculation</a></>}
            {project.gravityBearingCases?.some(({ memberDesign }) => memberDesign?.stability) && <>{" · "}<a href={beamLateralStabilitySource}>2018 NDS Appendix D beam stability</a></>}
            {project.gravityBearingCases?.some(({ seatRestraints }) => seatRestraints) && <>{" · "}<a href={seatRestraintSource}>Seat restraint equilibrium</a></>}
            {project.gravityBearingCases?.some(hasSeatAttachmentScrews) && <>{" · "}<a href={elasticFastenerGroupSource}>Elastic fastener group</a></>}</p>
        </section>}
        {printBearingConnections.length > 0 && (
          <section className="bearing-connections-print">
            <h2>Bearing joints</h2>
            <p>{bearingConnectionScope}</p>
            <ul>{printBearingConnections.map((line, index) => <li key={index}>{line}</li>)}</ul>
          </section>
        )}
        {printRoofValleys.length > 0 && (
          <section className="roof-valley-print">
            <h2>Roof valley membrane cuts</h2>
            <p>{valleyScope}</p>
            <ul>{printRoofValleys.map((line, index) => <li key={index}>{line}</li>)}</ul>
            <p><a href={weatherWatch.instructions}>GAF installation instructions</a>{" · "}
              <a href={valleyFieldGuide}>PNNL valley detail</a></p>
          </section>
        )}
        {printFloorRegisters.length > 0 && (
          <section>
            <h2>Floor register cutting and sealing</h2>
            <p>{floorRegisterScope}</p>
            <ul>{printFloorRegisters.map((line, index) => <li key={index}>{line}</li>)}</ul>
            <p><a href={floorRegisterBoot.specification}>Master Flow boot instructions</a>{" · "}
              <a href={floorRegisterBoot.listing}>Home Depot reference</a>{" · "}
              <a href={floorRegisterBoot.airSeal}>PNNL duct-boot air sealing</a></p>
          </section>
        )}
        {printElectrical.length > 0 && <section>
          <h2>Electrical rough-in and pre-concealment review</h2>
          <ul>{printElectrical.map((line, index) => <li key={index}>{line}</li>)}</ul>
        </section>}
        {printRoughInOverlaps.length > 0 && <section>
          <h2>Rough-in overlaps between trades</h2>
          <ul>{printRoughInOverlaps.map((line, index) => <li key={index}>{line}</li>)}</ul>
        </section>}
        {!!printHvacLayout.length && <section>
          <h2>HVAC duct layout and pre-concealment review</h2>
          <p>{hvacLayoutScope}</p>
          <ul>{printHvacLayout.map((line, index) => <li key={index}>{line}</li>)}</ul>
        </section>}
        {printRoundDuct.length > 0 && <section>
          <h2>Round duct cutting and sealing</h2>
          <p>{roundDuctScope}</p>
          <ul>{printRoundDuct.map((line, index) => <li key={index}>{line}</li>)}</ul>
          <p><a href={roundDuctStock.listing}>Master Flow pipe reference</a>{" · "}
            <a href={roundDuctStock.sealing}>PNNL metal duct sealing</a></p>
        </section>}
        {printOpeningCutouts.length > 0 && <section>
          <h2>{openingCutoutTitle}</h2>
          <p>{openingCutoutInstructions}</p>
          <ul>{printOpeningCutouts.map((line) => <li key={line}>{line}</li>)}</ul>
          <p><a href={openingCutoutReference}>Makita jigsaw instructions for internal cutouts</a></p>
        </section>}
        {printScribeFillers.length > 0 && <section>
          <h2>{scribeFillerTitle}</h2>
          <p>{scribeScope}</p>
          <ul>{printScribeFillers.map((line) => <li key={line}>{line}</li>)}</ul>
          <p><a href={scribeInstallation}>Cabinet filler installation guide</a></p>
        </section>}
        {printCabinetBacking.length > 0 && <section>
          <h2>{cabinetBackingTitle}</h2>
          <p>{cabinetBackingScope}</p>
          <ul>{printCabinetBacking.map((line, index) => <li key={index}>{line}</li>)}</ul>
          <p><a href={cabinetBackingReference}>IKEA ENHET wall preparation guide</a>
            {exportGuide.cabinetBacking?.some(({ fastening }) => fastening) && <> · <a href={cabinetScrewReference}>IKEA ENHET wall cabinet installation guide</a></>}
          </p>
        </section>}
        {printFurnitureBraces.length > 0 && <section>
          <h2>{furnitureBraceTitle}</h2>
          <p>{furnitureBraceScope}</p>
          <ul>{printFurnitureBraces.map((line) => <li key={line}>{line}</li>)}</ul>
          <p><a href={furnitureBraceReference}>Kreg furniture construction example</a></p>
        </section>}
        {printDuctElbows.length > 0 && <section>
          <h2>Round duct elbows</h2>
          <p>{roundDuctElbowScope}</p>
          <ul>{printDuctElbows.map((line) => <li key={line}>{line}</li>)}</ul>
          <p><a href={roundDuctElbowStock.listing}>Master Flow elbow reference</a></p>
        </section>}
        {printDuctSeal.length > 0 && <section>
          <h2>Round duct sealant estimate</h2>
          <p>{roundDuctSealScope}</p>
          <ul>{printDuctSeal.map((line) => <li key={line}>{line}</li>)}</ul>
          <p><a href={roundDuctMastic.listing}>Master Flow sealant reference</a></p>
        </section>}
        {printRoofVents.length > 0 && (
          <section className="roof-vent-flashing-print">
            <h2>Roof vent flashing</h2>
            <p>{roofVentFlashingScope}</p>
            <ul>{printRoofVents.map((line, index) => <li key={index}>{line}</li>)}</ul>
            <p><a href={oateyRoofVentBoot.installation}>Oatey installation guidance</a>{" · "}
              <a href={oateyRoofVentBoot.integration}>PNNL roof penetration detail</a></p>
          </section>
        )}
        {printRimSeals.length > 0 && (
          <section className="rim-air-seal-print">
            <h2>Floor rim foam and air seals</h2>
            <p>{rimSealScope}</p>
            <ul>{printRimSeals.map((line, index) => <li key={index}>{line}</li>)}</ul>
            {[...printRimSealReview.scraps, ...printRimSealReview.sheets, ...printRimSealReview.recordedMaps].map((source) =>
              <RimFoamCutMap key={source.label} source={source} />)}
            <p><a href={rimSealGuide}>PNNL field guide</a>{" · "}<a href={rimFoam.manufacturer}>Owens Corning instructions</a>
              {exportGuide.rimAirSeals?.some(({ input }) => input.edgeSeal) && <>{" · "}
                <a href={rimEdgeSealant.instructions}>DuPont sealant instructions</a></>}</p>
          </section>
        )}
        {printSillGaskets.length > 0 && (
          <section className="sill-gaskets-print">
            <h2>Sill gasket cut plan</h2>
            <p>{sillGasketScope}</p>
            <ul>{printSillGaskets.map((line, index) => <li key={index}>{line}</li>)}</ul>
          </section>
        )}
        {printWindowWalls.length > 0 && (
          <section className="window-wall-print">
            <h2>Window rough framing</h2>
            <p>{windowWallScope} <a href={windowFramingSource}>PNNL window framing</a></p>
            <ul>{printWindowWalls.map(({ section, detail }) => <li key={section.id}>{section.name} · {detail}</li>)}</ul>
          </section>
        )}
        {printPartitions.length > 0 && (
          <section>
            <h2>Interior partition framing</h2>
            <ul>{printPartitions.map(({ name, id, detail, joints, nailing }) => <li key={id}>
              <strong>{name}</strong> · {detail}
              {!!(joints.length + nailing.length) && <ul>{[...joints, ...nailing].map((line) => <li key={line}>{line}</li>)}</ul>}
            </li>)}</ul>
            <p>Confirm the applicable fastening schedule. <a href={partitionIrcSource}>2021 IRC Table R602.3(1), item 17</a></p>
            <ul>{partitionMethods.map(({ label, detail, count, nail }) => <li key={label}>
              {label} · {count} nails per stud end ({nail}). {detail}
            </li>)}</ul>
            <p>{partitionSiteReview}</p>
          </section>
        )}
        {!!printBearingWalls.length && <section className="bearing-walls-print">
          <h2>Bearing wall floor support</h2><p>{bearingPartitionScope}</p>
          {printBearingWalls.map((wall) => <article key={wall.sectionId}><h3>{wall.title}</h3>
            <ul>{floorBearingPartitionLines(exportGuide, wall).map((line) => <li key={line}>{line}</li>)}</ul>
          </article>)}
          <p><a href={bearingPartitionSource}>2021 IRC R502.4 floor framing reference</a></p>
        </section>}
        {!!exportGuide.waterRuns?.length && (
          <section className="water-run-print">
            <h2>Wall water-line schedule</h2>
            <ul>{exportGuide.waterRuns.flatMap((run) => waterRunGuide(exportGuide, run)).map((line, i) => <li key={i}>{line}</li>)}</ul>
            <p><a href={studBoreSource}>Stud boring</a>{" · "}<a href={pipeProtectionSource}>Pipe protection</a>{" · "}<a href={pexInstallation}>SharkBite installation</a></p>
          </section>
        )}
        {!!exportGuide.waterFittings?.length && (
          <section className="water-fitting-print">
            <h2>PEX fittings and insertion marks</h2>
            <ul>{exportGuide.waterFittings.flatMap((fitting) => waterFittingGuide(exportGuide, fitting)).map((line, i) => <li key={i}>{line}</li>)}</ul>
            <p><a href={maxInsertionChart}>Insertion chart</a>{" · "}<a href={maxFittingInstructions}>SharkBite installation</a></p>
          </section>
        )}
        {!!exportGuide.subfloorChecks?.length && (
          <section className="subfloor-support-print">
            <h2>Subfloor support and blocking</h2>
            <ul>{subfloorReport(exportGuide).map((line, index) => <li key={index}>{line}</li>)}</ul>
            <p><a href={subfloorReference.specification}>APA Table 14 and Figure 1</a>{" · "}
              <a href={subfloorReference.code}>2021 IRC floor table (Seattle edition)</a>{" · "}
              <a href={subfloorJointReference.spacing}>APA panel spacing</a></p>
          </section>
        )}
        {!!exportGuide.subfloorAdhesivePlans?.length && (
          <section className="subfloor-adhesive-print">
            <h2>Subfloor adhesive</h2>
            <ul>{subfloorAdhesiveReport(exportGuide).map((line, index) => <li key={index}>{line}</li>)}</ul>
            <p><a href={subfloorAdhesive.specification}>Adhesive instructions</a>{" · "}
              <a href={subfloorAdhesive.apa}>APA glued floor guide</a></p>
          </section>
        )}
        {!!exportGuide.subfloorNailPlans?.length && (
          <section className="subfloor-fasteners-print">
            <h2>Subfloor fasteners</h2>
            <ul>{subfloorFasteningReport(exportGuide).map((line, index) => <li key={index}>{line}</li>)}</ul>
            <p><a href={subfloorReference.specification}>APA fastening schedule</a>{" · "}
              <a href={subfloorNails.specification}>Grip-Rite specifications</a></p>
          </section>
        )}
        {!!printDrywallScrews.length && (
          <section>
            <h2>Drywall screws and backing</h2>
            <ul>{printDrywallScrews.map((line, index) => <li key={index}>{line}</li>)}</ul>
            <p><a href={drywallSpecification}>USG panel specifications</a>{" · "}
              <a href={drywallScrews.specification}>Grip-Rite specifications</a></p>
          </section>
        )}
        {!!printDrywallTape.length && (
          <section>
            <h2>Drywall joint tape</h2>
            <ul>{printDrywallTape.map((line, index) => <li key={index}>{line}</li>)}</ul>
            <p><a href={drywallInstallation}>USG finishing instructions</a>{" · "}
              <a href={drywallJointTape.specification}>USG paper tape specifications</a></p>
          </section>
        )}
        {!!printPostConnections.length && (
          <section>
            <h2>Positive connections at floor posts</h2>
            <ul>{printPostConnections.map((line, index) => <li key={index}>{line}</li>)}</ul>
            <p><a href={floorPostConnectionSource}>2021 R502.9 fastening reference</a>
              {exportGuide.floorPostConnectionEvidence?.some(({ listedCap }) => listedCap) && <> · <a href={floorPostCapSource}>ICC-ES ESR-3096, Table 15</a></>}
              {exportGuide.floorPostConnectionEvidence?.some(({ listedBase }) => listedBase && !concretePostBaseForModel(listedBase.model)) && <> · <a href={floorPostBaseSource}>ICC-ES ESR-3096, Table 13</a></>}
              {exportGuide.pieces.some(({ offcut, material }) => !offcut && material === aba44Standoff.material) && <> · <a href={aba44Standoff.source}>ICC-ES ESR-3096, Table 16</a></>}
              {exportGuide.pieces.some(({ offcut, material }) => !offcut && material === cpt44Standoff.material) && <> · <a href={cpt44Standoff.source}>{cpt44Standoff.revision}</a></>}
              {exportGuide.floorPostConnectionEvidence?.some(({ listedBase }) => listedBase?.model === "CPT44Z" && listedBase.catalogAnchor) &&
                <> · <a href={cpt44AnchorageSource}>{cpt44AnchorageRevision} anchorage</a></>}</p>
          </section>
        )}
        {!!printFloorOpenings.length && (
          <section>
            <h2>Floor opening framing</h2>
            <ul>{printFloorOpenings.map((line, index) => <li key={index}>{line}</li>)}</ul>
            <p><a href={floorOpeningSource}>2021 R502.10 opening framing reference</a></p>
          </section>
        )}
        {!!printJoistCuts.length && (
          <section>
            <h2>Floor joist holes and notches</h2>
            <ul>{printJoistCuts.map((line, index) => <li key={index}>{line}</li>)}</ul>
            <p><a href={floorJoistCutSource}>2021 R502.8 cut reference</a></p>
          </section>
        )}
        {!!printJoistRestraint.length && (
          <section>
            <h2>Joist-end rotation restraint</h2>
            <ul>{printJoistRestraint.map((line, index) => <li key={index}>{line}</li>)}</ul>
            <p><a href={floorJoistRestraintSource}>2021 R502.7 restraint reference</a></p>
          </section>
        )}
        {!!printDeckGuards.length && (
          <section className="floor-load-path-print">
            <h2>Deck guard attachments</h2>
            <ul>{printDeckGuards.map((line, index) => <li key={index}>{line}</li>)}</ul>
          </section>
        )}
        {!!printGuardBays.length && (
          <section className="floor-load-path-print">
            <h2>Deck guard rails and infill</h2>
            <ul>{printGuardBays.map((line, index) => <li key={index}>{line}</li>)}</ul>
          </section>
        )}
        {!!printDeckStairs.length && (
          <section className="floor-load-path-print">
            <h2>Deck stair flights</h2>
            <ul>{printDeckStairs.map((line, index) => <li key={index}>{line}</li>)}</ul>
          </section>
        )}
        {!!printStairLandings.length && (
          <section className="floor-load-path-print">
            <h2>Intermediate stair landings</h2>
            <ul>{printStairLandings.map((line, index) => <li key={index}>{line}</li>)}</ul>
          </section>
        )}
        {!!printFloorPaths.length && (
          <section className="floor-load-path-print">
            <h2>Floor load path</h2>
            <ul>{printFloorPaths.map((line, index) => <li key={index}>{line}</li>)}</ul>
            {exportGuide.floorPostConnectionEvidence?.some(({ lateralPostChecks }) => lateralPostChecks?.length) &&
              <p><a href={floorPostLateralSource}>AWC 2018 NDS beam-column reference</a></p>}
            {exportGuide.floorPostConnectionEvidence?.some(({ lateralPostChecks }) => lateralPostChecks?.some(({ momentPattern }) => momentPattern)) &&
              <p><a href={floorPostMomentPatternSource}>University of Colorado simply supported beam equations</a></p>}
            {exportGuide.floorFootingEvidence?.some(({ concreteCases, lateralStrengthCases }) => concreteCases?.length || lateralStrengthCases?.length) &&
              <p><a href={floorFootingConcreteSource}>ACI 318-19 concrete footing reference</a></p>}
            {exportGuide.floorFootingEvidence?.some(({ soilLateralCases }) => soilLateralCases?.length) &&
              <p><a href={floorFoundationSoilSource}>2021 IBC lateral soil resistance reference</a></p>}
          </section>
        )}
        {!!(exportGuide.subfloorJoistPlans?.length || exportGuide.floorOpeningLoadPlans?.length) && (
          <section className="subfloor-joists-print">
            <h2>{exportGuide.subfloorJoistPlans?.length ? "Joist bearing and span" : "Floor support reactions"}</h2>
            <ul>{subfloorJoistReport(exportGuide).map((line, index) => <li key={index}>{line}</li>)}</ul>
            <p><a href={floorJoistReference.code}>R502.6 and floor joist span table</a>{" · "}
              <a href={floorJoistReference.spanGuide}>AWC span measurement</a>
              {!!(exportGuide.floorOpeningLoadPlans?.length || exportGuide.subfloorJoistPlans?.some(({ load }) => load)) && <>{" · "}<a href={floorJoistLoadSource}>Beam statics reference</a>{" · "}<a href={floorReceiverBearingSource}>Receiving member bearing</a></>}
              {exportGuide.subfloorJoistPlans?.some(({ load }) => load) && <>{" · "}<a href={continuousJoistSource}>Continuous beam analysis reference</a></>}
              {!!exportGuide.floorBeamEvidence?.length && <>{" · "}<a href={floorBeamDesignSource}>AWC wood design values</a>{" · "}
                <a href={floorBeamDeflectionSource}>IRC floor deflection reference</a></>}
              {!!exportGuide.floorSeatEvidence?.length && <>{" · "}<a href={floorSeatDesignSource}>AWC wood bearing provisions</a></>}
              {!!exportGuide.floorJoistSeatEvidence?.length && <>{" · "}<a href={floorJoistSeatSource}>AWC joist bearing reference</a></>}
              {!!exportGuide.floorJoistDesignEvidence?.length && <>{" · "}<a href={floorJoistDesignSource}>AWC joist stability reference</a>
                {!exportGuide.floorBeamEvidence?.length && <>{" · "}<a href={floorBeamDeflectionSource}>IRC floor deflection reference</a></>}</>}
              {!!exportGuide.floorPostEvidence?.length && <>{" · "}<a href={floorPostSource}>AWC column stability equations</a></>}
              {exportGuide.floorPostEvidence?.some(({ bending }) => bending) && <>{" · "}<a href={floorPostEccentricSource}>AWC eccentric end loading § 15.4</a></>}
              {!!exportGuide.floorFootingEvidence?.length && <>{" · "}<a href={floorFootingSource}>2021 IRC soil and footing references</a></>}
              {exportGuide.floorFootingEvidence?.some(({ actionCases }) => actionCases?.length) && <>{" · "}<a href={floorFootingPressureSource}>Rigid-footing soil pressure model</a></>}</p>
          </section>
        )}
        {!!exportGuide.bottomPlateSeals?.length && (
          <section className="bottom-plate-seal-print">
            <h2>Bottom plate air seals</h2>
            <ul>{bottomPlateSealGuide(exportGuide).map((line, index) => <li key={index}>{line}</li>)}</ul>
            <p><a href={bottomPlateSealant.fieldGuide}>PNNL bottom plate guidance</a>{" · "}
              <a href={bottomPlateSealant.specification}>OSI instructions</a></p>
          </section>
        )}
        {!!exportGuide.topPlateSeals?.length && (
          <section className="top-plate-seal-print">
            <h2>Top plate air seals</h2>
            <ul>{topPlateSealGuide(exportGuide).map((line, index) => <li key={index}>{line}</li>)}</ul>
            <p><a href={topPlateSealFieldGuide}>PNNL drywall-to-top-plate guidance</a>{" · "}
              <a href={bottomPlateSealant.specification}>OSI instructions</a></p>
          </section>
        )}
        {!!exportGuide.drywallBottomPlateSeals?.length && <section>
          <h2>Drywall-to-bottom-plate seals</h2>
          <ul>{topPlateSealGuide(exportGuide, "bottom").map((line, index) => <li key={index}>{line}</li>)}</ul>
          <p><a href={drywallPlateDetails.bottom.fieldGuide}>Wall-to-floor air barrier detail</a>{" · "}
            <a href={bottomPlateSealant.specification}>OSI instructions</a></p>
        </section>}
        {!!exportGuide.sinkDrains?.length && (
          <section className="sink-drain-print">
            <h2>Sink drains</h2>
            <ul>{exportGuide.sinkDrains.flatMap((record) => sinkDrainGuide(exportGuide, record)).map((line, i) => <li key={i}>{line}</li>)}</ul>
            <p><a href={sinkTrap.drawing}>Oatey kit drawing</a>{" · "}<a href={sinkTrap.installation}>Installation</a></p>
          </section>
        )}
        {!!exportGuide.waterStops?.length && (
          <section className="water-stop-print">
            <h2>Fixture shutoffs</h2>
            <ul>{exportGuide.waterStops.flatMap((stop) => waterStopGuide(exportGuide, stop)).map((line, i) => <li key={i}>{line}</li>)}</ul>
            <p><a href={waterStop.spec}>SharkBite Max stop specifications</a>{" · "}
              <a href={waterStop.instructions}>Installation</a>{" · "}<a href={waterStop.code}>IRC fixture access reference</a></p>
          </section>
        )}
        {exportGuide.plumbingFixture && <section>
          <h2>Fixture rough-in · {exportGuide.plumbingFixture.name}</h2>
          <ul>{plumbingGuideLines(exportGuide).map((line, i) => <li key={i}>{line}</li>)}</ul>
          {printFixtureMounting && <p><a href={printFixtureMounting.documentUrl}>Manufacturer mounting drawing</a></p>}
        </section>}
        {!!exportGuide.waterPressureTests?.length && (
          <section className="water-pressure-print">
            <h2>Water pressure test records</h2>
            <p>{waterPressureGuideStep}</p>
            {exportGuide.waterPressureTests.map((record) => <div key={record.id}>
              <h3>{record.name}</h3>
              <ul>{waterPressureObservations(record).map((line, index) => <li key={index}>{line}</li>)}</ul>
              <ProjectCodeRows rows={reviewWaterPressure(exportGuide, record).rows} />
            </div>)}
          </section>
        )}
        {!!printWaterSupport.length && (
          <section className="water-support-print">
            <h2>PEX support spacing</h2>
            <ul>{printWaterSupport.map((line, index) => <li key={index}>{line}</li>)}</ul>
            <p><a href={pexInstallation}>RWC PEX support guidance</a>{" · "}
              <a href={waterSupportReference.code}>IRC piping support</a>{" · "}
              <a href={waterSupportReference.instructions}>HoldRite installation</a></p>
          </section>
        )}
        {printOpeningFlashing.length > 0 && (
          <section className="opening-flashing-print">
            <h2>Opening flashing and drainage</h2>
            <p>{openingFlashingScope}</p>
            <ul>{printOpeningFlashing.map((line, i) => <li key={i}>{line}</li>)}</ul>
            <p><a href={flexWrap.instructions}>DuPont installation guide</a>{" · "}<a href={openingAirSealGuide}>PNNL interior air seal</a></p>
          </section>
        )}
        {exportWoodJointDetails.length > 0 && (
          <section className="wood-joint-details-print">
            <h2>Recorded wood joint details</h2>
            <p>{woodJointDecisionScope}</p>
            <ul>{exportWoodJointDetails.map((entry) =>
              <li key={entry.id}>{woodJointDecisionLine(entry)}</li>)}</ul>
          </section>
        )}
        <PrintWoodGlueFaces project={exportGuide} />
        {printTrimSealant.length > 0 && (
          <section className="trim-sealant-sessions-print">
            <h2>Trim sealant work sessions</h2>
            <ul>{printTrimSealant.map((line, index) => <li key={index}>{line}</li>)}</ul>
            <p><a href={trimSealant.specification}>DAP application and coverage</a></p>
          </section>
        )}
        {printPipeAirSeals.length > 0 && <section>
          <h2>Pipe air seals</h2>
          <p>{pipeAirSealScope}</p>
          <ul>{printPipeAirSeals.map((line, index) => <li key={index}>{line}</li>)}</ul>
          <p><a href={pipeAirSealReference}>PNNL pipe air sealing</a> · <a href={openingSilicone.specification}>DAP application and coverage</a></p>
        </section>}
        {printCountertopSeals.length > 0 && <section>
          <h2>Countertop splash seals</h2>
          <p>{countertopSealScope}</p>
          <ul>{printCountertopSeals.map((line, index) => <li key={index}>{line}</li>)}</ul>
          <p><a href={countertopSealant.specification}>GE sealant instructions</a></p>
        </section>}
        {printCasingSeals.length > 0 && (
          <section>
            <h2>Door casing finish seams</h2>
            <ul>{printCasingSeals.map((line, index) => <li key={index}>{line}</li>)}</ul>
            <p><a href={trimSealant.specification}>DAP application and coverage</a></p>
          </section>
        )}
        {printTrimBacking.length > 0 && (
          <section className="trim-backer-rod-print">
            <h2>{printTrimBacking.some(({ hasAirSeal, hasPipeSeal }) => hasAirSeal || hasPipeSeal) ? "Backer rod cut plan" : "Trim backer rod cut plan"}</h2>
            <p>{trimBackerRodScope}{" "}<a href={trimBackerRodInstructions}>Frost King instructions</a></p>
            <ul>{trimBackerRodGuideLines(printTrimBacking).map((line, index) => <li key={index}>{line}</li>)}</ul>
          </section>
        )}
        {printRafterBearing.length > 0 && (
          <section>
            <h2>Greenhouse rafter joints</h2>
            <p>{rafterBearingScope}</p>
            <ul>{printRafterBearing.map((line, index) => <li key={index}>{line}</li>)}</ul>
          </section>
        )}
        {printRoofAttachments.length > 0 && (
          <section>
            <h2>Greenhouse roof attachments</h2>
            <p>{greenhouseAttachmentScope}</p>
            <ul>{printRoofAttachments.map((line, index) => <li key={index}>{line}</li>)}</ul>
          </section>
        )}
        {printBaseCorners.length > 0 && (
          <section className="greenhouse-base-print">
            <h2>Greenhouse base corners</h2>
            <p>{greenhouseBaseScope}</p>
            <ul>{printBaseCorners.map((line, index) => <li key={index}>{line}</li>)}</ul>
          </section>
        )}
        {printFloorBaseJoints.length > 0 && (
          <section>
            <h2>Floor base joist ends</h2>
            <p>{floorBaseConnectionScope}</p>
            <ul>{printFloorBaseJoints.map((line, index) => <li key={index}>{line}</li>)}</ul>
          </section>
        )}
        {printFloorHangers.length > 0 && (
          <section>
            <h2>Floor base hanger plan</h2>
            <p>{floorHangerScope} <a href={floorHangerReport}>ESR-3096 Table 20</a></p>
            <ul>{printFloorHangers.map((line, index) => <li key={index}>{line}</li>)}</ul>
          </section>
        )}
        {exportGuide.projectCode && (
          <section>
            <h2>Project code references</h2>
            <p>Verify applicability with the local authority.</p>
            {exportGuide.projectCode.trades.includes("plumbing") && exportGuide.projectCode.wallVent.inScope === "yes" && exportGuide.projectCode.wallVent.layout && (
              <ul>{ventLayoutGuideLines(exportGuide.projectCode.wallVent.layout).map((line) => <li key={line}>{line}</li>)}</ul>
            )}
            {exportGuide.projectCode.trades.includes("hvac") && exportGuide.projectCode.dryerExhaust?.appliance === "ducted" && (
              <ul>{dryerExhaustGuideLines(exportGuide.projectCode.dryerExhaust).map((line) => <li key={line}>{line}</li>)}</ul>
            )}
            {exportGuide.projectCode.trades.includes("roofing") && exportGuide.projectCode.shingleRoof && (
              <ul>{shingleRoofGuideLines(exportGuide).map((line, index) => <li key={index}>{line}</li>)}</ul>
            )}
            <ProjectCodeRows rows={reviewProjectCode(exportGuide.projectCode, exportGuide).rows} />
          </section>
        )}
        {printSaunaHeater.length > 0 && (
          <section>
            <h2>Sauna heater layout review</h2>
            <p>{saunaHeaterScope}</p>
            <ul>{printSaunaHeater.map((line, index) => <li key={index}>{line}</li>)}</ul>
            <p>{saunaHeaterGuideSources(exportGuide).map(({ label, url }, index) => (
              <span key={url}>{index > 0 && " · "}<a href={url}>{label}</a></span>
            ))}</p>
          </section>
        )}
        {printSaunaVentilation.length > 0 && (
          <section>
            <h2>Sauna ventilation layout</h2>
            <p>{saunaVentScope} <a href={saunaVentReference.url}>U.S. STEEL manual, pp. 10–11</a></p>
            <ul>{printSaunaVentilation.map((line, index) => <li key={index}>{line}</li>)}</ul>
          </section>
        )}
        {printSaunaBench.length > 0 && (
          <section>
            <h2>Sauna seating layout</h2>
            <ul>{printSaunaBench.map((line, index) => <li key={index}>{line}</li>)}</ul>
            <p><a href={cedarbrookBenchInstructions}>Cedarbrook pedestal bench assembly instructions</a></p>
          </section>
        )}
        {printInstallationRoutes.length > 0 && <section>
          <h2>Carry and installation routes</h2>
          <ul>{printInstallationRoutes.map((line, index) => <li key={index}>{line}</li>)}</ul>
          <p><a href={installationRouteReference}>Cabinet installation reference</a></p>
        </section>}
        {printCaseworkTipUp.length > 0 && (
          <section>
            <h2>Casework tip-up and placement</h2>
            <ul>{printCaseworkTipUp.map((line, index) => <li key={index}>{line}</li>)}</ul>
          </section>
        )}
        {printDrawerBalance.length > 0 && <section>
          <h2>{drawerBalanceTitle}</h2>
          <p>{drawerBalanceScope} <a href={drawerBalanceReference}>CPSC furniture stability guidance</a></p>
          <ul>{printDrawerBalance.map((line, index) => <li key={index}>{line}</li>)}</ul>
        </section>}
        {printSaunaBenchTravel.length > 0 && (
          <section>
            <h2>Sauna bench carry-in</h2>
            <ul>{printSaunaBenchTravel.map((line, index) => <li key={index}>{line}</li>)}</ul>
          </section>
        )}
        {printSaunaWalls.length > 0 && (
          <section>
            <h2>Sauna wall insulation coverage</h2>
            <ul>{printSaunaWalls.map((line, index) => <li key={index}>{line}</li>)}</ul>
            <p>{saunaWallCoverageScope}</p>
          </section>
        )}
        {printSaunaCeiling.length > 0 && (
          <section>
            <h2>Sauna ceiling coverage</h2>
            <p>Check these modeled dimensions against the actual ceiling assembly, supports and services.</p>
            <ul>{printSaunaCeiling.map((line, index) => <li key={index}>{line}</li>)}</ul>
          </section>
        )}
        {liningBackingContent && (
          <section>
            <h2>Sauna lining backing</h2>
            {liningBackingContent}
          </section>
        )}
        {printMotions.length > 0 && (
          <section>
            <h2>Motion and clearance</h2>
            <ul>{printMotions.map((line, index) => <li key={index}>{line}</li>)}</ul>
          </section>
        )}
        {printGreenhouseLatch.length > 0 && (
          <section>
            <h2>Greenhouse door latch layout</h2>
            <ul>{printGreenhouseLatch.map((line, index) => <li key={index}>{line}</li>)}</ul>
            <p><a href={everbiltLatch.instructions}>Everbilt 24417 installation instructions</a></p>
          </section>
        )}
        {printDoorSeals.length > 0 && (
          <section>
            <h2>Greenhouse door weatherseal</h2>
            <ul>{printDoorSeals.map((line, index) => <li key={index}>{line}</li>)}</ul>
            <p><a href={doorSeal.instructions}>Frost King installation instructions</a>
              {" · "}<a href={doorSeal.listing}>Home Depot weatherseal</a></p>
          </section>
        )}
        {printDoorStops.length > 0 && (
          <section>
            <h2>Fitted greenhouse door stops</h2>
            <ul>{printDoorStops.map((line, index) => <li key={index}>{line}</li>)}</ul>
          </section>
        )}
        {printRodFits.length > 0 && (
          <section>
            <h2>Closet rod fits</h2>
            <ul>{printRodFits.map((line, index) => <li key={index}>{line}</li>)}</ul>
          </section>
        )}
        {[false, true].map((isTool) => {
          const purchases = supplyPurchases.filter((row) => row.isTool === isTool);
          return purchases.length > 0 && (
          <section key={isTool ? "tools" : "supplies"}>
            <h2>{isTool ? "Tools to buy" : "Hardware and supplies to purchase"}</h2>
            <p>
              {isTool ? "User-chosen tool purchases have a separate cost and capability review." : "User-chosen purchase packs. Verify installation and attachment separately."}
            </p>
            {purchases.map((r) => (
              <div key={r.productId}>
                <h3>
                  {r.quantity} × {r.purchaseUnit} · {r.name}
                </h3>
                <p>
                  {isTool ? "Package highlights: " : "Each pack: "}
                  {r.contents
                    .map(formatSupplyContent)
                    .join("; ") || "contents unresolved"}
                  .
                </p>
                <p>
                  {r.inventory
                    ? `User-recorded ${r.inventory.available} purchase packs at store ${r.inventory.store}, ZIP ${r.inventory.zip}; checked ${r.inventory.checkedAt}`
                    : "Stock unverified"}
                </p>
                {r.offer && (
                  <p>
                    {retailerName(project.retailer)} {r.offer.productId} ·
                    seller {r.offer.seller} · {r.offer.url}
                  </p>
                )}
                <ul>
                  {r.selections.map((s) => (
                    <li key={s.id}>
                      {s.quantity} packs · {s.purpose} · {s.note}
                    </li>
                  ))}
                </ul>
                <ul>
                  {[...r.requirements, ...r.issues].map((text, i) => (
                    <li key={i}>{text}</li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
          );
        })}
        {rows.some((r) => r.rolls.length > 0) && (
          <section>
            <h2>Roll cutting layouts</h2>
            <p>
              Dimensions are inches. X is across the roll; Y is along its length
              from the starting edge. Snip cuts use zero kerf. This is a
              feasible layout, not a minimum-waste guarantee.
            </p>
            {rows.flatMap((r) =>
              r.rolls.map((roll, i) => (
                <div key={`${r.id}-${i}`}>
                  <h3>
                    {material(r.id).name} · Roll {i + 1} · {roll.width} ×{" "}
                    {roll.length} in
                  </h3>
                  <table className="roll-print-table">
                    <thead>
                      <tr>
                        <th>Cut piece</th>
                        <th>Width × length</th>
                        <th>Start X</th>
                        <th>Start Y</th>
                      </tr>
                    </thead>
                    <tbody>
                      {roll.placements.map((c) => (
                        <tr key={c.id}>
                          <td>
                            {partLabel(exportGuide, c.id)} · {c.name}
                          </td>
                          <td>
                            {c.width} × {c.length} in
                          </td>
                          <td>{c.x} in</td>
                          <td>{c.y} in</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )),
            )}
          </section>
        )}
      </article>
    </div>
  );
}
