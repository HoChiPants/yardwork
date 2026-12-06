import { z } from "zod";
import { materialIds } from "./materialIds";
const dimension = z.number().finite().min(0.125).max(240);
export const shelfBinsSchema = z.object({
  width: dimension,
  depth: dimension,
  height: dimension,
  count: z.number().int().min(1).max(60),
  clearance: z.number().finite().min(0).max(12),
});
export type ShelfBins = z.infer<typeof shelfBinsSchema>;
export const moduleRecipeSchema = z
  .object({
    entryId: z.string().uuid().optional(),
    kind: z.enum(["bench", "workbench", "cabinet", "shelf", "frame", "panel"]),
    name: z.string().min(1).max(80),
    width: dimension,
    height: dimension,
    depth: dimension,
    position: z.tuple([
      z.number().finite().min(-1200).max(1200),
      z.number().finite().min(0).max(1200),
      z.number().finite().min(-1200).max(1200),
    ]),
    yaw: z.number().finite().min(-180).max(180),
    frameMaterial: z.enum(materialIds),
    panelMaterial: z.enum(materialIds),
    backHeight: z.number().finite().min(0).max(48),
    levels: z.number().int().min(1).max(6),
    shelfRails: z.literal(true).optional(),
    shelfElevations: z.record(z.string().regex(/^[1-5]$/), dimension).optional(),
    bins: shelfBinsSchema.optional(),
    storage: z.boolean().default(false),
    openingLid: z.boolean().default(false),
    lidOpen: z.boolean().default(false),
  })
  .superRefine((m, ctx) => {
    if (m.shelfElevations && (m.kind !== "shelf" || !m.shelfRails ||
        Object.keys(m.shelfElevations).some((level) => Number(level) >= m.levels)))
      ctx.addIssue({ code: "custom", path: ["shelfElevations"], message: "Set heights for interior shelves only." });
    if (m.bins && (m.kind !== "shelf" || !m.shelfRails || m.levels < 2))
      ctx.addIssue({ code: "custom", path: ["bins"], message: "Storage bins require a framed shelf with a top and at least one interior shelf." });
    if (m.openingLid && (m.kind !== "bench" || !m.storage))
      ctx.addIssue({
        code: "custom",
        message: "An opening seat lid requires a storage bench module.",
      });
    if (m.lidOpen && !m.openingLid)
      ctx.addIssue({
        code: "custom",
        message: "Only an opening lid can be shown open.",
      });
  });
export type ModuleRecipe = z.infer<typeof moduleRecipeSchema>;

const inch = z.number().finite().min(1).max(240),
  positive = z.number().finite().positive().max(120);
