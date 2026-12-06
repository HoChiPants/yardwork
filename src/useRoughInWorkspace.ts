import { useCallback, useMemo, useState } from "react";
import type { ElectricalEntry, ElectricalPreview, RoughInPointPick } from "./ElectricalRoughInEditor";
import { bounds } from "./engine";
import type { Project } from "./model";
import { roughInBounds, roughInGeometryBounds, roughInKey, reviewRoughIn, type RoughInFocus, type RoughInTrade } from "./roughIn";
import { projectRoughInRecords } from "./roughInRecords";

export function useRoughInWorkspace(project: Project, active: boolean) {
  const [entry, setEntry] = useState<ElectricalEntry & { nonce: number }>({ nonce: 0 });
  const [pending, setPreview] = useState<ElectricalPreview>();
  const [pick, setPointPick] = useState<RoughInPointPick>();
  const setPick = useCallback((pick?: RoughInPointPick) => setPointPick(() => pick), []);
  const [focus, setFocus] = useState<RoughInFocus>();
  const [visible, setVisible] = useState<Record<RoughInTrade, boolean>>({ electrical: true, plumbing: true, hvac: true });

  const preview = pending?.source === project ? pending : undefined;
  const records = useMemo(() => active ? projectRoughInRecords(preview
    ? { ...project, electricalRoughIn: preview.layout } : project) : [],
  [project, preview, active]);
  const findings = useMemo(() => reviewRoughIn(records), [records]);
  const scene = useMemo(() => {
    const shown = records.filter(({ trade }) => visible[trade]);
    const focused = shown.filter((record) => focus?.routeKeys.includes(roughInKey(record)));
    const selected = focused.length ? findings.find(({ id }) => id === focus?.findingId) : undefined;
    const part = project.pieces.find(({ id, offcut }) => !offcut && selected?.partIds?.includes(id));
    const points = focused.flatMap(({ geometry }) => geometry.filter((shape) => shape.kind !== "centerline" || shape.points.length)
      .flatMap((shape) => {
        const { min, max } = roughInGeometryBounds(shape);
        return [min, max];
      }));
    if (part) {
      const { min, max } = bounds(part);
      points.push(min, max);
    }
    return {
      records: shown, focused: focus?.routeKeys, highlight: selected?.point,
      bounds: points.length ? roughInBounds(points) : null,
      draft: !!preview, partId: part?.id,
    };
  }, [findings, focus, preview, project.pieces, records, visible]);

  return {
    entry, preview, setPreview, pick, focus, visible, records, findings, scene,
    setPick,
    setVisibility: (trade: RoughInTrade, visible: boolean) =>
      setVisible((previous) => ({ ...previous, [trade]: visible })),
    select: (focus?: RoughInFocus) => {
      setFocus(focus);
      if (focus) setVisible((previous) => {
        const next = { ...previous };
        for (const trade of Object.keys(next) as RoughInTrade[]) {
          if (focus.routeKeys.some((key) => key.startsWith(`${trade}:`))) next[trade] = true;
        }
        return next;
      });
    },
    open: (next?: ElectricalEntry) => {
      setPreview(undefined);
      setPick(undefined);
      setEntry((previous) => ({ ...next, nonce: previous.nonce + 1 }));
    },
    close: () => {
      setPreview(undefined);
      setPick(undefined);
      setFocus(undefined);
    },
  };
}
