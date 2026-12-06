import {
  reviewConnectionContact,
  woodBearingSurfaces,
} from "./connectionContacts";
import {
  bearingEdgeDistances,
  bearingUpliftOptions,
  reviewBearingUplift,
  selectedBearingUplift,
  type BearingUpliftOption,
} from "./bearingUplift";
import {
  bearingMemberGeometry,
  bearingMemberSignature,
  reviewBearingMember,
} from "./bearingMemberDesign";
import {
  reviewSeatRestraints,
  seatRestraintContext,
} from "./bearingSeatRestraint";
import { convexHull, type Point2 } from "./convexHull";
import { fastenerReviews, type FastenerReview } from "./fastenings";
import {
  gravityBearingCaseKey,
  gravityBearingCaseNameKey,
  gravityBearingCaseNameSchema,
  gravityBearingCasesSchema,
  gravityBearingInputSchema,
  type GravityBearingCase,
  type GravityBearingInput,
} from "./gravityBearingSchema";
import { bindingHash } from "./ideaBindingState";
import { formatPreciseInches } from "./measurement";
import type { Project, V3 } from "./model";
import { partLabel } from "./partLabels";
import {
  twoSeatBearingGeometry,
  twoSeatBearingPressure,
  validTwoSeatAllowables,
  type TwoSeatBearingGeometry,
} from "./twoSeatBearing";
import {
  reviewWoodSupport,
  woodSupportBreaks,
  type WoodSupportReview,
} from "./woodSupport";
import {
  woodBearingPressure,
  woodBearingRectangle,
  type WoodBearingRectangle,
} from "./woodBearingPressure";

const tolerance = 1e-6;
export const gravityBearingSource =
  "https://lall.stanford.edu/papers/bretl_eqmcut_ieee_tro_projection_2008_08_01_01/pubdata/entry.pdf";
export const gravityBearingScope =
  "Checks vertical equilibrium at one member’s level bearing faces. Include its own weight and all downward forces that act together. Check bearing pressure, member strength, connections, lateral restraint and the supporting structure using the actual loads and conditions.";
export const bearingTransferSource =
  "https://engineeringstatics.org/statically-equivalent-systems.html";
export const bearingTransferScope =
  "Link upper cases that act together. Workshop carries the whole resultant from a sole support path or the reviewed reaction at this member from a two-seat case. Transfers match case names across members. Enter this member’s own weight and any other loads separately.";

export function gravityBearingFindingId({
  pieceId,
  caseName,
}: Pick<GravityBearingCase, "pieceId" | "caseName">) {
  const name = caseName
    ? encodeURIComponent(JSON.stringify(gravityBearingCaseNameKey(caseName)))
    : "";
  return `wood-support-bearing-load-${pieceId}${name ? `/${name}` : ""}`;
}

type Surface = ReturnType<typeof woodBearingSurfaces>[number];
type Footprint =
  | { problem: string }
  | {
      signature: string;
      hull: Point2[];
      supportIds: string[];
      onFloor: boolean;
      pressure?: WoodBearingRectangle;
      twoSeat?: TwoSeatBearingGeometry;
      member?: ReturnType<typeof bearingMemberGeometry>;
      restraints?: ReturnType<typeof seatRestraintContext>;
      upliftOptions: BearingUpliftOption[];
    };

