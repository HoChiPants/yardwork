import {
  beamLateralStability,
  beamSlendernessLimit,
} from "./beamLateralStability";
import { connectorPhysicalIntent } from "./connectorIntent";
import { fastenerPhysicalIntent } from "./fastenerIntent";
import { floorBearingTolerance, levelFloorMember } from "./floorBearingSeats";
import { elasticBearingPointEffects } from "./floorJoistElastic";
import type {
  BearingMemberInput,
  GravityBearingInput,
} from "./gravityBearingSchema";
import { bindingHash } from "./ideaBindingState";
import type { Piece, Project } from "./model";
import { stockAxes } from "./stockAxes";
import { pieceThroughOpenings } from "./throughOpenings";
import type { SeatReaction, TwoSeatBearingGeometry } from "./twoSeatBearing";
import { bearingGrain } from "./woodBearingPressure";

export const bearingMemberSource =
  "https://mechref.engr.illinois.edu/sol/deflection.html";
export const bearingMemberScope =
  "Compares selected planar strength or elastic deflection limits for this gravity case in one intact sawn member. The bearing reactions act as simple supports at their calculated load lines. Deflection is relative to the line between those supports and includes the member ends. Verify the bearing model, lateral restraint, support movement, shear deformation and long-term deflection separately.";

const tolerance = floorBearingTolerance;

export function bearingMemberGeometry(
  project: Project,
  piece: Piece,
  bearing: TwoSeatBearingGeometry,
) {
  if (piece.cutPlanes.length || pieceThroughOpenings(piece).length) return;
  const grain = bearingGrain(piece);
  const frame = levelFloorMember(piece);
  if (!frame || grain.axis !== stockAxes(piece).length) return;
  const { long, wide, direction, across, depthAxis } = frame;
  const depth = piece.size[depthAxis];
  const station = (x: number, z: number) =>
    long / 2 + x * direction.x + z * direction.z;
  const offset = (x: number, z: number) => x * across.x + z * across.z;
  const [a, b] = bearing.seats.map(({ outline }) => {
    const stations = outline.map(([x, z]) => station(x, z));
    return { start: Math.min(...stations), end: Math.max(...stations) };
  });
  if (a.end + tolerance >= b.start && b.end + tolerance >= a.start) return;
  let restraintSignature: string | undefined;
  return {
    long,
    wide,
    depth,
    station,
    offset,
    restraintSignature: () =>
      (restraintSignature ??= bearingRestraintSignature(project, piece)),
    signature: bindingHash([
      bearing.signature,
      grain.axis,
      depthAxis,
      long,
      wide,
      depth,
    ]),
  };
}

type MemberGeometry = NonNullable<ReturnType<typeof bearingMemberGeometry>>;

export type BearingMemberActions = ReturnType<
  typeof elasticBearingPointEffects
>;

export function rectangularBearingDemand(
  actions: BearingMemberActions,
  width: number,
  depth: number,
  modulusPsi?: number,
) {
  const area = width * depth;
  const sectionModulus = (area * depth) / 6;
  const inertia = (area * depth ** 2) / 12;
  return {
    sectionModulus,
    inertia,
    bendingPsi: Math.max(actions.positive, actions.negative) / sectionModulus,
    shearPsi: (1.5 * actions.shear) / area,
    flexuralDeflectionIn: modulusPsi
      ? actions.deflection / (modulusPsi * inertia)
      : undefined,
  };
}

function bearingRestraintSignature(project: Project, member: Piece) {
  const radius = Math.hypot(...member.size) / 2;
  const nearby = project.pieces.filter(
    (piece) =>
      !piece.offcut &&
      Math.hypot(
        ...piece.position.map((axis, index) => axis - member.position[index]),
      ) <=
        radius + Math.hypot(...piece.size) / 2 + tolerance,
  );
  nearby.sort((a, b) => a.id.localeCompare(b.id));
  const ids = new Set(nearby.map(({ id }) => id));
  return bindingHash([
    nearby.map((piece) => [
      piece.id,
      piece.material,
      piece.position,
      piece.rotation,
      piece.size,
      piece.cutPlanes,
      pieceThroughOpenings(piece),
    ]),
    project.fastenerPlans
      .filter(
        ({ head, receiver }) =>
          ids.has(head.pieceId) || ids.has(receiver.pieceId),
      )
      .map(fastenerPhysicalIntent),
    project.connectorPlans
      .filter(
        ({ base, post }) => ids.has(base.pieceId) || ids.has(post.pieceId),
      )
      .map(connectorPhysicalIntent),
    project.motionPlans?.filter(({ memberIds }) =>
      memberIds.some((id) => ids.has(id)),
    ),
    project.lidHingePlans.filter(
      ({ selectedForMotion, moving }) =>
        selectedForMotion && ids.has(moving.pieceId),
    ),
  ]);
}

