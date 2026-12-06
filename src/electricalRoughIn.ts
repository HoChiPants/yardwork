import { duplexPlate, duplexReceptacle, electricalSavedBoxIssue, knownElectricalBox, wallCable, wallCableLength } from "./electricalProductEvidence";
import { purchaseCount } from "./purchaseUnits";
import { packStockLengths } from "./stockLengths";
import { productEvidenceLines, wallProductMatches, type WallProductEvidence } from "./wallProductEvidence";
import { wallDrywallFit } from "./wallDrywall";
import { bindingHash } from "./ideaBindingState";
import { formatMeasurement, measureBetween } from "./measurement";
import { framingStockDimensions, material, uid, type Piece, type Project, type V3 } from "./model";
import {
  roughInBoundsTouch, roughInGeometryBounds, roughInProbeHitsSolid, roughInProbes,
  type RoughInFinding, type RoughInGeometry, type RoughInRecord,
} from "./roughIn";
import { electricalDeviceKinds, electricalRoughInSchema, type ElectricalDevice, type ElectricalRoughIn } from "./electricalRoughInSchema";
import { prepareCollisionSolid } from "./solidCollision";
import { inverseRotation, rotate } from "./spatial";
import { pieceThroughOpenings } from "./throughOpenings";

export const electricalScope =
  "Review the drawn layout against the modeled parts and recorded field measurements before concealment. Cable designation and dimensions are supplied by the user.";

export const emptyElectricalLayout = (): ElectricalRoughIn => ({ devices: [], circuits: [], routes: [], fieldReviews: [] });
export const readElectricalLayout = (project: Project) => project.electricalRoughIn ?? emptyElectricalLayout();
const unique = (ids: readonly string[]) => [...new Set(ids)];

const add = (a: V3, b: V3) => a.map((value, i) => value + b[i]) as V3;
const subtract = (a: V3, b: V3) => a.map((value, i) => value - b[i]) as V3;

const pieceGeometry = (piece: Piece) => ({
  id: piece.id, material: piece.material, position: piece.position, rotation: piece.rotation,
  size: piece.size, cutPlanes: piece.cutPlanes ?? [], openings: pieceThroughOpenings(piece),
});

function anchorReference(project: Project, kind: "part" | "section", id: string) {
  if (kind === "part") {
    const part = project.pieces.find((piece) => piece.id === id && !piece.offcut);
    if (part) return {
      origin: part.position, rotation: part.rotation, geometryKey: bindingHash(pieceGeometry(part)),
      partIds: [part.id], sectionIds: project.sections.filter(({ pieceIds }) => pieceIds.includes(part.id)).map(({ id }) => id),
    };
    return;
  }
  const section = project.sections.find((section) => section.id === id);
  if (!section) return;
  const members = project.pieces.filter((piece) => !piece.offcut && section.pieceIds.includes(piece.id))
    .sort((a, b) => a.id.localeCompare(b.id));
  if (!members.length) return;
  return {
    origin: section.origin, rotation: section.rotation,
    geometryKey: bindingHash([section.origin, section.rotation, members.map(pieceGeometry)]),
    partIds: members.map(({ id }) => id), sectionIds: [id],
  };
}

export function electricalDeviceAnchor(project: Project, kind: "part" | "section", id: string, point: V3): NonNullable<ElectricalDevice["anchor"]> {
  const reference = anchorReference(project, kind, id);
  if (!reference) throw Error("Choose an active modeled part or section for this marker.");
  return { kind, id, local: rotate(subtract(point, reference.origin), inverseRotation(reference.rotation)), geometryKey: reference.geometryKey };
}

export function resolveElectricalDevice(project: Project, device: ElectricalDevice) {
  const { anchor, position } = device;
  const reference = anchor && anchorReference(project, anchor.kind, anchor.id);
  const point = anchor && reference ? add(reference.origin, rotate(anchor.local, reference.rotation)) : position;
  const findings: RoughInFinding[] = [];
  if (anchor && reference?.geometryKey !== anchor.geometryKey) findings.push({
    id: "anchor", severity: "unresolved", title: `${device.label} · ${reference ? "changed anchor" : "missing anchor"}`,
    detail: reference
      ? "The anchored model geometry changed. Verify and re-anchor the device marker before concealing the route."
      : "The linked part or section is unavailable. The marker shows its last saved placement.",
    partIds: anchor.kind === "part" ? [anchor.id] : reference?.partIds,
    point,
  });
  return { point, findings, partIds: reference?.partIds ?? [], sectionIds: reference?.sectionIds ?? [], geometryKey: reference?.geometryKey };
}