function footprint(
  project: Project,
  wood: WoodSupportReview,
  pieceId: string,
  surface: Surface | undefined,
  screwReviews?: readonly FastenerReview[],
): Footprint {
  const row = wood.get(pieceId);
  if (!row?.geometryAvailable || !surface)
    return {
      problem: "Choose a modeled wood member with a level retained underside.",
    };
  const { piece, onFloor } = row;
  const contacts = surface.contacts.filter((contact) =>
    row.supports.some(({ pieceId }) => pieceId === contact.pieceId),
  );
  const supportIds = [
    ...new Set(contacts.map(({ pieceId }) => pieceId)),
  ].sort();
  if (!onFloor && !supportIds.length)
    return {
      problem:
        "No level wood bearing faces meet this member. Review its supports or hardware.",
    };
  if (row.supports.some(({ pieceId }) => !supportIds.includes(pieceId)))
    return {
      problem: "A sloped contact needs a separate bearing and restraint check.",
    };
  const floor = onFloor
    ? surface.undersides.filter((outline) =>
        outline.every(([, y]) => Math.abs(y) < tolerance),
      )
    : [];
  const outlines = [...floor, ...contacts.map(({ outline }) => outline)];
  const elevation = outlines[0]?.[0][1];
  if (
    elevation === undefined ||
    outlines.some((outline) =>
      outline.some(([, y]) => Math.abs(y - elevation) > tolerance),
    )
  )
    return {
      problem:
        "The bearing faces need to share one level plane for this comparison.",
    };
  const stops = woodSupportBreaks(wood, pieceId);
  if (stops.length)
    return {
      problem: `Check the interrupted contact below ${stops.map((id) => partLabel(project, id)).join(", ")} before counting those supports.`,
    };
  for (const id of supportIds) {
    if (
      reviewConnectionContact(piece, wood.get(id)!.piece, 0).state ===
      "interference"
    )
      return {
        problem: `Resolve the overlap with ${partLabel(project, id)} before counting its bearing area.`,
      };
  }
  const path = new Set([pieceId]);
  for (const id of path) {
    const member = wood.get(id)!;
    if (!member.onFloor)
      member.supports.forEach(({ pieceId }) => path.add(pieceId));
  }
  const moving =
    project.motionPlans?.some(({ memberIds }) =>
      memberIds.some((id) => path.has(id)),
    ) ||
    project.lidHingePlans.some(
      ({ selectedForMotion, moving }) =>
        selectedForMotion && path.has(moving.pieceId),
    );
  if (moving)
    return {
      problem:
        "A moving member in this load path needs a separate check for its use position and restraint.",
    };
  const points = (outline: V3[]) =>
    outline.map(([x, , z]): Point2 => [
      x - piece.position[0],
      z - piece.position[2],
    ]);
  const hull = convexHull(outlines.flatMap(points));
  if (hull.length < 3)
    return { problem: "A positive-area bearing footprint is required." };
  const rounded = (n: number) => Number(n.toFixed(7));
  const contactIdentity = contacts
    .map(({ pieceId, outline }) =>
      JSON.stringify([
        pieceId,
        convexHull(points(outline)).map((point) => point.map(rounded)),
      ]),
    )
    .sort();
  const members = [...path].sort().map((id) => {
    const { piece, onFloor, supports } = wood.get(id)!;
    const {
      material,
      position,
      rotation,
      size,
      cutPlanes,
      rectangularOpenings,
      roundOpenings,
    } = piece;
    return [
      id,
      material,
      position,
      rotation,
      size,
      cutPlanes,
      rectangularOpenings,
      roundOpenings,
      onFloor,
      supports.map(({ pieceId }) => pieceId).sort(),
    ];
  });
  const signature = bindingHash([
    members,
    elevation,
    hull.map((point) => point.map(rounded)),
    contactIdentity,
  ]);
  const pressure =
    !onFloor && contacts.length === 1
      ? woodBearingRectangle(
          project,
          piece,
          wood.get(contacts[0].pieceId)!.piece,
          hull,
          signature,
        )
      : undefined;
  const twoSeat =
    !onFloor && contacts.length === 2
      ? twoSeatBearingGeometry(
          contacts.flatMap(({ pieceId, outline }) => {
            const patch = convexHull(points(outline));
            const rectangle = woodBearingRectangle(
              project,
              piece,
              wood.get(pieceId)!.piece,
              patch,
              signature,
            );
            return rectangle
              ? [
                  {
                    supportId: pieceId,
                    label: partLabel(project, pieceId),
                    outline: patch,
                    rectangle,
                  },
                ]
              : [];
          }),
        )
      : undefined;
  const upliftOptions = pressure
    ? bearingUpliftOptions(
        project,
        piece,
        contacts[0].pieceId,
        hull,
        screwReviews,
      )
    : [];
  const member = twoSeat && bearingMemberGeometry(project, piece, twoSeat);
  return {
    signature,
    hull,
    supportIds,
    onFloor,
    pressure,
    twoSeat,
    member,
    restraints:
      twoSeat && member
        ? seatRestraintContext(project, piece, twoSeat)
        : undefined,
    upliftOptions,
  };
}