export function bearingMemberSignature(
  geometry: MemberGeometry | undefined,
  design: BearingMemberInput,
) {
  if (!geometry) return;
  return design.stability
    ? bindingHash([geometry.signature, geometry.restraintSignature()])
    : geometry.signature;
}

export function reviewBearingMember(
  geometry: MemberGeometry | undefined,
  loads: GravityBearingInput["loads"],
  seatReactions: SeatReaction[],
  design: BearingMemberInput,
  current: boolean,
) {
  const review = (reason: string) => ({
    state: "member-review" as const,
    lines: [reason],
  });
  if (!geometry)
    return review(
      "The member comparison needs intact, level rectangular sawn lumber with confirmed grain direction and two bearing seats separated along its length.",
    );
  if (!current)
    return review(
      design.stability
        ? "Reconfirm the lateral restraint and member design values for the current beam, nearby framing, attachments and code basis."
        : "Reconfirm the member design values and deflection limit for the current geometry and code basis.",
    );

  const { long, wide, depth, station, offset } = geometry;
  const actions = [
    ...loads.map(({ lbf, xIn, zIn }) => ({ force: -lbf, x: xIn, z: zIn })),
    ...seatReactions.map(({ lbf, x, z }) => ({ force: lbf, x, z })),
  ].map(({ force, x, z }) => ({
    force,
    station: station(x, z),
    offset: offset(x, z),
  }));
  if (actions.some((action) => Math.abs(action.offset) > tolerance))
    return review(
      "The case needs a torsion review. Each load and bearing reaction must act in the vertical plane through the member centerline for this comparison.",
    );
  if (
    actions.some(
      (action) =>
        action.station < -tolerance || action.station > long + tolerance,
    )
  )
    return review(
      "The member comparison needs all gravity forces and reactions to act within the modeled member length. Check the location and load path of any force beyond the end.",
    );
  const [first, last, ...remaining] = actions
    .filter(({ force }) => force > 0)
    .sort((a, b) => a.station - b.station);
  if (
    !first ||
    !last ||
    remaining.length ||
    last.station - first.station <= tolerance
  )
    return review(
      "Two separated compression reactions are needed to compare member strength and deflection.",
    );
  const total = first.force + last.force;
  const forceResidual = actions.reduce((sum, action) => sum + action.force, 0);
  const momentResidual = actions.reduce(
    (sum, action) => sum + action.force * action.station,
    0,
  );
  if (
    Math.abs(forceResidual) > total * 1e-8 ||
    Math.abs(momentResidual) > total * long * 1e-8
  )
    return review(
      "The recorded forces do not balance at their load lines. Review the two-seat reaction model.",
    );

  const bounded = (at: number) => Math.min(long, Math.max(0, at));
  const demands = elasticBearingPointEffects(
    long,
    [bounded(first.station), bounded(last.station)],
    actions
      .filter(({ force }) => force < 0)
      .map(({ station: at, force }) => ({
        station: bounded(at),
        force: -force,
      })),
    [first.force, last.force],
  );
  const { bendingPsi, shearPsi, modulusPsi, deflectionIn, stability } = design;
  const section = rectangularBearingDemand(demands, wide, depth, modulusPsi);
  const show = (value: number) => Number(value.toPrecision(5));
  const stabilityLines: string[] = [];
  let stabilityReview = false;
  let slendernessExceeded = false;
  const limits: {
    name: string;
    value: number;
    allowable: number;
    unit: string;
    calculated?: true;
  }[] = [];
  if (bendingPsi !== undefined && shearPsi !== undefined) {
    if (!stability) {
      limits.push({
        name: "Bending",
        value: section.bendingPsi,
        allowable: bendingPsi,
        unit: "psi",
      });
    } else if (wide > depth + tolerance) {
      stabilityReview = true;
      stabilityLines.push(
        "The beam stability calculation needs an edgewise or square sawn section. Review flat-use bending and restraint.",
      );
    } else {
      stabilityLines.push(
        `2018 NDS beam stability · Fᵦ before stability ${show(bendingPsi)} psi · adjusted Eₘᵢₙ ${show(stability.adjustedMinModulusPsi)} psi · ${stability.source}.`,
      );
      const directions = [
        {
          name: "Sagging",
          edge: "top",
          moment: demands.positive,
          length: stability.saggingEffectiveLengthIn,
        },
        {
          name: "Hogging",
          edge: "bottom",
          moment: demands.negative,
          length: stability.hoggingEffectiveLengthIn,
        },
      ];
      for (const { name, edge, moment, length } of directions) {
        if (moment <= total * long * 1e-10) continue;
        if (length === undefined) {
          stabilityReview = true;
          stabilityLines.push(
            `${name} puts the ${edge} edge in compression. Record its governing effective length to compare bending.`,
          );
          continue;
        }
        const buckling = beamLateralStability(
          wide,
          depth,
          length,
          stability.adjustedMinModulusPsi,
          bendingPsi,
        );
        if (buckling.slenderness > beamSlendernessLimit * (1 + 1e-10)) {
          slendernessExceeded = true;
          stabilityLines.push(
            `${name} stability · ${show(length)} in effective length · Rᵦ ${show(buckling.slenderness)} exceeds limit of ${beamSlendernessLimit}.`,
          );
          continue;
        }
        if (
          !Number.isFinite(buckling.allowablePsi) ||
          buckling.allowablePsi <= 0
        ) {
          stabilityReview = true;
          stabilityLines.push(
            `${name} stability did not produce a finite positive bending limit. Review the adjusted Eₘᵢₙ and effective length.`,
          );
          continue;
        }
        stabilityLines.push(
          `${name} stability · ${show(length)} in effective length · Rᵦ ${show(buckling.slenderness)} · FᵦE ${show(buckling.elasticBucklingPsi)} psi · Cₗ ${show(buckling.factor)}.`,
        );
        limits.push({
          name: `${name} bending`,
          value: moment / section.sectionModulus,
          allowable: buckling.allowablePsi,
          unit: "psi",
          calculated: true,
        });
      }
    }
    limits.push({
      name: "Shear",
      value: section.shearPsi,
      allowable: shearPsi,
      unit: "psi",
    });
  }
  if (
    section.flexuralDeflectionIn !== undefined &&
    deflectionIn !== undefined
  ) {
    limits.push({
      name: "Flexural deflection",
      value: section.flexuralDeflectionIn,
      allowable: deflectionIn,
      unit: "in",
    });
  }
  if (!limits.length || limits.some(({ value }) => !Number.isFinite(value)))
    return review(
      "Enter applicable member design values and limits to calculate finite demands.",
    );
  const limit = (value: number, allowable: number) =>
    value > allowable * (1 + 1e-10);
  const exceeded =
    slendernessExceeded ||
    limits.some(({ value, allowable }) => limit(value, allowable));
  return {
    memberActions: demands,
    state: exceeded
      ? ("member-exceeded" as const)
      : stabilityReview
        ? ("member-review" as const)
        : ("inside" as const),
    lines: [
      `Sawn member comparison · ${show(wide)} in wide × ${show(depth)} in deep · ${show(last.station - first.station)} in between reaction lines${modulusPsi ? ` · E ${modulusPsi} psi` : ""} · ${design.source}.`,
      `Peak sagging moment ${show(demands.positive)} lbf·in · peak hogging moment ${show(demands.negative)} lbf·in · peak shear ${show(demands.shear)} lbf.`,
      ...stabilityLines,
      ...limits.map(
        ({ name, value, allowable, unit, calculated }) =>
          `${name} ${show(value)} ${unit} vs ${calculated ? show(allowable) : allowable} ${unit} ${calculated ? "stability-adjusted" : "entered"} limit · ${limit(value, allowable) ? "exceeds limit" : "within limit"}.`,
      ),
    ],
  };
}