export function previewElectricalLayout(project: Project, draft: ElectricalRoughIn) {
  const layout = electricalRoughInSchema.parse(draft);
  const devices = new Map(layout.devices.map((device) => [device.id, resolveElectricalDevice(project, device)]));
  return electricalRoughInSchema.parse({
    ...layout,
    // Keep usable measured endpoints if a marker is later removed in the editor.
    routes: layout.routes.map((route) => ({
      ...route, endpoints: route.endpoints.map((endpoint) => ({
        ...endpoint, position: devices.get(endpoint.deviceId)?.point ?? endpoint.position,
      })),
    })),
  });
}

function electricalBoxReview(project: Project, device: ElectricalDevice, point: V3) {
  const products = device.products;
  const saved = products && knownElectricalBox(products.box);
  const wall = device.anchor?.kind === "section"
    ? project.sections.find(({ id }) => id === device.anchor?.id && device.anchor?.local.every(Number.isFinite)) : undefined;
  const command = wall?.generator;
  const findings: RoughInFinding[] = [];
  const geometry: RoughInGeometry[] = [];
  if (!products) return { findings, geometry };
  if (!saved || device.kind !== "receptacle" || !wallProductMatches(products.device, duplexReceptacle) ||
      !wallProductMatches(products.plate, duplexPlate)) {
    findings.push({ id: "device-fit", severity: "unresolved", title: "Review box, device and plate fit",
      detail: "The reviewed set requires a single-gang new-work box, a duplex receptacle and a matching duplex plate.", point });
    return { findings, geometry };
  }
  if (!wall || command?.type !== "wall") {
    findings.push({ id: "box-wall", severity: "unresolved", title: "Choose a framed wall anchor",
      detail: "The sourced box body needs a framed wall section anchor for opening and finish checks.", point });
    return { findings, geometry };
  }
  const local = device.anchor!.local;
  const [x, y] = local;
  const [width, height, depth] = saved.size;
  const sign = products.face === "front" ? 1 : -1;
  const wallDepth = framingStockDimensions(command.windowOpening?.stock ?? command.wallStock ?? "stud").depth;
  const lining = project.sections.find(({ wallDrywall }) => wallDrywall?.wallId === wall.id && wallDrywall.side === products.face);
  const fit = lining && wallDrywallFit(project, lining);
  const finish = fit?.current ? Math.max(0, ...fit.parts.map(({ size }) => size[1])) : 0;
  const center = add(wall.origin, rotate([x, y, sign * (wallDepth / 2 + finish - depth / 2)], wall.rotation));
  const body = { kind: "box", center, size: saved.size, rotation: wall.rotation } as const;
  geometry.push(body);
  const catalogIssue = electricalSavedBoxIssue(project.homeDepotReferences, saved);
  if (catalogIssue) findings.push({ id: "box-catalog", severity: "unresolved", title: "Review sourced box dimensions",
    detail: catalogIssue, point: center });
  if (lining && !fit?.current) findings.push({ id: "box-layer", severity: "unresolved", title: "Review the changed wall lining",
    detail: "Check the finished face depth before locating the box.", point });
  const door = command.doorOpening;
  const window = command.windowOpening;
  const openings = [
    ...(door ? [{ label: "doorway", x: door.offset ?? 0, width: door.width, bottom: 0, top: (door.floor ?? 0) + door.height }] : []),
    ...(window ? [{ label: "window opening", x: window.offset ?? 0, width: window.width, bottom: window.sill, top: window.sill + window.height }] : []),
  ];
  for (const opening of openings) {
    if (Math.abs(x - opening.x) * 2 >= width + opening.width || y + height / 2 <= opening.bottom || y - height / 2 >= opening.top) continue;
    findings.push({ id: `box-${opening.label}`, severity: "conflict", title: `${device.label} · ${opening.label}`,
      detail: "The sourced box body overlaps the rough opening in the modeled wall.", point: center });
  }
  if (Math.abs(x) + width / 2 > command.width / 2 || y - height / 2 < 0 || y + height / 2 > command.height || depth > wallDepth + finish) {
    findings.push({ id: "box-envelope", severity: "conflict", title: "Box extends past the framed wall",
      detail: "Move the marker or choose a body that fits the available depth and outline.", point: center });
  }
  const probes = roughInProbes(body);
  const nearby = new Set([...wall.pieceIds, ...lining?.pieceIds ?? []]);
  for (const piece of project.pieces) {
    if (!nearby.has(piece.id) || piece.offcut) continue;
    const bounds = roughInGeometryBounds({ kind: "box", center: piece.position, size: piece.size, rotation: piece.rotation });
    if (!probes.some((probe) => roughInBoundsTouch(probe.bounds, bounds))) continue;
    const solid = prepareCollisionSolid(piece);
    if (!solid || !probes.some((probe) => roughInProbeHitsSolid(probe, solid))) continue;
    const drywall = lining?.pieceIds.includes(piece.id);
    findings.push({ id: `box-solid-${piece.id}`, severity: drywall ? "unresolved" : "conflict",
      title: drywall ? "Plan the drywall box cutout" : `${piece.name} · box body interference`,
      detail: drywall ? "The box face meets the modeled sheet. Confirm the finished face and mark the actual cutout before hanging drywall."
        : "The box body enters a modeled framing or fitted member. Check clearance and attachment.",
      partIds: [piece.id], point: center });
  }
  return { findings, geometry };
}