export function gravitySeatRestraintSignature(
  geometry: Exclude<Footprint, { problem: string }>,
  cases: NonNullable<GravityBearingInput["seatRestraints"]>,
) {
  if (!geometry.member || !geometry.twoSeat || !geometry.restraints) return;
  const blockGrain = geometry.restraints
    .options()
    .flatMap(({ upper, lower }) => [...upper, ...lower])
    .map(({ pieceId, grainAxis }) => [pieceId, grainAxis] as const)
    .sort(([a], [b]) => a.localeCompare(b));
  const screws = geometry.restraints.screwSignatures(cases);
  return bindingHash([
    geometry.twoSeat.signature,
    geometry.member.restraintSignature(),
    blockGrain,
    ...(screws.length ? [screws] : []),
  ]);
}

export function gravityBearingFootprint(
  project: Project,
  pieceId: string,
  wood = reviewWoodSupport(project),
) {
  return footprint(
    project,
    wood,
    pieceId,
    woodBearingSurfaces(project, new Set([pieceId]))[0],
  );
}

export function calculateGravityBearing(
  hull: Point2[],
  { loads }: GravityBearingInput,
) {
  const total = loads.reduce((sum, { lbf }) => sum + lbf, 0);
  const x = loads.reduce((sum, { lbf, xIn }) => sum + lbf * xIn, 0) / total;
  const z = loads.reduce((sum, { lbf, zIn }) => sum + lbf * zIn, 0) / total;
  // The load resultant must be a convex combination of upward bearing reactions.
  const margin = Math.min(...bearingEdgeDistances(hull, [x, z]));
  return { total, x, z, margin, moment: total * Math.max(0, -margin) };
}

type CaseLoad = GravityBearingInput["loads"][number];
export type BearingIncomingOption = { pieceId: string; label: string } & (
  { load: CaseLoad; signature: string } | { problem: string }
);
type TransferResult =
  | { signature?: string; loads: CaseLoad[]; lines: string[] }
  | { problem: string };

function linkedBearingLoads(
  input: GravityBearingInput,
  options: readonly BearingIncomingOption[],
): TransferResult {
  if (!input.incoming?.length) return { loads: input.loads, lines: [] };
  const selected = [...input.incoming]
    .sort()
    .map((id) => options.find(({ pieceId }) => pieceId === id));
  const unavailable = selected.find((option) => !option || "problem" in option);
  if (selected.some((option) => !option || "problem" in option))
    return {
      problem:
        unavailable && "problem" in unavailable
          ? `${unavailable.label} · ${unavailable.problem}`
          : "A linked upper bearing case is unavailable.",
    };
  const sources = selected.filter(
    (option) => option !== undefined && "load" in option,
  );
  return {
    signature: bindingHash(
      sources.map(({ pieceId, signature }) => [pieceId, signature]),
    ),
    loads: [...input.loads, ...sources.map(({ load }) => load)],
    lines: sources.map(
      ({ label, load }) =>
        `${label} transfers ${Number(load.lbf.toPrecision(6))} lbf at X ${formatPreciseInches(load.xIn)}, Z ${formatPreciseInches(load.zIn)} from this member’s origin.`,
    ),
  };
}

