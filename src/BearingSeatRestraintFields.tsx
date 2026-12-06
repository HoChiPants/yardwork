import {
  seatRestraintScope,
  seatRestraintSource,
  type seatRestraintOptions,
} from "./bearingSeatRestraint";
import type { SeatRestraintInput } from "./gravityBearingSchema";
import {
  elasticFastenerGroupScope,
  elasticFastenerGroupSource,
} from "./elasticFastenerGroup";

type Seat = ReturnType<typeof seatRestraintOptions>[number];
type ScrewDraft = {
  planId: string;
  caseName: string;
  inPlaneMomentAllowableLbfIn: string;
  independentMomentAllowableLbfIn: string;
  source: string;
  momentReceiverId?: string;
};
type BlockDraft = {
  pieceId: string;
  beamPsi: string;
  blockPsi: string;
  attachmentLbf: string;
  screws?: ScrewDraft;
  backingId?: string;
};
export type SeatRestraintDraft = {
  seatId: string;
  transverseLbf: string;
  rollLbfIn: string;
  source: string;
  upper: BlockDraft;
  lower: BlockDraft;
};
const blankBlock = (): BlockDraft => ({
  pieceId: "",
  beamPsi: "",
  blockPsi: "",
  attachmentLbf: "",
});
const blankScrews = (): ScrewDraft => ({
  planId: "",
  caseName: "",
  inPlaneMomentAllowableLbfIn: "0",
  independentMomentAllowableLbfIn: "0",
  source: "",
});
const screwKey = ({
  planId,
  caseName,
}: {
  planId: string;
  caseName: string;
}) => (planId && caseName ? JSON.stringify([planId, caseName]) : "");
const blankSeat = (seatId: string): SeatRestraintDraft => ({
  seatId,
  transverseLbf: "0",
  rollLbfIn: "0",
  source: "",
  upper: blankBlock(),
  lower: blankBlock(),
});
const blockFields = [
  { key: "beamPsi", label: "Beam bearing allowable (psi)", max: 100_000 },
  { key: "blockPsi", label: "Blocking bearing allowable (psi)", max: 100_000 },
  {
    key: "attachmentLbf",
    label: "Attachment path allowable (lbf)",
    max: 1_000_000,
  },
] as const;

export function seatRestraintDraft({
  upper,
  lower,
  transverseLbf,
  rollLbfIn,
  ...rest
}: SeatRestraintInput): SeatRestraintDraft {
  const block = ({
    pieceId,
    beamPsi,
    blockPsi,
    attachmentLbf,
    screws,
    backingId,
  }: SeatRestraintInput["upper"]) => ({
    pieceId,
    beamPsi: String(beamPsi),
    blockPsi: String(blockPsi),
    attachmentLbf: String(attachmentLbf),
    ...(backingId && { backingId }),
    ...(screws && {
      screws: {
        ...screws,
        inPlaneMomentAllowableLbfIn: String(screws.inPlaneMomentAllowableLbfIn),
        independentMomentAllowableLbfIn: String(
          screws.independentMomentAllowableLbfIn,
        ),
      },
    }),
  });
  return {
    ...rest,
    upper: block(upper),
    lower: block(lower),
    transverseLbf: String(transverseLbf),
    rollLbfIn: String(rollLbfIn),
  };
}

export function seatRestraintInput({
  upper,
  lower,
  transverseLbf,
  rollLbfIn,
  ...rest
}: SeatRestraintDraft): SeatRestraintInput {
  const block = ({
    pieceId,
    beamPsi,
    blockPsi,
    attachmentLbf,
    screws,
    backingId,
  }: BlockDraft) => ({
    pieceId,
    beamPsi: Number(beamPsi),
    blockPsi: Number(blockPsi),
    attachmentLbf: Number(attachmentLbf),
    ...(backingId && !screws && { backingId }),
    ...(screws && {
      screws: {
        ...screws,
        inPlaneMomentAllowableLbfIn: screws.inPlaneMomentAllowableLbfIn.trim()
          ? Number(screws.inPlaneMomentAllowableLbfIn)
          : NaN,
        independentMomentAllowableLbfIn:
          screws.independentMomentAllowableLbfIn.trim()
            ? Number(screws.independentMomentAllowableLbfIn)
            : NaN,
      },
    }),
  });
  const signed = (value: string) => (value.trim() ? Number(value) : NaN);
  return {
    ...rest,
    upper: block(upper),
    lower: block(lower),
    transverseLbf: signed(transverseLbf),
    rollLbfIn: signed(rollLbfIn),
  };
}