export function reviewElectricalLayout(project: Project, layout = readElectricalLayout(project)) {
  const circuits = new Map(layout.circuits.map((circuit) => [circuit.id, circuit.name]));
  const devices = new Map(layout.devices.map((device) => [device.id, resolveElectricalDevice(project, device)]));
  const obstacles = layout.routes.length ? project.pieces.filter((piece) => !piece.offcut).map((piece) => ({
    piece,
    box: { kind: "box" as const, center: piece.position, size: piece.size, rotation: piece.rotation },
    bounds: roughInGeometryBounds({ kind: "box", center: piece.position, size: piece.size, rotation: piece.rotation }),
  })) : [];
  const solidCache = new Map<string, ReturnType<typeof prepareCollisionSolid>>();
  const firstDeviceRoutes = new Set(layout.routes.flatMap(({ endpoints }) => endpoints.map(({ deviceId }) => deviceId)));

  const markers: RoughInRecord[] = layout.devices.map((device) => {
    const { point, partIds, sectionIds, findings } = devices.get(device.id)!;
    const box = electricalBoxReview(project, device, point);
    return {
      id: device.id, trade: "electrical", label: device.label, geometry: [{ kind: "point", position: point }, ...box.geometry],
      partIds, sectionIds, findings: [...box.findings, ...(!firstDeviceRoutes.has(device.id) ? [...findings, {
        id: "unconnected", severity: "unresolved", title: `${device.label} · unconnected marker`,
        detail: "No cable route uses this device as an endpoint.", point, partIds,
      } as const] : [])],
    };
  });

  // Explicit device mates define connectivity. A geometric crossing does not join circuits.
  const disconnected = new Set<string>();
  for (const circuit of layout.circuits) {
    const routes = layout.routes.filter(({ circuitId }) => circuitId === circuit.id);
    const first = routes.flatMap(({ endpoints }) => endpoints).find(({ deviceId }) => devices.has(deviceId));
    if (!first) continue;
    const reached = new Set([first.deviceId]);
    const waiting = new Set(routes.filter(({ endpoints }) => endpoints.some(({ deviceId }) => devices.has(deviceId))));
    let expanded = true;
    while (expanded) {
      expanded = false;
      for (const route of waiting) {
        if (!route.endpoints.some(({ deviceId }) => reached.has(deviceId))) continue;
        waiting.delete(route);
        for (const { deviceId } of route.endpoints) if (devices.has(deviceId)) reached.add(deviceId);
        expanded = true;
      }
    }
    for (const { id } of waiting) disconnected.add(id);
  }

  const routes = layout.routes.map((route) => {
    const circuit = circuits.get(route.circuitId);
    const start = devices.get(route.endpoints[0].deviceId);
    const finish = devices.get(route.endpoints[1].deviceId);
    const points = [start?.point ?? route.endpoints[0].position, ...route.waypoints, finish?.point ?? route.endpoints[1].position];
    const segmentLengths = points.slice(1).map((point, i) => measureBetween(points[i], point).distance);
    const length = segmentLengths.reduce((total, span) => total + span, 0);
    const routeGeometry: RoughInGeometry = { kind: "centerline", points, diameter: route.diameter };
    const probes = roughInProbes(routeGeometry);
    const findings: RoughInFinding[] = [];
    if (route.stock && !wallProductMatches(route.stock, wallCable)) findings.push({
      id: "cable-stock", severity: "unresolved", title: "Review the saved cable package",
      detail: "Choose a reviewed cable package before estimating whole rolls.",
    });
    const partIds = [...(start?.partIds ?? []), ...(finish?.partIds ?? [])];
    const obstacleKeys: ReturnType<typeof pieceGeometry>[] = [];
    for (const [index, endpoint] of route.endpoints.entries()) {
      const connected = devices.get(endpoint.deviceId);
      if (!connected) findings.push({
        id: `end-${index}`, severity: "unresolved", title: `Missing ${index ? "finish" : "start"} device`,
        detail: "Choose another endpoint. This end is drawn at its last saved position.",
        point: endpoint.position,
      });
      else findings.push(...connected.findings.map((finding) => ({ ...finding, id: `end-${index}-${finding.id}` })));
    }
    if (!circuit) findings.push({ id: "circuit", severity: "unresolved", title: "Missing circuit", detail: "Assign the route to a named circuit." });
    if (disconnected.has(route.id)) findings.push({
      id: "disconnected", severity: "unresolved", title: "Disconnected circuit route",
      detail: "This route does not join the circuit’s first connected run through a shared device endpoint.",
    });
    if (segmentLengths.some((span) => span <= 1e-5)) findings.push({
      id: "coincident", severity: "unresolved", title: "Coincident route points",
      detail: "Separate coincident endpoints or remove duplicate waypoints.",
    });
    if (!route.diameter) findings.push({
      id: "extent", severity: "unresolved", title: "Cable outside dimensions needed",
      detail: "The drawn centerline was checked. Enter the measured maximum cable width to review its conservative envelope.",
    });
    for (const { piece, box, bounds } of obstacles) {
      if (!probes.some((probe) => roughInBoundsTouch(probe.bounds, bounds))) continue;
      const blank = roughInProbes(box)[0];
      if (!("solid" in blank) || !probes.some((probe) => roughInProbeHitsSolid(probe, blank.solid))) continue;
      if (!solidCache.has(piece.id)) {
        let solid: ReturnType<typeof prepareCollisionSolid> = null;
        try {
          solid = prepareCollisionSolid(piece);
        } catch {
          // A broad-phase hit with unreadable geometry still needs field review.
        }
        solidCache.set(piece.id, solid);
      }
      const solid = solidCache.get(piece.id);
      const hits = solid && probes.some((probe) => roughInProbeHitsSolid(probe, solid));
      obstacleKeys.push(pieceGeometry(piece));
      partIds.push(piece.id);
      const stock = material(piece.material);
      if (!solid || (hits && solid.kind === "envelope")) findings.push({
        id: `geometry-${piece.id}`, severity: "unresolved", title: `${piece.name} · verify modeled envelope`,
        detail: "The route reaches this part’s bounding geometry. Verify its actual shape and clearance.",
        partIds: [piece.id],
      });
      else if (hits) findings.push({
        id: `solid-${piece.id}`, severity: "conflict",
        title: stock.wood ? `${piece.name} · penetration review` : `${piece.name} · modeled obstruction`,
        detail: stock.wood
          ? "The route contacts or enters retained material. Revise the path or review the penetration separately."
          : "The route contacts or enters retained material. Review the modeled obstruction.",
        partIds: [piece.id],
      });
      else if (pieceThroughOpenings(piece).length) findings.push({
        id: `opening-${piece.id}`, severity: "info", title: `${piece.name} · modeled opening`,
        detail: "The drawn route passes the modeled through-opening. Verify the actual opening and cable clearance in the field.",
        partIds: [piece.id],
      });
    }
    const geometryKey = bindingHash([
      route.circuitId, route.endpoints.map(({ deviceId }) => deviceId), points, route.diameter ?? null, route.cable, route.stock?.id,
      start?.geometryKey ?? (start ? "fixed" : "missing"), finish?.geometryKey ?? (finish ? "fixed" : "missing"),
      obstacleKeys.sort((a, b) => a.id.localeCompare(b.id)),
    ]);
    const fieldReviews = layout.fieldReviews.filter(({ routeId }) => routeId === route.id);
    if (!fieldReviews.some((review) => review.confirmed && review.geometryKey === geometryKey)) findings.push({
      id: "site", severity: "unresolved", title: "Pre-concealment field review",
      detail: fieldReviews.some(({ confirmed }) => confirmed)
        ? "The geometry or cable changed since the recorded field confirmation. Prior measurements and observations remain in review history."
        : "Confirm the actual endpoints, route, openings, and unmodeled conditions before concealment.",
    });
    const sectionIds = unique([...(start?.sectionIds ?? []), ...(finish?.sectionIds ?? []),
      ...project.sections.filter(({ pieceIds }) => pieceIds.some((id) => partIds.includes(id))).map(({ id }) => id)]);
    const record: RoughInRecord = {
      id: route.id, trade: "electrical", label: route.label, geometry: [routeGeometry],
      partIds: unique(partIds), sectionIds, findings,
    };
    return { route, circuit, points, length, geometryKey, record };
  });
  return { routes, records: [...markers, ...routes.map(({ record }) => record)] };
}

