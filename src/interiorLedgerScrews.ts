import { Vector3 } from "three";
import { fastenerGroupCentroid } from "./elasticFastenerGroup";
import { fastenerReviews } from "./fastenings";
import { floorBearingTolerance as epsilon, levelFloorMember } from "./floorBearingSeats";
import type { InteriorLedgerInput, InteriorLedgerScrewLink } from "./interiorLedgerSchema";
import type { Project } from "./model";
import { sdwsGroupAxes } from "./sdwsElasticShear";
import { currentSdwsStrengthInput, evaluateSdwsStrength, supportsSdwsStrength } from "./sdwsStrength";
import type { SdwsStrengthInput } from "./sdwsStrengthSchema";

type LedgerScrewGeometry = {
  backingId: string;
  lengthIn: number;
  projectionIn: number;
  seats: readonly { stationIn: number; offsetIn: number; force: number; minimumForce: number }[];
};
type Review = { state: "verify" | "exceeded" | "within"; lines: string[] };
const verify = (issue: string): Review => ({ state: "verify", lines: [issue] });
const amount = (value: number) => Number(value.toPrecision(6));
const eligibleCase = ({ lateralDirection, lateralLbf, withdrawalLbf, eccentric }: SdwsStrengthInput["cases"][number]) =>
  lateralDirection === "perpendicular" && lateralLbf > 0 && withdrawalLbf === 0 && !!eccentric;
type PryingCouple = NonNullable<NonNullable<SdwsStrengthInput["cases"][number]["eccentric"]>["pryingCouple"]>;

export const interiorLedgerScrewScope = "Uses the saved SDWS case for the exact ledger-to-backing group. The ledger reactions replace the saved trial force and load line. The cited design must cover out-of-plane roll and local wood failure together with shear. For varying seat forces, the comparison combines maximum vertical force and roll with either sign of the maximum in-plane moment.";

export function interiorLedgerScrewOptions(project: Project, ledgerId: string, backingId?: string) {
  return project.fastenerPlans.flatMap((plan) => {
    if (plan.head.pieceId !== ledgerId || backingId && plan.receiver.pieceId !== backingId ||
      plan.locations.length < 2 || !supportsSdwsStrength(plan.productId) || !plan.sdwsStrength?.input.group) return [];
    return plan.sdwsStrength.input.cases.filter(eligibleCase).map(({ name }) => ({
      planId: plan.id, backingId: plan.receiver.pieceId, caseName: name, label: `${plan.label} · ${name}`,
    }));
  });
}

function hasSharedLedgerRestraint(project: Project, ledgerId: string, couple: PryingCouple) {
  const anchor = couple.tensionAnchor?.planId, bearing = couple.compressionBearing?.supportId;
  if (!anchor && !bearing) return false;
  const active = new Set(project.pieces.filter(({ offcut }) => !offcut).map(({ id }) => id));
  return project.interiorLedgerEvidence?.some((peer) => {
    if (peer.ledgerId === ledgerId || !peer.screws || !active.has(peer.ledgerId)) return false;
    const peerPlan = project.fastenerPlans.find(({ id }) => id === peer.screws?.planId);
    const peerCouple = peerPlan?.sdwsStrength?.input.cases.find(({ name }) => name === peer.screws?.caseName)?.eccentric?.pryingCouple;
    return !!(anchor && peerCouple?.tensionAnchor?.planId === anchor ||
      bearing && peerCouple?.compressionBearing?.supportId === bearing);
  }) ?? false;
}

function screwActions(geometry: LedgerScrewGeometry, centeredDeadLbf: number, centroidIn: number) {
  const centeredMoment = centeredDeadLbf * (geometry.lengthIn / 2 - centroidIn);
  const total = geometry.seats.reduce((sum, { force, minimumForce, stationIn, offsetIn }) => {
    const arm = stationIn - centroidIn;
    const a = arm * minimumForce, b = arm * force;
    return { vertical: sum.vertical + force, roll: sum.roll + force * offsetIn,
      low: sum.low + Math.min(a, b), high: sum.high + Math.max(a, b) };
  }, { vertical: centeredDeadLbf, roll: centeredDeadLbf * geometry.projectionIn / 2, low: centeredMoment, high: centeredMoment });
  const variable = geometry.seats.some(({ force, minimumForce }) => force - minimumForce > epsilon);
  const peak = Math.max(Math.abs(total.low), Math.abs(total.high));
  // For fixed geometry, the squared screw shear has a direct-load term, a torsion term, and their product.
  // Either sign at the largest moment and vertical force bounds every smaller concurrent combination.
  const planeMoments = variable && peak > epsilon ? [-peak, peak] : [total.high];
  return { ...total, variable, planeMoments };
}

