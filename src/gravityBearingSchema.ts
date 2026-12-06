import { z } from "zod";
import {
  floorBeamEvidenceInputSchema,
  woodSeatBearingInputSchema,
} from "./floorBeamSchema";
import { seatRestraintSchema } from "./seatRestraintSchema";
export type { SeatAttachmentScrews, SeatRestraintInput } from "./seatRestraintSchema";

const bearingUpliftSchema = z.strictObject({
  planId: z.uuid(),
  caseName: z.string().trim().min(1).max(100),
  basis: z.string().trim().min(1).max(400),
});
export type BearingUpliftInput = z.infer<typeof bearingUpliftSchema>;

const seatAllowables = z.strictObject({
  supportId: z.uuid(),
  loadedPsi: woodSeatBearingInputSchema.shape.loadedPsi,
  supportPsi: woodSeatBearingInputSchema.shape.supportPsi,
});
const twoSeatBearingSchema = z.strictObject({
  seats: z
    .tuple([seatAllowables, seatAllowables])
    .refine(
      ([a, b]) => a.supportId !== b.supportId,
      "Enter allowables for two distinct supports.",
    ),
  source: woodSeatBearingInputSchema.shape.source,
});
export type TwoSeatBearingInput = z.infer<typeof twoSeatBearingSchema>;

const beamEffectiveLength = z.number().min(0.001).max(12000).optional();
const bearingStabilitySchema = z
  .strictObject({
    adjustedMinModulusPsi: floorBeamEvidenceInputSchema.shape.modulusPsi,
    saggingEffectiveLengthIn: beamEffectiveLength,
    hoggingEffectiveLengthIn: beamEffectiveLength,
    rotationRestraintConfirmed: z.literal(true),
    source: woodSeatBearingInputSchema.shape.source,
  })
  .refine(
    ({ saggingEffectiveLengthIn, hoggingEffectiveLengthIn }) =>
      saggingEffectiveLengthIn !== undefined ||
      hoggingEffectiveLengthIn !== undefined,
    "Enter an effective length for at least one loaded compression edge.",
  );

const bearingMemberSchema = floorBeamEvidenceInputSchema
  .pick({
    bendingPsi: true,
    shearPsi: true,
    modulusPsi: true,
    source: true,
  })
  .partial({ bendingPsi: true, shearPsi: true, modulusPsi: true })
  .extend({
    deflectionIn: z.number().positive().max(1200).optional(),
    stability: bearingStabilitySchema.optional(),
  })
  .refine(
    ({ bendingPsi, shearPsi, modulusPsi, deflectionIn }) =>
      !!bendingPsi === !!shearPsi &&
      !!modulusPsi === !!deflectionIn &&
      (!!bendingPsi || !!modulusPsi),
    "Enter both bending and shear values, or both stiffness and a deflection limit, or both sets.",
  )
  .refine(
    ({ stability, bendingPsi }) => !stability || bendingPsi !== undefined,
    "Beam stability needs a bending design value before the stability adjustment.",
  );
export type BearingMemberInput = z.infer<typeof bearingMemberSchema>;

export const gravityBearingInputSchema = z.strictObject({
  basis: z.string().trim().min(1).max(400),
  pressure: woodSeatBearingInputSchema.optional(),
  uplift: bearingUpliftSchema.optional(),
  twoSeat: twoSeatBearingSchema.optional(),
  seatRestraints: z
    .array(seatRestraintSchema)
    .min(1)
    .max(2)
    .refine(
      (cases) =>
        new Set(cases.map(({ seatId }) => seatId)).size === cases.length,
      "Keep one transverse restraint case per seat.",
    )
    .optional(),
  memberDesign: bearingMemberSchema.optional(),
  incoming: z
    .array(z.uuid())
    .min(1)
    .max(12)
    .refine(
      (ids) => new Set(ids).size === ids.length,
      "Link each upper member once.",
    )
    .optional(),
  loads: z
    .array(
      z.strictObject({
        name: z.string().trim().min(1).max(80),
        lbf: z.number().min(0.001).max(1_000_000),
        xIn: z.number().finite().min(-12000).max(12000),
        zIn: z.number().finite().min(-12000).max(12000),
      }),
    )
    .min(1)
    .max(12),
});
export type GravityBearingInput = z.infer<typeof gravityBearingInputSchema>;

export const gravityBearingCaseNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .refine(
    (name) => !/[\r\n\t]/.test(name) && name.toLowerCase() !== "unnamed case",
    "Enter a distinct case name on one line.",
  );

export function gravityBearingCaseNameKey(caseName?: string) {
  return caseName?.trim().toLowerCase() ?? "";
}

export function gravityBearingCaseKey(pieceId: string, caseName?: string) {
  return JSON.stringify([pieceId, gravityBearingCaseNameKey(caseName)]);
}

const caseSchema = gravityBearingInputSchema
  .extend({
    pieceId: z.string().min(1),
    caseName: gravityBearingCaseNameSchema.optional(),
    signature: z.string().min(1).max(80),
    pressureSignature: z.string().min(1).max(80).optional(),
    upliftSignature: z.string().min(1).max(80).optional(),
    incomingSignature: z.string().min(1).max(80).optional(),
    twoSeatSignature: z.string().min(1).max(80).optional(),
    memberDesignSignature: z.string().min(1).max(80).optional(),
    seatRestraintSignature: z.string().min(1).max(80).optional(),
  })
  .refine(
    (entry) =>
      !!entry.seatRestraints === !!entry.seatRestraintSignature &&
      (!entry.seatRestraints ||
        entry.seatRestraints.every(({ seatId }) =>
          entry.twoSeat?.seats.some(({ supportId }) => supportId === seatId),
        )),
    "Transverse restraints need a current comparison at the corresponding two-seat bearing.",
  )
  .refine(
    (entry) =>
      !!entry.memberDesign === !!entry.memberDesignSignature &&
      (!entry.memberDesign || !!entry.twoSeat),
    "The member comparison needs current two-seat geometry and recorded design values.",
  )
  .refine(
    (entry) => !!entry.pressure === !!entry.pressureSignature,
    "Bearing allowables need a recorded pressure geometry signature.",
  )
  .refine(
    (entry) => !!entry.uplift === !!entry.upliftSignature,
    "The linked screw case needs a recorded comparison signature.",
  )
  .refine(
    (entry) =>
      !!entry.twoSeat === !!entry.twoSeatSignature &&
      (!entry.twoSeat || (!entry.pressure && !entry.uplift)),
    "The two-seat model needs its own contact signature and bearing allowables.",
  )
  .refine(
    (entry) =>
      !!entry.incoming === !!entry.incomingSignature &&
      !entry.incoming?.includes(entry.pieceId),
    "Incoming loads need distinct upper members and a recorded load signature.",
  );
export type GravityBearingCase = z.infer<typeof caseSchema>;

export const gravityBearingCasesSchema = z
  .array(caseSchema)
  .max(128)
  .refine(
    (cases) =>
      new Set(
        cases.map(({ pieceId, caseName }) =>
          gravityBearingCaseKey(pieceId, caseName),
        ),
      ).size === cases.length,
    "Keep case names unique on each member.",
  );