export function addElectricalFieldReview(project: Project, draft: ElectricalRoughIn, routeId: string, note: string, confirmed: boolean) {
  const { routes } = reviewElectricalLayout(project, draft);
  const report = routes.find(({ route }) => route.id === routeId);
  if (!report) throw Error("Choose a current cable route.");
  return electricalRoughInSchema.parse({
    ...draft,
    fieldReviews: [...draft.fieldReviews, {
      id: uid(), routeId, routeLabel: report.route.label, at: new Date().toISOString(),
      length: report.length, points: report.points, geometryKey: report.geometryKey,
      note, confirmed, findings: report.record.findings.filter(({ severity }) => severity !== "info").map(({ title }) => title),
    }],
  });
}

export function electricalMaterialRows(project: Project, layout = readElectricalLayout(project), report = reviewElectricalLayout(project, layout)) {
  const deviceRows = Object.entries(electricalDeviceKinds).flatMap(([kind, name]) => {
    const quantity = layout.devices.filter((device) => device.kind === kind).length;
    return quantity ? [{ name, quantity, unit: "each", detail: "Planned device markers" }] : [];
  });
  const cableRows = new Map<string, { name: string; length: number; allowance: number; pending: boolean }>();
  for (const { route, length, record } of report.routes) {
    const key = route.cable.toLowerCase();
    const total = cableRows.get(key) ?? { name: `${route.cable} cable`, length: 0, allowance: 0, pending: false };
    total.length += length;
    total.allowance += route.allowance;
    total.pending ||= record.findings.some(({ severity }) => severity !== "info");
    cableRows.set(key, total);
  }
  return [...deviceRows, ...[...cableRows.values()].map(({ name, length, allowance, pending }) => ({
    name, quantity: length + allowance, unit: "in", detail: `${formatMeasurement(length)} drawn + ${formatMeasurement(allowance)} allowance${pending ? " · review pending" : ""}`,
  }))];
}