const pose = {
  origin: z
    .tuple([z.number().finite(), z.number().finite(), z.number().finite()])
    .default([0, 0, 0]),
  yaw: z.number().finite().min(-180).max(180).default(0),
};
export const greenhouseRoofVentSchema = z.strictObject({
  side: z.enum(["left", "right"]),
  bay: z.number().int().min(1).max(32),
  ridgeOffset: z.number().finite().min(4).max(120),
  length: z.number().finite().min(10).max(60),
});
export type GreenhouseRoofVent = z.infer<typeof greenhouseRoofVentSchema>;
export const defaultGreenhouseRoofVent: GreenhouseRoofVent = {
  side: "right",
  bay: 2,
  ridgeOffset: 8,
  length: 24,
};
export const greenhouseParamsSchema = z.object({
  width: inch.min(48),
  depth: inch.min(48),
  eaveHeight: inch.min(60),
  roofRise: positive.min(6),
  doorWidth: inch.min(18).default(30),
  doorHeight: inch.min(36).default(68),
  rafterSpacing: positive.min(8).max(48).default(24),
  roofVent: greenhouseRoofVentSchema.optional(),
  doorSwing: z.number().min(0).max(90).default(0),
  ...pose,
});
export type GreenhouseParams = z.input<typeof greenhouseParamsSchema>;
export const chickenCoopParamsSchema = z.object({
  width: z.number().finite().min(36).max(96).default(72),
  depth: z.number().finite().min(36).max(84).default(48),
  height: z.number().finite().min(36).max(96).default(48),
  roofRise: z.number().finite().min(6).max(36).default(16),
  rafterSpacing: z.number().finite().min(12).max(24).default(24),
  floorLift: z.number().finite().min(12).max(36).default(24.25),
  hatchWidth: z.number().finite().min(10).max(28).default(14),
  hatchHeight: z.number().finite().min(10).max(32).default(16),
  hatchOffset: z.number().finite().default(0),
  hatchHardware: z.boolean().default(true),
  ramp: z.boolean().default(true),
  rampLength: z.number().finite().min(24).max(96).default(42),
  rampWidth: z.number().finite().min(10).max(30).default(16),
  nestCount: z.number().int().min(0).max(4).default(2),
  nestWidth: z.number().finite().min(10).max(18).default(12),
  nestDepth: z.number().finite().min(10).max(18).default(12),
  nestHeight: z.number().finite().min(10).max(18).default(12),
  roostCount: z.number().int().min(0).max(3).default(1),
  roostHeight: z.number().finite().min(10).max(42).default(20),
  vent: z.boolean().default(true),
  ventWidth: z.number().finite().min(8).max(32).default(18),
  ventHeight: z.number().finite().min(3).max(12).default(6),
  ventMesh: z.boolean().default(true),
  run: z.boolean().default(false),
  runLength: z.number().finite().min(48).max(144).default(72),
  runWidth: z.number().finite().min(36).max(96).optional(),
  runHeight: z.number().finite().min(36).max(84).default(48),
  gateWidth: z.number().finite().min(16).max(36).optional(),
  runMesh: z.boolean().default(true),
  runMeshTop: z.boolean().default(true),
  ...pose,
}).superRefine((p, ctx) => {
  const note = (message: string) => ctx.addIssue({ code: "custom", message });
  if (p.hatchWidth + 2 * Math.abs(p.hatchOffset) >= p.width - 9 || p.hatchHeight > p.height - 5)
    note("The hatch needs room for its jambs and header. Make it smaller or enlarge the coop.");
  if (p.ramp && p.rampLength <= p.floorLift + 2)
    note("The ramp needs to be longer than the floor height so it can reach the ground.");
  if (p.ramp && p.rampWidth + 2 * Math.abs(p.hatchOffset) > p.width - 2)
    note("The ramp needs to fit within the front wall width.");
  if (p.nestCount * p.nestWidth > p.width - 7 || p.nestDepth > p.depth - 10)
    note("The nest boxes need to fit inside the front and side walls. Reduce the box size or count.");
  if (p.vent && p.ventWidth > p.depth - 12)
    note("The vents need room for framing at each end of the side walls. Make the vents narrower.");
  if (p.roostCount && p.roostHeight > p.height - 6)
    note("Lower the roost to leave room above it inside the coop.");
  if (p.run && ((p.runWidth ?? p.width) > p.width || p.runHeight > p.height + p.floorLift ||
      p.runHeight < p.floorLift + p.hatchHeight + 1))
    note("The attached run needs to fit against the coop’s front wall. Reduce its width or height, or enlarge the coop.");
  if (p.run && p.ramp && Math.hypot(p.runLength - 4, p.floorLift) < p.rampLength)
    note("Lengthen the run or shorten the ramp to leave room at the gate.");
  if (p.run && p.hatchWidth + 2 * Math.abs(p.hatchOffset) > (p.runWidth ?? p.width) - 2)
    note("Keep the hatch opening inside the run. Widen the run or move the hatch toward the center.");
  if (p.run && p.ramp && p.rampWidth + 2 * Math.abs(p.hatchOffset) > (p.runWidth ?? p.width) - 9)
    note("Leave space beside the ramp where the run meets the coop. Widen the run or narrow the ramp.");
  if (p.run && p.gateWidth !== undefined && p.gateWidth > (p.runWidth ?? p.width) - 18)
    note("Narrow the gate or widen the run to leave room for its jambs.");
});
export type ChickenCoopParams = z.input<typeof chickenCoopParamsSchema>;
export const saunaParamsSchema = z.object({
  clearWidth: inch.min(48),
  clearDepth: inch.min(48),
  clearHeight: inch.min(72),
  interiorLayerAllowance: z.number().finite().min(0).max(12).default(1.5),
  doorWidth: inch.min(18).default(28),
  doorHeight: inch.min(48).default(72),
  benchWidth: inch.min(24).default(60),
  benchDepth: inch.min(12).default(24),
  benchHeight: inch.min(12).default(36),
  benchOffsetX: z.number().finite().min(-120).max(120).optional(),
  benchRearGap: z.number().finite().min(0).max(240).optional(),
  ...pose,
});
export type SaunaCabinParams = z.input<typeof saunaParamsSchema>;
export const closetParamsSchema = z.object({
  width: inch.min(30),
  depth: inch.min(12),
  height: inch.min(36),
  towerWidth: inch.min(8).default(25),
  leftBayWidth: inch.optional(),
  rightBayWidth: inch.optional(),
  shelfCount: z.number().int().min(1).max(6).default(4),
  rodHeight: z.number().finite().min(6).max(240).optional(),
  ...pose,
});
export type ClosetInsertParams = z.input<typeof closetParamsSchema>;