export function gravityBearingLines(
  geometry: Footprint,
  input: GravityBearingInput,
  {
    pressureCurrent = true,
    upliftCurrent = true,
    twoSeatCurrent = true,
    memberCurrent = true,
    restraintsCurrent = true,
  } = {},
) {
  if (input.incoming?.length)
    return {
      state: "unavailable" as const,
      lines: [
        "Resolve the linked upper bearing cases before calculating this load.",
      ],
    };
  if ("problem" in geometry)
    return { state: "unavailable" as const, lines: [geometry.problem] };
  if (
    input.seatRestraints &&
    (!input.twoSeat || input.pressure || input.uplift)
  )
    return {
      state: "restraint-review" as const,
      lines: ["Seat restraint checks need a two-seat bearing case."],
    };
  if (input.memberDesign && (!input.twoSeat || input.pressure || input.uplift))
    return {
      state: "member-review" as const,
      lines: ["Member strength and deflection need a two-seat bearing case."],
    };
  const { total, x, z, margin, moment } = calculateGravityBearing(
    geometry.hull,
    input,
  );
  const load = `${Number(total.toFixed(3))} lbf resultant · X ${formatPreciseInches(x)}, Z ${formatPreciseInches(z)} from the member origin.`;
  if (input.uplift) {
    const uplift = reviewBearingUplift(
      geometry,
      input.uplift,
      total,
      [x, z],
      pressureCurrent ? input.pressure : undefined,
      upliftCurrent,
    );
    return {
      state: uplift.state,
      lines: [
        load,
        ...(margin < -tolerance
          ? [
              `Without the linked tension, the vertical loads create ${Number(moment.toFixed(2))} lbf·in overturning moment about a bearing edge.`,
            ]
          : []),
        ...(!pressureCurrent
          ? [
              "Reconfirm both adjusted bearing allowables for the current grain directions and code basis.",
            ]
          : []),
        ...uplift.lines,
      ],
    };
  }
  if (margin < -tolerance)
    return {
      state: "outside" as const,
      lines: [
        load,
        `${formatPreciseInches(-margin)} beyond a bearing edge · ${Number(moment.toFixed(2))} lbf·in overturning moment about that edge. Bearing alone cannot balance this load. Move the load, extend the bearing, or verify a connection that resists overturning.`,
      ],
    };
  if (margin <= tolerance)
    return {
      state: "edge" as const,
      lines: [
        load,
        "The resultant is on a bearing edge, with no moment margin about that edge. Review the load location and support layout.",
      ],
    };
  const lines = [
    load,
    `${formatPreciseInches(margin)} inside the nearest bearing edge for this load case.`,
  ];
  if (input.twoSeat) {
    if (!geometry.twoSeat)
      return {
        state: "pressure-review" as const,
        lines: [
          ...lines,
          "The reaction calculation requires two separate rectangular wood-to-wood seats on distinct supports.",
        ],
      };
    const result = twoSeatBearingPressure(
      geometry.twoSeat,
      total,
      [x, z],
      input.twoSeat,
      twoSeatCurrent,
    );
    const reactions = "reactions" in result ? result.reactions : undefined;
    if (!reactions)
      return {
        ...result,
        lines: [
          ...lines,
          ...result.lines,
          ...(input.memberDesign
            ? ["Resolve both bearing reactions to compare the member demands."]
            : []),
          ...(input.seatRestraints
            ? [
                "Resolve both bearing reactions before using this transverse restraint case.",
              ]
            : []),
        ],
      };
    const member = input.memberDesign
      ? reviewBearingMember(
          geometry.member,
          input.loads,
          reactions,
          input.memberDesign,
          memberCurrent,
        )
      : undefined;
    const restraint = input.seatRestraints
      ? (geometry.restraints?.review(input.seatRestraints, restraintsCurrent) ??
        reviewSeatRestraints([], input.seatRestraints, restraintsCurrent))
      : undefined;
    const state =
      restraint?.state === "restraint-exceeded" ||
      (member?.state !== "member-exceeded" &&
        restraint?.state === "restraint-review")
        ? restraint.state
        : (member?.state ?? "inside");
    return {
      ...member,
      state,
      lines: [
        ...lines,
        ...result.lines,
        ...(member?.lines ?? []),
        ...(restraint?.lines ?? []),
      ],
      ...(state === "inside" && { reactions }),
    };
  }
  if (!geometry.pressure) {
    return {
      state: pressureCurrent
        ? ("inside" as const)
        : ("pressure-review" as const),
      lines: [
        ...lines,
        geometry.twoSeat
          ? "Record the two-seat stiffness basis and bearing allowables to calculate individual support reactions."
          : "A pressure estimate needs one continuous rectangular contact between two solid-sawn wood members.",
      ],
    };
  }
  const pressure = woodBearingPressure(
    geometry.pressure,
    total,
    [x, z],
    pressureCurrent ? input.pressure : undefined,
  );
  if (!pressureCurrent)
    lines.push(
      "Reconfirm both adjusted bearing allowables for the current grain directions and code basis.",
    );
  const state =
    pressure.state === "exceeded"
      ? "pressure-exceeded"
      : !pressureCurrent || pressure.state !== "full"
        ? "pressure-review"
        : "inside";
  return { state, lines: [...lines, ...pressure.lines] } as const;
}