export const electricalQuantityText = (row: ReturnType<typeof electricalMaterialRows>[number]) =>
  row.unit === "in" ? formatMeasurement(row.quantity) : `${row.quantity} each`;

export function electricalMaterialOrders(project: Project, layout = readElectricalLayout(project), review = reviewElectricalLayout(project, layout)) {
  const products = new Map<string, { product: WallProductEvidence; required: number | null; basis: string; issue?: string }>();
  const markers = new Map(review.records.map((record) => [record.id, record]));
  for (const { id, kind, products: saved } of layout.devices) {
    const box = knownElectricalBox(saved?.box);
    if (!saved || !box || kind !== "receptacle" || !wallProductMatches(saved.device, duplexReceptacle) || !wallProductMatches(saved.plate, duplexPlate)) continue;
    const fitIssue = markers.get(id)?.findings.find(({ id, severity }) =>
      id.startsWith("box-") && (severity === "conflict" || ["box-catalog", "box-wall", "box-layer"].includes(id)));
    for (const product of [saved.box, saved.device, saved.plate]) {
      const order = products.get(product.id) ?? { product, required: 0, basis: "Sourced duplex outlet layout" };
      order.required = (order.required ?? 0) + 1;
      if (fitIssue && product.role === "electrical-box") order.issue ??= `Resolve box fit before purchasing. ${fitIssue.detail}`;
      products.set(product.id, order);
    }
  }
  for (const [id, order] of products) {
    const pack = knownElectricalBox(order.product)?.packCount ?? 1;
    const count = order.required ?? 0;
    products.set(id, { ...order, required: order.issue ? null : purchaseCount(count, pack).quantity,
      basis: `${count} planned ${order.product.role === "electrical-box" ? "box bodies" : "outlet positions"} · ${pack} per purchase unit` });
  }
  const routes = review.routes.filter(({ route }) => wallProductMatches(route.stock, wallCable));
  if (routes.length) {
    const cuts = routes.map(({ length, route }) => length + route.allowance);
    const packCount = routes.some(({ record }) => record.findings.some(({ id }) => id.startsWith("end-")))
      ? null : packStockLengths(cuts, wallCableLength);
    products.set(wallCable.id, { product: wallCable, required: packCount,
      basis: `${formatMeasurement(cuts.reduce((total, cut) => total + cut, 0))} drawn plus allowances · 250 ft per roll`,
      issue: packCount === null ? "Review the endpoints and any individual run longer than this stock roll." : undefined,
    });
  }
  return [...products.values()];
}