export function reviewInteriorLedgerScrews(project: Project, ledgerId: string, geometry: LedgerScrewGeometry,
  centeredDeadLbf: InteriorLedgerInput["centeredDeadLbf"], link: InteriorLedgerScrewLink): Review {
  const selected = interiorLedgerScrewOptions(project, ledgerId, geometry.backingId).find(({ planId, caseName }) =>
    planId === link.planId && caseName === link.caseName);
  if (!selected) return verify("Select a saved lateral-only eccentric SDWS group case on this ledger and backing.");
  const fasteners = fastenerReviews(project).find(({ plan }) => plan.id === link.planId);
  const input = fasteners && currentSdwsStrengthInput(project, fasteners);
  const prior = input?.cases.find(({ name }) => name === link.caseName);
  if (!fasteners || fasteners.state !== "path-reviewed" || !input?.group || !prior?.eccentric)
    return verify(`${selected.label} · Reconfirm the measured screw paths and saved load case.`);
  if (prior.eccentric.pryingCouple && hasSharedLedgerRestraint(project, ledgerId, prior.eccentric.pryingCouple))
    return verify(`${selected.label} · Another linked ledger uses this tension anchor or compression support. Document the combined ledger reactions on the shared restraint.`);
  if (prior.netTension)
    return verify(`${selected.label} · This saved case uses separate net-section tension demands. Document those demands for the ledger attachment before using this link.`);
  const ledger = project.pieces.find(({ id }) => id === ledgerId);
  const backing = project.pieces.find(({ id }) => id === geometry.backingId);
  const frame = ledger && levelFloorMember(ledger);
  const axes = sdwsGroupAxes(project, fasteners);
  const points = fasteners.locations.flatMap(({ receiverEnterWorld }) => receiverEnterWorld ? [receiverEnterWorld] : []);
  if (!frame || !backing || !axes || points.length !== fasteners.locations.length)
    return verify(`${selected.label} · Resolve the measured screw entry points on the ledger backing face.`);
  const side = Math.sign(new Vector3(...backing.position).sub(frame.origin).dot(frame.across));
  const normal = frame.across.clone().multiplyScalar(side);
  const down = -axes.perpendicular[1];
  if (new Vector3(...axes.normal).dot(normal) < 1 - epsilon || Math.abs(down) < 1 - epsilon ||
    points.some((point) => Math.abs(new Vector3(...point).sub(frame.origin).dot(normal) - frame.wide / 2) > epsilon))
    return verify(`${selected.label} · Use screws directed from the ledger square into the backing face, with vertical shear across its grain.`);
  const centroidIn = new Vector3(...fastenerGroupCentroid(points)).sub(frame.origin).dot(frame.direction);
  const demand = screwActions(geometry, centeredDeadLbf, centroidIn);
  if (!(demand.vertical > epsilon)) return verify("Resolve the downward reactions for the linked group.");
  const results = demand.planeMoments.map((moment, index) => {
    const name = demand.planeMoments.length === 1 ? "Ledger reactions" : `Ledger envelope ${index + 1}`;
    const eccentric = { ...prior.eccentric!,
      loadSense: down > 0 ? "positive" as const : "negative" as const,
      offsetIn: frame.direction.clone().multiplyScalar(moment / demand.vertical).addScaledVector(normal, -demand.roll / demand.vertical).toArray(),
    };
    const beamShear = prior.beamShear && { ...prior.beamShear, members: prior.beamShear.members.map((member) => ({
      ...member, demandLbf: Math.max(member.demandLbf, demand.vertical),
    })) };
    return evaluateSdwsStrength(project, fasteners, { ...input, cases: [{
      ...prior, name, lateralLbf: demand.vertical, eccentric, ...(beamShear && { beamShear }),
    }] });
  });
  const state = results.some((result) => result.state === "exceeded") ? "exceeded"
    : results.every((result) => result.state === "within") ? "within" : "verify";
  return { state, lines: [
    `Linked SDWS group ${selected.label} · screw centroid ${amount(centroidIn)} in from ledger start.`,
    `At the screw centroid · ${amount(demand.vertical)} lbf maximum vertical shear · ${amount(demand.roll)} lbf·in roll · ${amount(demand.low)} to ${amount(demand.high)} lbf·in in-plane moment by ledger station.`,
    ...(demand.variable ? ["Variable seats use a conservative shear and moment envelope."] : []),
    ...new Set(results.flatMap(({ lines, issues }) => [...lines, ...issues])),
  ] };
}
