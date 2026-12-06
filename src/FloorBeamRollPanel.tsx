import { useMemo, useState } from "react";
import { BearingSeatRestraintFields, seatRestraintDraft, seatRestraintInput, type SeatRestraintDraft } from "./BearingSeatRestraintFields";
import { canReceiveBlockAction } from "./bearingBlockAttachment";
import { floorBeamRollBlockingContext, floorBeamRollDirections, floorBeamRollLines, floorBeamRollScope, floorBeamRollSource,
  saveFloorBeamRoll, type FloorBeamRollReview } from "./floorBeamRoll";
import { floorBeamRollInputSchema, type FloorBeamRollInput } from "./floorBeamSchema";
import type { FloorReceiverLoadReview } from "./floorReceiverLoads";
import type { Project } from "./model";
import { partLabel } from "./partLabels";

function BeamRollForm({ project, receiver, review, onSave }: {
  project: Project; receiver: FloorReceiverLoadReview; review: FloorBeamRollReview;
  onSave: (input: FloorBeamRollInput | null) => void;
}) {
  const { evidence, canRecord } = review;
  const [source, setSource] = useState(evidence?.source ?? "");
  const [member, setMember] = useState(evidence?.memberLbfIn.toString() ?? "");
  const [confirmed, setConfirmed] = useState(false);
  const [seats, setSeats] = useState(() => receiver.solution?.supports.map(({ supportId }) => {
    const saved = evidence?.restraints.find((row) => row.supportId === supportId);
    const makeDraft = (direction: typeof floorBeamRollDirections[number]): SeatRestraintDraft[] => {
      const blocks = saved && "blocking" in saved ? saved.blocking[direction] : undefined;
      return blocks ? [seatRestraintDraft({ ...blocks, seatId: supportId, transverseLbf: 0, rollLbfIn: 0 })] : [];
    };
    return { supportId, fixed: !!saved, modeled: !!saved && "blocking" in saved,
      clockwise: saved && "clockwiseLbfIn" in saved ? String(saved.clockwiseLbfIn) : "",
      counterclockwise: saved && "counterclockwiseLbfIn" in saved ? String(saved.counterclockwiseLbfIn) : "",
      blocks: { clockwise: makeDraft("clockwise"), counterclockwise: makeDraft("counterclockwise") } };
  }) ?? []);
  const useBlocks = seats.some(({ fixed, modeled }) => fixed && modeled);
  const options = useMemo(() => useBlocks ? floorBeamRollBlockingContext(project, receiver)?.options() : undefined,
    [project, receiver, useBlocks]);
  const backingOptions = useMemo(() => {
    if (!useBlocks) return;
    const excluded = new Set([receiver.pieceId]);
    return project.pieces.filter(({ id }) => canReceiveBlockAction(project, id, excluded))
      .map(({ id }) => ({ id, label: partLabel(project, id) }));
  }, [project, receiver.pieceId, useBlocks]);
  const draft = floorBeamRollInputSchema.safeParse({ source, memberLbfIn: Number(member), confirmed,
    restraints: seats.filter(({ fixed }) => fixed).map(({ supportId, modeled, blocks, clockwise, counterclockwise }) => modeled ? {
      supportId, blocking: Object.fromEntries(floorBeamRollDirections.flatMap((direction) => {
        const [selection] = blocks[direction];
        if (!selection) return [];
        const { upper, lower, source } = seatRestraintInput(selection);
        return [[direction, { upper, lower, source }]];
      })),
    } : { supportId, clockwiseLbfIn: clockwise === "" ? undefined : Number(clockwise),
      counterclockwiseLbfIn: counterclockwise === "" ? undefined : Number(counterclockwise) }),
  });
  const changeSeat = (index: number, next: typeof seats[number]) => {
    setSeats(seats.map((seat, i) => i === index ? next : seat));
    setConfirmed(false);
  };
  return <form onSubmit={(event) => {
    event.preventDefault();
    if (canRecord && draft.success) onSave(draft.data);
  }}>
    {canRecord && <>
      <label className="field">Adjusted beam torsion allowance (lbf·in)
        <input type="number" min="0" step="any" value={member}
          onChange={(event) => { setMember(event.target.value); setConfirmed(false); }} />
      </label>
      {seats.map((seat, i) => <fieldset key={seat.supportId}>
        <legend>{partLabel(project, seat.supportId)} · Rotation restraint</legend>
        <label className="checkbox-field">
          <input type="checkbox" checked={seat.fixed} onChange={(event) => changeSeat(i, { ...seat, fixed: event.target.checked })} />
          This seat prevents beam rotation
        </label>
        {seat.fixed && <>
          <label className="field">Rotation restraint detail
            <select value={seat.modeled ? "blocking" : "allowables"}
              onChange={(event) => changeSeat(i, { ...seat, modeled: event.target.value === "blocking" })}>
              <option value="allowables">Documented torque allowables</option>
              <option value="blocking">Modeled wood blocking</option>
            </select>
          </label>
          {seat.modeled ? floorBeamRollDirections.map((direction) => (
            <fieldset key={direction}>
              <legend>{direction === "clockwise" ? "Clockwise blocking" : "Counterclockwise blocking"}</legend>
              <BearingSeatRestraintFields seats={[{ supportId: seat.supportId, label: partLabel(project, seat.supportId) }]}
                options={options} drafts={seat.blocks[direction]} modeledRoll backingOptions={backingOptions}
                onChange={(blocks) => changeSeat(i, { ...seat, blocks: { ...seat.blocks, [direction]: blocks } })} />
            </fieldset>
          )) : <>
          <label className="field">Clockwise roll allowed (lbf·in)
            <input type="number" min="0" step="any" value={seat.clockwise}
              onChange={(event) => changeSeat(i, { ...seat, clockwise: event.target.value })} />
          </label>
          <label className="field">Counterclockwise roll allowed (lbf·in)
            <input type="number" min="0" step="any" value={seat.counterclockwise}
              onChange={(event) => changeSeat(i, { ...seat, counterclockwise: event.target.value })} />
          </label>
          </>}
        </>}
      </fieldset>)}
      <label className="field">Rotation restraint and member design source
        <input maxLength={500} value={source} onChange={(event) => { setSource(event.target.value); setConfirmed(false); }} />
      </label>
      <label className="checkbox-field">
        <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
        The documented details hold rotation at the selected seats and cover the actual member, bracing and concurrent loads.
      </label>
      <button className="button secondary" disabled={!draft.success}>Save beam roll comparison</button>
    </>}
    {evidence && <button className="text-button" type="button" onClick={() => onSave(null)}>Remove beam roll comparison</button>}
  </form>;
}

export function FloorBeamRollPanel({ project, receiver, review, onChange, onInspectBlock }: {
  project: Project; receiver: FloorReceiverLoadReview; review: FloorBeamRollReview; onChange?: (project: Project) => void;
  onInspectBlock?: (id: string) => void;
}) {
  return <details className="field-section floor-beam-roll-check">
    <summary>Check beam roll and torsion</summary>
    <p>{floorBeamRollScope}</p>
    <ul aria-label="Beam roll comparison">
      {floorBeamRollLines(project, review).map((line) => <li key={line}>{line}</li>)}
    </ul>
    {onInspectBlock && review.blockIds.filter((id) => project.pieces.some((piece) => piece.id === id)).map((id) =>
      <button type="button" className="text-button" key={id} onClick={() => onInspectBlock(id)}>Open {partLabel(project, id)} connections</button>)}
    {onChange && <BeamRollForm key={JSON.stringify([review.evidence, receiver.solution?.supports.map(({ supportId }) => supportId)])}
      project={project} receiver={receiver} review={review} onSave={(input) => onChange(saveFloorBeamRoll(project, receiver, input))} />}
    <p><a href={floorBeamRollSource}>Torque and rotation reference</a></p>
  </details>;
}