export function previewGravityBearing(
  geometry: Footprint,
  input: GravityBearingInput,
  options: readonly BearingIncomingOption[],
) {
  const transfer = linkedBearingLoads(input, options);
  if ("problem" in transfer)
    return { state: "unavailable" as const, lines: [transfer.problem] };
  const result = gravityBearingLines(geometry, {
    ...input,
    incoming: undefined,
    loads: transfer.loads,
  });
  return { ...result, lines: [...transfer.lines, ...result.lines] };
}

export function saveGravityBearing(
  project: Project,
  pieceId: string,
  input: GravityBearingInput | null,
  caseName?: string,
) {
  const name =
    caseName === undefined
      ? undefined
      : gravityBearingCaseNameSchema.parse(caseName);
  const key = gravityBearingCaseKey(pieceId, name);
  const matches = (entry: GravityBearingCase) =>
    gravityBearingCaseKey(entry.pieceId, entry.caseName) === key;
  const existing = project.gravityBearingCases?.find(matches);
  if (!input && !existing) return project;
  const cases = (project.gravityBearingCases ?? []).filter(
    (entry) => !matches(entry),
  );
  if (input) {
    const { geometry, incoming } = inspectGravityBearing(
      project,
      pieceId,
      undefined,
      name,
    );
    if ("problem" in geometry) throw Error(geometry.problem);
    const candidate = gravityBearingInputSchema.parse(input);
    const transfer = linkedBearingLoads(candidate, incoming);
    if ("problem" in transfer) throw Error(transfer.problem);
    if (candidate.pressure && !geometry.pressure)
      throw Error(
        "Bearing allowables need one rectangular solid-sawn wood-to-wood contact.",
      );
    if (
      candidate.twoSeat &&
      !validTwoSeatAllowables(geometry.twoSeat, candidate.twoSeat)
    )
      throw Error(
        "Choose two separate rectangular seats and record the allowables for these supports.",
      );
    if (candidate.memberDesign && (!candidate.twoSeat || !geometry.member))
      throw Error(
        "Member strength and deflection need an intact sawn member with two seats along its length.",
      );
    if (
      candidate.seatRestraints &&
      (!candidate.twoSeat || !geometry.restraints)
    )
      throw Error(
        "Transverse restraint needs an intact member on two rectangular wood seats.",
      );
    const uplift =
      candidate.uplift &&
      selectedBearingUplift(geometry.upliftOptions, candidate.uplift);
    if (candidate.uplift && !uplift)
      throw Error(
        "Choose a current withdrawal-only case for a single vertical SDWS screw at the bearing seat.",
      );
    cases.push({
      ...candidate,
      pieceId,
      ...(name && { caseName: existing?.caseName ?? name }),
      signature: geometry.signature,
      ...(candidate.pressure && {
        pressureSignature: geometry.pressure?.signature,
      }),
      ...(candidate.twoSeat && {
        twoSeatSignature: geometry.twoSeat?.signature,
      }),
      ...(candidate.memberDesign && {
        memberDesignSignature: bearingMemberSignature(
          geometry.member,
          candidate.memberDesign,
        ),
      }),
      ...(candidate.seatRestraints && {
        seatRestraintSignature: gravitySeatRestraintSignature(
          geometry,
          candidate.seatRestraints,
        ),
      }),
      ...(uplift && { upliftSignature: uplift.signature }),
      ...(transfer.signature && { incomingSignature: transfer.signature }),
    });
  }
  return {
    ...project,
    gravityBearingCases: gravityBearingCasesSchema.parse(cases),
    guideFingerprint: null,
  };
}