export function electricalGuideLines(project: Project) {
  const layout = readElectricalLayout(project);
  const report = reviewElectricalLayout(project, layout);
  if (!layout.devices.length && !layout.circuits.length && !layout.routes.length && !layout.fieldReviews.length) return [];
  return [
    electricalScope,
    ...electricalMaterialOrders(project, layout, report).flatMap(({ product, required, basis, issue }) => [
      ...productEvidenceLines(product),
      `${basis} · ${issue ?? `${required} purchase unit(s)`}`,
      ...product.facts.map(({ label, original, url, observedAt }) => `${label} · ${original} · ${observedAt.slice(0, 10)} · ${url}`),
    ]),
    ...(layout.devices.some(({ products }) => products) || layout.routes.some(({ stock }) => stock)
      ? ["A qualified electrician should confirm the circuit, box fill, protection and applicable code requirements."] : []),
    ...electricalMaterialRows(project, layout, report).map((row) => `${row.name} · ${electricalQuantityText(row)} · ${row.detail}`),
    ...layout.circuits.map(({ id, name }) => {
      const routes = report.routes.filter(({ route }) => route.circuitId === id);
      return `${name} · ${routes.length} cable route${routes.length === 1 ? "" : "s"}${routes.length ? "" : " · assign cable routes"}`;
    }),
    ...report.routes.map(({ circuit, route, length }) => `${circuit ?? "Unassigned circuit"} / ${route.label} · ${formatMeasurement(length)} drawn · ${formatMeasurement(route.allowance)} allowance`),
    ...report.records.flatMap(({ label, findings }) => findings.map(({ title, detail }) => `${label} · ${title}. ${detail}`)),
    ...layout.fieldReviews.map((review) => {
      const route = report.routes.find(({ route }) => route.id === review.routeId);
      const state = !route ? "removed route" : route.geometryKey === review.geometryKey ? "current geometry" : "prior geometry";
      return `${review.routeLabel} · ${review.confirmed ? "Field confirmation" : "Field observation"} · ${review.at.slice(0, 10)} · ${formatMeasurement(review.length)} recorded · ${state}${review.note ? ` · ${review.note}` : ""}`;
    }),
  ];
}