export function BearingSeatRestraintFields({
  seats,
  options,
  drafts,
  onChange,
  modeledRoll,
  backingOptions,
}: {
  seats: readonly { supportId: string; label: string }[];
  options?: Seat[];
  drafts: SeatRestraintDraft[];
  onChange: (drafts: SeatRestraintDraft[]) => void;
  modeledRoll?: true;
  backingOptions?: { id: string; label: string }[];
}) {
  const ids = new Set(seats.map(({ supportId }) => supportId));
  const rows = [
    ...seats,
    ...drafts
      .filter(({ seatId }) => !ids.has(seatId))
      .map(({ seatId }) => ({ supportId: seatId, label: "previous seat" })),
  ];
  const update = (next: SeatRestraintDraft) =>
    onChange(
      drafts.map((draft) => (draft.seatId === next.seatId ? next : draft)),
    );
  return (
    <fieldset className="field-section">
      <legend>{modeledRoll ? "Blocking and attachment details" : "Transverse blocking and attachment loads"}</legend>
      {rows.map(({ supportId, label }) => {
        const draft = drafts.find(({ seatId }) => seatId === supportId);
        const optionsForSeat = options?.find(
          (item) => item.supportId === supportId,
        );
        return (
          <fieldset className="field-section" key={supportId}>
            <legend>Seat restraint on {label}</legend>
            <label className="field checkbox">
              <input
                type="checkbox"
                checked={!!draft}
                onChange={(event) =>
                  onChange(
                    event.target.checked
                      ? [...drafts, blankSeat(supportId)]
                      : drafts.filter(({ seatId }) => seatId !== supportId),
                  )
                }
              />
              {modeledRoll ? "Use blocking on" : "Compare transverse restraint on"} {label}
            </label>
            {draft && (
              <>
                {!optionsForSeat?.upper.length ||
                !optionsForSeat.lower.length ? (
                  <p className="form-error">
                    Model one rectangular blocking face above mid-depth and one
                    below it. Their centers must align over this seat.
                  </p>
                ) : null}
                {!modeledRoll && optionsForSeat && (
                  <small>
                    Positive transverse direction is{" "}
                    {Number(optionsForSeat.transverse[0].toFixed(3))} X,{" "}
                    {Number(optionsForSeat.transverse[1].toFixed(3))} Z. A
                    positive roll moment pushes the upper edge in this
                    direction.
                  </small>
                )}
                {!modeledRoll && <>
                <label className="field">
                  Signed transverse force (lbf)
                  <input
                    required
                    type="number"
                    step="any"
                    min={-1_000_000}
                    max={1_000_000}
                    value={draft.transverseLbf}
                    onChange={(event) =>
                      update({ ...draft, transverseLbf: event.target.value })
                    }
                  />
                </label>
                <label className="field">
                  Signed roll moment about mid-depth (lbf·in)
                  <input
                    required
                    type="number"
                    step="any"
                    min={-1_000_000_000}
                    max={1_000_000_000}
                    value={draft.rollLbfIn}
                    onChange={(event) =>
                      update({ ...draft, rollLbfIn: event.target.value })
                    }
                  />
                </label>
                </>}
                {(["upper", "lower"] as const).map((edge) => {
                  const blocks = optionsForSeat?.[edge] ?? [];
                  const selected = draft[edge].pieceId;
                  const destinations = backingOptions?.filter(({ id }) => id !== draft.upper.pieceId && id !== draft.lower.pieceId);
                  const edgeName = edge === "upper" ? "Upper" : "Lower";
                  const screwOptions =
                    blocks.find(({ pieceId }) => pieceId === selected)
                      ?.screwOptions ?? [];
                  const screws = draft[edge].screws;
                  const changeScrews = (value?: ScrewDraft) =>
                    update({
                      ...draft,
                      [edge]: { ...draft[edge], screws: value, ...(value && { backingId: undefined }) },
                    });
                  return (
                    <fieldset className="field-section" key={edge}>
                      <legend>{edgeName} blocking</legend>
                      <label className="field">
                        {edgeName} blocking face
                        <select
                          required
                          value={selected}
                          onChange={(event) =>
                            update({
                              ...draft,
                              [edge]: {
                                ...blankBlock(),
                                pieceId: event.target.value,
                              },
                            })
                          }
                        >
                          <option value="">Choose a modeled block</option>
                          {selected &&
                            !blocks.some(
                              ({ pieceId }) => pieceId === selected,
                            ) && (
                              <option value={selected} disabled>
                                Previously selected block needs review
                              </option>
                            )}
                          {blocks.map(
                            ({ pieceId, label: part, side, area, grain }) => (
                              <option key={pieceId} value={pieceId}>
                                {part} · {side > 0 ? "+" : "−"} side ·{" "}
                                {Number(area.toPrecision(4))} in² · {grain}
                              </option>
                            ),
                          )}
                        </select>
                      </label>
                      {blockFields.map(({ key, label: fieldLabel, max }) => (
                        <label className="field" key={key}>
                          {fieldLabel}
                          <input
                            required
                            type="number"
                            min={0}
                            max={max}
                            step="any"
                            value={draft[edge][key]}
                            onChange={(event) =>
                              update({
                                ...draft,
                                [edge]: {
                                  ...draft[edge],
                                  [key]: event.target.value,
                                },
                              })
                            }
                          />
                        </label>
                      ))}
                      {(screwOptions.length > 0 || screws) && (
                        <label className="field checkbox">
                          <input
                            type="checkbox"
                            checked={!!screws}
                            onChange={(event) =>
                              changeScrews(
                                event.target.checked
                                  ? blankScrews()
                                  : undefined,
                              )
                            }
                          />
                          Link an SDWS screw group
                        </label>
                      )}
                      {screws && (
                        <>
                          <label className="field">
                            Saved lateral screw group case
                            <select
                              required
                              value={screwKey(screws)}
                              onChange={(event) => {
                                const selectedCase = screwOptions.find(
                                  (item) =>
                                    screwKey(item) === event.target.value,
                                );
                                if (selectedCase)
                                  changeScrews({
                                    ...blankScrews(),
                                    planId: selectedCase.planId,
                                    caseName: selectedCase.caseName,
                                  });
                                else changeScrews(blankScrews());
                              }}
                            >
                              <option value="">
                                Choose a saved screw group case
                              </option>
                              {screwKey(screws) &&
                                !screwOptions.some(
                                  (item) => screwKey(item) === screwKey(screws),
                                ) && (
                                  <option value={screwKey(screws)} disabled>
                                    Previously linked case needs review
                                  </option>
                                )}
                              {screwOptions.map((item) => (
                                <option
                                  value={screwKey(item)}
                                  key={screwKey(item)}
                                >
                                  {item.label}
                                </option>
                              ))}
                            </select>
                          </label>
                          {(
                            [
                              [
                                "inPlaneMomentAllowableLbfIn",
                                "Concurrent in-plane moment allowable (lbf·in)",
                              ],
                              [
                                "independentMomentAllowableLbfIn",
                                "Independent out-of-plane moment allowable (lbf·in)",
                              ],
                            ] as const
                          ).map(([key, fieldLabel]) => (
                            <label className="field" key={key}>
                              {fieldLabel}
                              <input
                                required
                                type="number"
                                min={0}
                                max={1_000_000_000}
                                step="any"
                                value={screws[key]}
                                onChange={(event) =>
                                  changeScrews({
                                    ...screws,
                                    [key]: event.target.value,
                                  })
                                }
                              />
                            </label>
                          ))}
                          <label className="field">
                            Screw stiffness and concurrent moment source
                            <input
                              required
                              maxLength={400}
                              value={screws.source}
                              onChange={(event) =>
                                changeScrews({
                                  ...screws,
                                  source: event.target.value,
                                })
                              }
                            />
                            <small>
                              Cite equal screw stiffness, the local wood moment
                              limit at the entered force, and the separate
                              restraint for any out-of-plane moment.
                            </small>
                          </label>
                          {destinations && <label className="field">
                            Independent out-of-plane moment destination
                            <select value={screws.momentReceiverId ?? ""} onChange={(event) =>
                              changeScrews({ ...screws, momentReceiverId: event.target.value || undefined })}>
                              <option value="">Unlinked independent restraint</option>
                              {destinations.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
                            </select>
                          </label>}
                          <p className="small-note">
                            {elasticFastenerGroupScope}
                          </p>
                          <p>
                            <a
                              href={elasticFastenerGroupSource}
                              target="_blank"
                              rel="noreferrer"
                            >
                              Elastic fastener group reference
                            </a>
                          </p>
                        </>
                      )}
                      {destinations && !screws && <label className="field">
                        Documented attachment destination
                        <select value={draft[edge].backingId ?? ""} onChange={(event) =>
                          update({ ...draft, [edge]: { ...draft[edge], backingId: event.target.value || undefined } })}>
                          <option value="">Unlinked documented attachment</option>
                          {destinations.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
                        </select>
                      </label>}
                    </fieldset>
                  );
                })}
                <label className="field">
                  {modeledRoll ? "Blocking stiffness and attachment source" : "Transverse loads, stiffness and attachment source"}
                  <input
                    required
                    maxLength={400}
                    value={draft.source}
                    onChange={(event) =>
                      update({ ...draft, source: event.target.value })
                    }
                  />
                  <small>
                    {modeledRoll ? "Cite the bearing and attachment limits and how the supporting structure receives each force at its reported height."
                      : "Cite the concurrent actions, the blocking and fastener limits, and how the supporting structure receives each force at its reported height."}
                  </small>
                </label>
              </>
            )}
          </fieldset>
        );
      })}
      {drafts.length > 0 && (
        <>
          <p className="small-note">{modeledRoll
            ? "Workshop supplies the seat torque from the floor reactions. The blocking comparison assumes two full-contact faces with equal linear stiffness per unit area."
            : seatRestraintScope}</p>
          <p>
            <a href={seatRestraintSource} target="_blank" rel="noreferrer">
              Force and moment equilibrium
            </a>
          </p>
        </>
      )}
    </fieldset>
  );
}