function savedGravityBearing(
  geometry: Footprint,
  entry: GravityBearingCase,
  incoming: readonly BearingIncomingOption[],
) {
  if ("problem" in geometry || geometry.signature !== entry.signature)
    return {
      state: "stale" as const,
      lines: [
        "The bearing geometry or support path changed. Review the load case against the current model.",
        ...("problem" in geometry ? [geometry.problem] : []),
      ],
    };
  const transfer = linkedBearingLoads(entry, incoming);
  if ("problem" in transfer || transfer.signature !== entry.incomingSignature)
    return {
      state: "stale" as const,
      lines: [
        "An upstream bearing case changed or needs review. Reconfirm this load transfer.",
        ...("problem" in transfer ? [transfer.problem] : []),
      ],
    };
  const effective = { ...entry, incoming: undefined, loads: transfer.loads };
  const result = gravityBearingLines(geometry, effective, {
    pressureCurrent:
      !entry.pressure ||
      geometry.pressure?.signature === entry.pressureSignature,
    upliftCurrent:
      !entry.uplift ||
      selectedBearingUplift(geometry.upliftOptions, entry.uplift)?.signature ===
        entry.upliftSignature,
    twoSeatCurrent:
      !entry.twoSeat || geometry.twoSeat?.signature === entry.twoSeatSignature,
    memberCurrent:
      !entry.memberDesign ||
      bearingMemberSignature(geometry.member, entry.memberDesign) ===
        entry.memberDesignSignature,
    restraintsCurrent:
      !entry.seatRestraints ||
      gravitySeatRestraintSignature(geometry, entry.seatRestraints) ===
        entry.seatRestraintSignature,
  });
  return {
    ...result,
    lines: [...transfer.lines, ...result.lines],
    ...(result.state === "inside" && {
      resultant: calculateGravityBearing(geometry.hull, effective),
    }),
  };
}

function bearingCaseContext(
  project: Project,
  wood: WoodSupportReview,
  focusId?: string,
) {
  const cases = project.gravityBearingCases ?? [];
  const entries = new Map(
    cases.map((entry) => [
      gravityBearingCaseKey(entry.pieceId, entry.caseName),
      entry,
    ]),
  );
  const caseMembers = new Set(cases.map(({ pieceId }) => pieceId));
  const targets = new Set(caseMembers);
  if (focusId) targets.add(focusId);
  const surfaces = new Map(
    woodBearingSurfaces(project, targets).map((surface) => [
      surface.piece.id,
      surface,
    ]),
  );
  const screwReviews = cases.some(({ uplift }) => uplift)
    ? fastenerReviews(project)
    : undefined;
  const geometryCache = new Map<string, Footprint>();
  const results = new Map<string, ReturnType<typeof savedGravityBearing>>();
  const visiting = new Set<string>();

  function geometry(id: string) {
    const known = geometryCache.get(id);
    if (known) return known;
    const resolved = footprint(
      project,
      wood,
      id,
      surfaces.get(id),
      screwReviews ?? (id === focusId ? undefined : []),
    );
    geometryCache.set(id, resolved);
    return resolved;
  }

  function transfer(
    targetId: string,
    sourceId: string,
    caseName?: string,
  ): BearingIncomingOption {
    const source = wood.get(sourceId),
      target = wood.get(targetId);
    const key = gravityBearingCaseKey(sourceId, caseName);
    const entry = entries.get(key);
    const label = partLabel(project, sourceId);
    const option = { pieceId: sourceId, label };
    if (!entry || !source || !target)
      return {
        ...option,
        problem: caseName
          ? `The upper member needs a saved “${caseName}” bearing case for this transfer.`
          : "The upper bearing case is unavailable.",
      };
    if (sourceId === targetId || visiting.has(key))
      return {
        ...option,
        problem: "This link would create a circular load transfer.",
      };
    const upper = geometry(sourceId);
    if ("problem" in upper) return { ...option, problem: upper.problem };
    if (
      upper.onFloor ||
      !upper.supportIds.includes(targetId) ||
      (!entry.twoSeat && upper.supportIds.length !== 1)
    )
      return {
        ...option,
        problem:
          "Identify a sole direct bearing path or review the reaction on this member in a two-seat case.",
      };
    const result = saved(entry);
    if (!("resultant" in result) || !result.resultant)
      return {
        ...option,
        problem:
          "Resolve the saved upper bearing comparison before carrying its load down.",
      };
    const seat =
      entry.twoSeat && "reactions" in result
        ? result.reactions?.find(({ supportId }) => supportId === targetId)
        : undefined;
    if (entry.twoSeat && !seat)
      return {
        ...option,
        problem:
          "Review the saved pressure and reaction at this seat before carrying its load down.",
      };
    const { x, z } = seat ?? result.resultant;
    const load = {
      name: `From ${label}`,
      lbf: seat?.lbf ?? result.resultant.total,
      xIn: x + source.piece.position[0] - target.piece.position[0],
      zIn: z + source.piece.position[2] - target.piece.position[2],
    };
    return { ...option, load, signature: bindingHash([entry, load]) };
  }

  function saved(
    entry: GravityBearingCase,
  ): ReturnType<typeof savedGravityBearing> {
    const key = gravityBearingCaseKey(entry.pieceId, entry.caseName);
    const known = results.get(key);
    if (known) return known;
    visiting.add(key);
    const result = savedGravityBearing(
      geometry(entry.pieceId),
      entry,
      (entry.incoming ?? []).map((id) =>
        transfer(entry.pieceId, id, entry.caseName),
      ),
    );
    visiting.delete(key);
    results.set(key, result);
    return result;
  }

  return {
    geometry,
    saved,
    incoming(id: string, caseName?: string) {
      const key = gravityBearingCaseKey(id, caseName);
      const sourceIds = new Set(entries.get(key)?.incoming);
      for (const sourceId of caseMembers) {
        if (
          sourceId !== id &&
          wood.get(sourceId)?.supports.some(({ pieceId }) => pieceId === id)
        )
          sourceIds.add(sourceId);
      }
      visiting.add(key);
      const options = [...sourceIds].map((sourceId) =>
        transfer(id, sourceId, caseName),
      );
      visiting.delete(key);
      return options.sort((a, b) => a.label.localeCompare(b.label));
    },
  };
}