export const caseworkShelvesParamsSchema = z.object({
  width: inch.min(8),
  depth: inch.min(8),
  height: inch.min(8),
  shelfCount: z.number().int().min(1).max(6).default(3),
  shelfClearance: z.number().finite().min(0).max(2).default(0.25),
  ...pose,
});
export type CaseworkShelvesParams = z.input<typeof caseworkShelvesParamsSchema>;

const selection = z.object({
  materialId: z.enum(materialIds),
  productRegistryRef: z.string().min(1).max(120),
});
const selectionFields = z
  .object({
    frameLumber: selection.optional(),
    ridgeLumber: selection.optional(),
    caseworkPanels: selection.optional(),
    greenhouseGlazing: selection.optional(),
    saunaInsulation: selection.optional(),
    saunaCeilingJoists: selection.optional(),
    saunaCeilingInsulation: selection.optional(),
    saunaInterior: selection.optional(),
    saunaDoor: selection.optional(),
    saunaBench: selection.optional(),
    saunaVaporBarrier: selection.optional(),
    closetRod: selection.optional(),
    closetRodSupport: selection.optional(),
  });
const selections = selectionFields.default({});
export const structureIdeaSchema = z.discriminatedUnion("kind", [
  z.object({
    entryId: z.string().uuid().optional(),
    kind: z.literal("chicken-coop"),
    parameters: chickenCoopParamsSchema,
    selections: z.object({}).default({}),
  }),
  z.object({
    entryId: z.string().uuid().optional(),
    kind: z.literal("casework-shelves"),
    parameters: caseworkShelvesParamsSchema,
    selections,
  }),
  z.object({
    entryId: z.string().uuid().optional(),
    kind: z.literal("greenhouse"),
    parameters: greenhouseParamsSchema,
    selections: selectionFields.extend({ greenhouseBase: selection.optional() }).default({}),
  }),
  z.object({
    entryId: z.string().uuid().optional(),
    kind: z.literal("sauna"),
    parameters: saunaParamsSchema,
    selections,
  }),
  z.object({
    entryId: z.string().uuid().optional(),
    kind: z.literal("closet-insert"),
    parameters: closetParamsSchema,
    selections,
  }),
]);
export type StructureIdea = z.infer<typeof structureIdeaSchema>;