export function inspectGravityBearing(
  project: Project,
  pieceId: string,
  wood = reviewWoodSupport(project),
  caseName?: string,
) {
  const context = bearingCaseContext(project, wood, pieceId);
  const key = gravityBearingCaseKey(pieceId, caseName);
  const entry = project.gravityBearingCases?.find(
    (item) => gravityBearingCaseKey(item.pieceId, item.caseName) === key,
  );
  return {
    geometry: context.geometry(pieceId),
    incoming: context.incoming(pieceId, caseName),
    entry,
    review: entry && context.saved(entry),
    compareCases: () =>
      (project.gravityBearingCases ?? [])
        .filter((item) => item.pieceId === pieceId)
        .map((item) => ({ entry: item, ...context.saved(item) })),
  };
}

export function reviewGravityBearingCases(
  project: Project,
  wood?: WoodSupportReview,
) {
  const cases = project.gravityBearingCases;
  if (!cases?.length) return [];
  const context = bearingCaseContext(
    project,
    wood ?? reviewWoodSupport(project),
  );
  return cases.map((entry) => {
    const geometry = context.geometry(entry.pieceId);
    return {
      entry,
      ...context.saved(entry),
      supportIds: [
        ...new Set([
          ...("supportIds" in geometry ? geometry.supportIds : []),
          ...(entry.seatRestraints?.flatMap(({ upper, lower }) => [
            upper.pieceId,
            lower.pieceId,
          ]) ?? []),
        ]),
      ],
    };
  });
}

export function gravityBearingGuideLines(
  project: Project,
  wood?: WoodSupportReview,
) {
  return reviewGravityBearingCases(project, wood).map(({ entry, lines }) =>
    [
      `${partLabel(project, entry.pieceId)}${entry.caseName ? ` · ${entry.caseName}` : ""} · ${entry.basis}.`,
      ...entry.loads.map(
        ({ name, lbf, xIn, zIn }) =>
          `${name} · ${lbf} lbf at X ${formatPreciseInches(xIn)}, Z ${formatPreciseInches(zIn)}.`,
      ),
      ...lines,
    ].join(" "),
  );
}
