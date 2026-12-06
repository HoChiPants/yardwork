import { useMemo, useState } from "react";
import {
  beamLateralStabilityScope,
  beamLateralStabilitySource,
} from "./beamLateralStability";
import {
  bearingMemberScope,
  bearingMemberSignature,
  bearingMemberSource,
} from "./bearingMemberDesign";
import { bearingUpliftScope } from "./bearingUplift";
import {
  BearingSeatRestraintFields,
  seatRestraintDraft,
  seatRestraintInput,
} from "./BearingSeatRestraintFields";
import {
  bearingTransferScope,
  bearingTransferSource,
  gravityBearingScope,
  gravityBearingSource,
  gravitySeatRestraintSignature,
  inspectGravityBearing,
  previewGravityBearing,
  type BearingIncomingOption,
} from "./gravityBearing";
import {
  gravityBearingCaseNameKey,
  gravityBearingCaseNameSchema,
  gravityBearingInputSchema,
  type GravityBearingCase,
  type GravityBearingInput,
} from "./gravityBearingSchema";
import { uid, type Project } from "./model";
import { partLabel } from "./partLabels";
import { sdwsStrengthReport } from "./sdwsFramingReference";
import { twoSeatBearingScope, twoSeatBearingSource } from "./twoSeatBearing";
import type { WoodSupportReview } from "./woodSupport";
import {
  woodBearingPressureScope,
  woodBearingPressureSource,
} from "./woodBearingPressure";

type Geometry = ReturnType<typeof inspectGravityBearing>["geometry"];
const fields = [
  { key: "lbf", label: "Downward force (lbf)", min: 0.001, max: 1_000_000 },
  { key: "xIn", label: "X offset (in)", min: -12000, max: 12000 },
  { key: "zIn", label: "Z offset (in)", min: -12000, max: 12000 },
] as const;
const memberFields = [
  {
    key: "bendingPsi",
    label: "Adjusted bending value (psi)",
    max: 100_000,
    group: "strength",
  },
  {
    key: "shearPsi",
    label: "Adjusted shear value (psi)",
    max: 100_000,
    group: "strength",
  },
  {
    key: "modulusPsi",
    label: "Adjusted modulus of elasticity (psi)",
    max: 100_000_000,
    group: "deflection",
  },
  {
    key: "deflectionIn",
    label: "Allowable deflection for this case (in)",
    max: 1200,
    group: "deflection",
  },
] as const;
const stabilityFields = [
  {
    key: "adjustedMinModulusPsi",
    label: "Adjusted minimum modulus Eₘᵢₙ (psi)",
    min: 0,
    max: 100_000_000,
  },
  {
    key: "saggingEffectiveLengthIn",
    label: "Top edge effective length for sagging (in)",
    min: 0.001,
    max: 12000,
  },
  {
    key: "hoggingEffectiveLengthIn",
    label: "Bottom edge effective length for hogging (in)",
    min: 0.001,
    max: 12000,
  },
] as const;
const blankForce = () => ({ id: uid(), name: "", lbf: "", xIn: "", zIn: "" });
const upliftKey = ({
  planId,
  caseName,
}: {
  planId: string;
  caseName: string;
}) => JSON.stringify([planId, caseName]);

function GravityBearingForm({
  geometry,
  saved,
  onSave,
  onOpenScrews,
  incoming,
  savedTransferCurrent,
}: {
  geometry: Exclude<Geometry, { problem: string }>;
  saved?: GravityBearingCase;
  onSave: (input: GravityBearingInput | null) => void;
  onOpenScrews: (supportId: string, planId?: string) => void;
  incoming: BearingIncomingOption[];
  savedTransferCurrent: boolean;
}) {
  const [basis, setBasis] = useState(saved?.basis ?? "");
  const [incomingIds, setIncomingIds] = useState(saved?.incoming ?? []);
  const unresolvedIncoming = incomingIds.some(
    (id) =>
      !incoming.some((option) => option.pieceId === id && "load" in option),
  );
  const [comparePressure, setComparePressure] = useState(!!saved?.pressure);
  const [compareTwoSeat, setCompareTwoSeat] = useState(!!saved?.twoSeat);
  const [seatRestraints, setSeatRestraints] = useState(
    () => saved?.seatRestraints?.map(seatRestraintDraft) ?? [],
  );
  const [compareMember, setCompareMember] = useState(!!saved?.memberDesign);
  const [memberChecks, setMemberChecks] = useState({
    strength: saved?.memberDesign
      ? saved.memberDesign.bendingPsi !== undefined
      : true,
    deflection: saved?.memberDesign
      ? saved.memberDesign.deflectionIn !== undefined
      : true,
  });
  const recordedStability = saved?.memberDesign?.stability;
  const recordedBending = String(saved?.memberDesign?.bendingPsi ?? "");
  const [memberDesign, setMemberDesign] = useState({
    bendingPsi: recordedStability ? "" : recordedBending,
    beforeStabilityPsi: recordedStability ? recordedBending : "",
    shearPsi: String(saved?.memberDesign?.shearPsi ?? ""),
    modulusPsi: String(saved?.memberDesign?.modulusPsi ?? ""),
    deflectionIn: String(saved?.memberDesign?.deflectionIn ?? ""),
    source: saved?.memberDesign?.source ?? "",
  });
  const [compareStability, setCompareStability] = useState(!!recordedStability);
  const [stability, setStability] = useState({
    adjustedMinModulusPsi: String(
      recordedStability?.adjustedMinModulusPsi ?? "",
    ),
    saggingEffectiveLengthIn: String(
      recordedStability?.saggingEffectiveLengthIn ?? "",
    ),
    hoggingEffectiveLengthIn: String(
      recordedStability?.hoggingEffectiveLengthIn ?? "",
    ),
    rotationRestraintConfirmed: !!recordedStability?.rotationRestraintConfirmed,
    source: recordedStability?.source ?? "",
  });
  const applyStability = memberChecks.strength && compareStability;
  const [twoSeatSource, setTwoSeatSource] = useState(
    saved?.twoSeat?.source ?? "",
  );
  const [seatLimits, setSeatLimits] = useState<
    Record<string, { loadedPsi: string; supportPsi: string }>
  >(() =>
    Object.fromEntries(
      saved?.twoSeat?.seats.map(({ supportId, loadedPsi, supportPsi }) => [
        supportId,
        { loadedPsi: String(loadedPsi), supportPsi: String(supportPsi) },
      ]) ?? [],
    ),
  );
  const [pressure, setPressure] = useState({
    loadedPsi: String(saved?.pressure?.loadedPsi ?? ""),
    supportPsi: String(saved?.pressure?.supportPsi ?? ""),
    source: saved?.pressure?.source ?? "",
  });
  const pressureEnabled = !!geometry.pressure && comparePressure;
  const [linkedKey, setLinkedKey] = useState(
    saved?.uplift ? upliftKey(saved.uplift) : "",
  );
  const [upliftBasis, setUpliftBasis] = useState(saved?.uplift?.basis ?? "");
  const linked = geometry.upliftOptions.find(
    (option) => upliftKey(option) === linkedKey,
  );
  const unresolvedLink = !!linkedKey && !linked;
  const [loads, setLoads] = useState(
    () =>
      saved?.loads.map(({ name, lbf, xIn, zIn }) => ({
        id: uid(),
        name,
        lbf: String(lbf),
        xIn: String(xIn),
        zIn: String(zIn),
      })) ?? [blankForce()],
  );
  const parsed = gravityBearingInputSchema.safeParse({
    basis,
    ...(compareTwoSeat &&
      geometry.twoSeat && {
        twoSeat: {
          source: twoSeatSource,
          seats: geometry.twoSeat.seats.map(({ supportId }) => ({
            supportId,
            loadedPsi: Number(seatLimits[supportId]?.loadedPsi),
            supportPsi: Number(seatLimits[supportId]?.supportPsi),
          })),
        },
      }),
    ...(compareTwoSeat &&
      seatRestraints.length > 0 && {
        seatRestraints: seatRestraints.map(seatRestraintInput),
      }),
    ...(compareTwoSeat &&
      compareMember &&
      geometry.member && {
        memberDesign: {
          ...(memberChecks.strength && {
            bendingPsi: Number(
              applyStability
                ? memberDesign.beforeStabilityPsi
                : memberDesign.bendingPsi,
            ),
            shearPsi: Number(memberDesign.shearPsi),
          }),
          ...(applyStability && {
            stability: {
              adjustedMinModulusPsi: Number(stability.adjustedMinModulusPsi),
              ...(stability.saggingEffectiveLengthIn.trim() && {
                saggingEffectiveLengthIn: Number(
                  stability.saggingEffectiveLengthIn,
                ),
              }),
              ...(stability.hoggingEffectiveLengthIn.trim() && {
                hoggingEffectiveLengthIn: Number(
                  stability.hoggingEffectiveLengthIn,
                ),
              }),
              rotationRestraintConfirmed: stability.rotationRestraintConfirmed,
              source: stability.source,
            },
          }),
          ...(memberChecks.deflection && {
            modulusPsi: Number(memberDesign.modulusPsi),
            deflectionIn: Number(memberDesign.deflectionIn),
          }),
          source: memberDesign.source,
        },
      }),
    ...(incomingIds.length > 0 && { incoming: incomingIds }),
    ...(linked && {
      uplift: {
        planId: linked.planId,
        caseName: linked.caseName,
        basis: upliftBasis,
      },
    }),
    ...(pressureEnabled && {
      pressure: {
        loadedPsi: Number(pressure.loadedPsi),
        supportPsi: Number(pressure.supportPsi),
        source: pressure.source,
      },
    }),
    loads: loads.map(({ name, lbf, xIn, zIn }) => ({
      name,
      lbf: Number(lbf),
      xIn: xIn.trim() ? Number(xIn) : NaN,
      zIn: zIn.trim() ? Number(zIn) : NaN,
    })),
  });
  const unchanged = !!(
    saved &&
    parsed.success &&
    savedTransferCurrent &&
    geometry.signature === saved.signature &&
    (!saved.pressure ||
      geometry.pressure?.signature === saved.pressureSignature) &&
    (!saved.uplift || linked?.signature === saved.upliftSignature) &&
    (!saved.twoSeat ||
      geometry.twoSeat?.signature === saved.twoSeatSignature) &&
    (!saved.seatRestraints ||
      gravitySeatRestraintSignature(geometry, saved.seatRestraints) ===
        saved.seatRestraintSignature) &&
    (!saved.memberDesign ||
      bearingMemberSignature(geometry.member, saved.memberDesign) ===
        saved.memberDesignSignature) &&
    saved.basis === parsed.data.basis &&
    JSON.stringify(saved.loads) === JSON.stringify(parsed.data.loads) &&
    JSON.stringify(saved.pressure) === JSON.stringify(parsed.data.pressure) &&
    JSON.stringify(saved.uplift) === JSON.stringify(parsed.data.uplift) &&
    JSON.stringify(saved.twoSeat) === JSON.stringify(parsed.data.twoSeat) &&
    JSON.stringify(saved.seatRestraints) ===
      JSON.stringify(parsed.data.seatRestraints) &&
    JSON.stringify(saved.memberDesign) ===
      JSON.stringify(parsed.data.memberDesign) &&
    JSON.stringify(saved.incoming ?? []) === JSON.stringify(incomingIds)
  );
  const unresolvedTwoSeat = compareTwoSeat && !geometry.twoSeat;
  const unresolvedMember = compareTwoSeat && compareMember && !geometry.member;
  const unresolvedRestraint =
    compareTwoSeat &&
    seatRestraints.length > 0 &&
    (!geometry.restraints ||
      seatRestraints.some(
        ({ seatId }) =>
          !geometry.twoSeat?.seats.some(
            ({ supportId }) => supportId === seatId,
          ),
      ));
  const preview =
    parsed.success &&
    !unchanged &&
    !unresolvedLink &&
    !unresolvedTwoSeat &&
    !unresolvedMember &&
    !unresolvedRestraint
      ? previewGravityBearing(geometry, parsed.data, incoming)
      : undefined;
  const update = (
    id: string,
    key: "name" | "lbf" | "xIn" | "zIn",
    value: string,
  ) =>
    setLoads((current) =>
      current.map((load) =>
        load.id === id ? { ...load, [key]: value } : load,
      ),
    );
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (
          parsed.success &&
          !unchanged &&
          !unresolvedLink &&
          !unresolvedIncoming &&
          !unresolvedTwoSeat &&
          !unresolvedMember &&
          !unresolvedRestraint
        )
          onSave(parsed.data);
      }}
    >
      <p className="small-note">
        Measure X and Z in the workspace directions from the member’s modeled
        origin. Enter 0 for a centered coordinate.
      </p>
      {incoming.length > 0 && (
        <fieldset className="field-section">
          <legend>Loads from upper members</legend>
          <p className="small-note">{bearingTransferScope}</p>
          {incoming.map((option) => {
            const checked = incomingIds.includes(option.pieceId);
            return (
              <label key={option.pieceId} className="field checkbox">
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={
                    !checked &&
                    ("problem" in option || incomingIds.length >= 12)
                  }
                  aria-label={`Include bearing load from ${option.label}`}
                  onChange={(event) =>
                    setIncomingIds(
                      event.target.checked
                        ? [...incomingIds, option.pieceId]
                        : incomingIds.filter((id) => id !== option.pieceId),
                    )
                  }
                />
                <span>
                  {option.label} ·{" "}
                  {"load" in option
                    ? `${Number(option.load.lbf.toPrecision(6))} lbf from saved case`
                    : option.problem}
                </span>
              </label>
            );
          })}
          <p>
            <a href={bearingTransferSource} target="_blank" rel="noreferrer">
              Force and moment reference
            </a>
          </p>
        </fieldset>
      )}
      {loads.map((load, index) => (
        <fieldset key={load.id} className="field-section">
          <legend>Load {index + 1}</legend>
          <label className="field">
            Load name
            <input
              required
              maxLength={80}
              value={load.name}
              placeholder={index ? "Applied load" : "Member self-weight"}
              onChange={(event) => update(load.id, "name", event.target.value)}
            />
          </label>
          {fields.map(({ key, label, min, max }) => (
            <label className="field" key={key}>
              {label}
              <input
                required
                min={min}
                max={max}
                type="number"
                step="any"
                value={load[key]}
                onChange={(event) => update(load.id, key, event.target.value)}
              />
            </label>
          ))}
          {loads.length > 1 && (
            <button
              className="text-button"
              type="button"
              onClick={() =>
                setLoads((current) =>
                  current.filter(({ id }) => id !== load.id),
                )
              }
            >
              Remove load {index + 1}
            </button>
          )}
        </fieldset>
      ))}
      {loads.length < 12 && (
        <button
          className="text-button"
          type="button"
          onClick={() => setLoads((current) => [...current, blankForce()])}
        >
          Add downward load
        </button>
      )}
      <label className="field">
        Load source and concurrent case
        <input
          required
          value={basis}
          maxLength={400}
          onChange={(event) => setBasis(event.target.value)}
        />
      </label>
      {geometry.pressure && (
        <fieldset className="field-section">
          <legend>Wood bearing pressure</legend>
          <p className="small-note">{woodBearingPressureScope}</p>
          <label className="field checkbox">
            <input
              type="checkbox"
              checked={comparePressure}
              onChange={(event) => setComparePressure(event.target.checked)}
            />
            Compare with adjusted bearing allowables
          </label>
          {pressureEnabled && (
            <>
              {(
                [
                  {
                    key: "loadedPsi",
                    label: "Loaded wood allowable (psi)",
                    grain: geometry.pressure.loadedGrain,
                  },
                  {
                    key: "supportPsi",
                    label: "Supporting wood allowable (psi)",
                    grain: geometry.pressure.supportGrain,
                  },
                ] as const
              ).map(({ key, label, grain }) => (
                <label className="field" key={key}>
                  {label}
                  <input
                    required
                    type="number"
                    min={0}
                    max={100000}
                    step="any"
                    value={pressure[key]}
                    onChange={(event) =>
                      setPressure({ ...pressure, [key]: event.target.value })
                    }
                  />
                  <small>Modeled bearing · {grain}.</small>
                </label>
              ))}
              <label className="field">
                Bearing allowable source
                <input
                  required
                  value={pressure.source}
                  maxLength={400}
                  onChange={(event) =>
                    setPressure({ ...pressure, source: event.target.value })
                  }
                />
              </label>
            </>
          )}
          <p>
            <a
              href={woodBearingPressureSource}
              target="_blank"
              rel="noreferrer"
            >
              2024 NDS Supplement
            </a>
          </p>
        </fieldset>
      )}
      {(geometry.twoSeat || compareTwoSeat) && (
        <fieldset className="field-section">
          <legend>Two-seat bearing reactions</legend>
          <p className="small-note">{twoSeatBearingScope}</p>
          <label className="field checkbox">
            <input
              type="checkbox"
              checked={compareTwoSeat}
              onChange={(event) => setCompareTwoSeat(event.target.checked)}
            />
            Calculate reactions for two seats
          </label>
          {unresolvedTwoSeat && (
            <p className="form-error">
              This joint needs two separate rectangular wood bearing seats on
              distinct supports.
            </p>
          )}
          {compareTwoSeat && geometry.twoSeat && (
            <>
              {geometry.twoSeat.seats.map(({ supportId, label, rectangle }) => (
                <fieldset key={supportId} className="field-section">
                  <legend>Bearing on {label}</legend>
                  {(
                    [
                      {
                        key: "loadedPsi",
                        label: "Loaded wood allowable (psi)",
                        grain: rectangle.loadedGrain,
                      },
                      {
                        key: "supportPsi",
                        label: "Supporting wood allowable (psi)",
                        grain: rectangle.supportGrain,
                      },
                    ] as const
                  ).map(({ key, label, grain }) => (
                    <label key={key} className="field">
                      {label}
                      <input
                        required
                        type="number"
                        min={0}
                        max={100000}
                        step="any"
                        value={seatLimits[supportId]?.[key] ?? ""}
                        onChange={(event) =>
                          setSeatLimits((current) => ({
                            ...current,
                            [supportId]: {
                              ...current[supportId],
                              [key]: event.target.value,
                            },
                          }))
                        }
                      />
                      <small>Modeled bearing · {grain}.</small>
                    </label>
                  ))}
                </fieldset>
              ))}
              <label className="field">
                Two-seat stiffness and allowable source
                <input
                  required
                  value={twoSeatSource}
                  maxLength={400}
                  onChange={(event) => setTwoSeatSource(event.target.value)}
                />
              </label>
            </>
          )}
          <p>
            <a href={twoSeatBearingSource} target="_blank" rel="noreferrer">
              Linear contact pressure model
            </a>
          </p>
        </fieldset>
      )}
      {compareTwoSeat &&
        geometry.twoSeat &&
        (geometry.restraints || seatRestraints.length > 0) && (
          <BearingSeatRestraintFields
            seats={geometry.twoSeat.seats}
            options={
              seatRestraints.length ? geometry.restraints?.options() : undefined
            }
            drafts={seatRestraints}
            onChange={setSeatRestraints}
          />
        )}
      {compareTwoSeat && (geometry.member || compareMember) && (
        <fieldset className="field-section">
          <legend>Sawn member strength and deflection</legend>
          <label className="field checkbox">
            <input
              type="checkbox"
              checked={compareMember}
              onChange={(event) => setCompareMember(event.target.checked)}
            />
            Compare bending, shear and deflection
          </label>
          {unresolvedMember && (
            <p className="form-error">
              Use intact, level rectangular sawn lumber with confirmed grain and
              two seats separated along its length.
            </p>
          )}
          {compareMember && geometry.member && (
            <>
              <p className="small-note">{bearingMemberScope}</p>
              <label className="field checkbox">
                <input
                  type="checkbox"
                  checked={memberChecks.strength}
                  onChange={(event) =>
                    setMemberChecks({
                      ...memberChecks,
                      strength: event.target.checked,
                    })
                  }
                />
                Bending and shear limits
              </label>
              <label className="field checkbox">
                <input
                  type="checkbox"
                  checked={memberChecks.deflection}
                  onChange={(event) =>
                    setMemberChecks({
                      ...memberChecks,
                      deflection: event.target.checked,
                    })
                  }
                />
                Flexural deflection limit
              </label>
              {!memberChecks.strength && !memberChecks.deflection && (
                <p className="form-error">
                  Choose at least one member comparison for this case.
                </p>
              )}
              {memberChecks.strength && (
                <label className="field checkbox">
                  <input
                    type="checkbox"
                    checked={compareStability}
                    onChange={(event) =>
                      setCompareStability(event.target.checked)
                    }
                  />
                  Calculate beam lateral stability
                </label>
              )}
              {memberFields
                .filter(({ group }) => memberChecks[group])
                .map(({ key, label, max }) => {
                  const inputKey =
                    applyStability && key === "bendingPsi"
                      ? "beforeStabilityPsi"
                      : key;
                  return (
                    <label key={inputKey} className="field">
                      {inputKey === "beforeStabilityPsi"
                        ? "Bending value before stability (psi)"
                        : label}
                      <input
                        required
                        type="number"
                        min={0}
                        max={max}
                        step="any"
                        value={memberDesign[inputKey]}
                        onChange={(event) =>
                          setMemberDesign({
                            ...memberDesign,
                            [inputKey]: event.target.value,
                          })
                        }
                      />
                    </label>
                  );
                })}
              {applyStability && (
                <fieldset className="field-section">
                  <legend>Compression edge restraint</legend>
                  <p className="small-note">{beamLateralStabilityScope}</p>
                  <p className="small-note">
                    Enter the bending value with all applicable adjustments
                    except the beam stability factor. Use effective lengths from
                    the restraint and loading calculation. Leave an edge blank
                    when this case produces no bending in that direction.
                  </p>
                  {stabilityFields.map(({ key, label, min, max }) => (
                    <label key={key} className="field">
                      {label}
                      <input
                        type="number"
                        required={key === "adjustedMinModulusPsi"}
                        step="any"
                        min={min}
                        max={max}
                        value={stability[key]}
                        onChange={(event) =>
                          setStability({
                            ...stability,
                            [key]: event.target.value,
                          })
                        }
                      />
                    </label>
                  ))}
                  <label className="field">
                    Beam restraint and effective-length source
                    <input
                      required
                      maxLength={400}
                      value={stability.source}
                      onChange={(event) =>
                        setStability({
                          ...stability,
                          source: event.target.value,
                        })
                      }
                    />
                  </label>
                  <label className="field checkbox">
                    <input
                      type="checkbox"
                      checked={stability.rotationRestraintConfirmed}
                      onChange={(event) =>
                        setStability({
                          ...stability,
                          rotationRestraintConfirmed: event.target.checked,
                        })
                      }
                    />
                    Bearing restraints prevent rotation and lateral movement
                  </label>
                  <p>
                    <a
                      href={beamLateralStabilitySource}
                      target="_blank"
                      rel="noreferrer"
                    >
                      2018 NDS Appendix D beam stability
                    </a>
                  </p>
                </fieldset>
              )}
              <label className="field">
                Member design values and deflection source
                <input
                  required
                  maxLength={400}
                  value={memberDesign.source}
                  onChange={(event) =>
                    setMemberDesign({
                      ...memberDesign,
                      source: event.target.value,
                    })
                  }
                />
                <small>
                  Record the applicable code and load combination, then cite the
                  adjusted wood values and any deflection criterion used in this
                  case.
                </small>
              </label>
              <p>
                <a href={bearingMemberSource} target="_blank" rel="noreferrer">
                  Elastic beam calculation
                </a>
              </p>
            </>
          )}
        </fieldset>
      )}
      {(geometry.pressure || unresolvedLink) && (
        <fieldset className="field-section">
          <legend>Check screw tension at the bearing seat</legend>
          <p className="small-note">{bearingUpliftScope}</p>
          {geometry.upliftOptions.length > 0 || unresolvedLink ? (
            <label className="field">
              Withdrawal-only screw case
              <select
                value={linkedKey}
                onChange={(event) => setLinkedKey(event.target.value)}
              >
                <option value="">Bearing alone</option>
                {unresolvedLink && (
                  <option value={linkedKey} disabled>
                    Previously linked case needs review
                  </option>
                )}
                {geometry.upliftOptions.map((option) => (
                  <option key={upliftKey(option)} value={upliftKey(option)}>
                    {option.label} · {option.force} lbf
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p className="small-note">
              Save a withdrawal-only service load case on a single vertical SDWS
              screw joining these members.
            </p>
          )}
          {linked && (
            <label className="field">
              Concurrent bearing and screw load basis
              <input
                required
                value={upliftBasis}
                maxLength={400}
                onChange={(event) => setUpliftBasis(event.target.value)}
              />
            </label>
          )}
          {geometry.pressure && (
            <button
              className="text-button"
              type="button"
              onClick={() =>
                onOpenScrews(geometry.supportIds[0], linked?.planId)
              }
            >
              {linked
                ? "Open linked screw plan"
                : "Open screw planning for this joint"}
            </button>
          )}
          <p>
            <a href={sdwsStrengthReport.url} target="_blank" rel="noreferrer">
              IAPMO ER-192 SDWS evaluation
            </a>
          </p>
        </fieldset>
      )}
      {preview && (
        <ul
          aria-label="Bearing load preview"
          aria-live="polite"
          className={preview.state === "inside" ? undefined : "form-error"}
        >
          {preview.lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      <div className="button-row">
        <button
          className="button secondary"
          type="submit"
          disabled={
            !parsed.success ||
            unchanged ||
            unresolvedLink ||
            unresolvedIncoming ||
            unresolvedTwoSeat ||
            unresolvedMember ||
            unresolvedRestraint
          }
        >
          Save bearing load case
        </button>
        {saved && (
          <button
            className="text-button"
            type="button"
            onClick={() => onSave(null)}
          >
            Remove bearing load case
          </button>
        )}
      </div>
    </form>
  );
}

export function GravityBearingPanel({
  project,
  pieceId,
  wood,
  requestedCase,
  onSave,
  onOpenScrews,
  onOpenBearing,
}: {
  project: Project;
  pieceId: string;
  wood: WoodSupportReview;
  requestedCase?: string;
  onSave: (input: GravityBearingInput | null, caseName?: string) => void;
  onOpenScrews: (supportId: string, planId?: string) => void;
  onOpenBearing: (pieceId: string, caseName?: string) => void;
}) {
  const cases = project.gravityBearingCases ?? [];
  const localCases = cases
    .filter((entry) => entry.pieceId === pieceId)
    .sort((a, b) => (a.caseName ?? "").localeCompare(b.caseName ?? ""));
  const [selection, setSelection] = useState(
    () => requestedCase ?? localCases[0]?.caseName ?? "",
  );
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const activeKey = gravityBearingCaseNameKey(selection);
  const {
    geometry,
    incoming,
    entry: saved,
    review,
  } = useMemo(
    () => inspectGravityBearing(project, pieceId, wood, selection || undefined),
    [project, pieceId, wood, selection],
  );
  const caseName = saved?.caseName ?? (selection || undefined);
  const targetIds = new Set(
    wood.get(pieceId)?.supports.map((support) => support.pieceId),
  );
  const names = new Map<string, string>();
  for (const entry of cases) {
    if (
      entry.caseName &&
      (entry.pieceId === pieceId ||
        targetIds.has(entry.pieceId) ||
        wood
          .get(entry.pieceId)
          ?.supports.some((support) => support.pieceId === pieceId))
    ) {
      names.set(gravityBearingCaseNameKey(entry.caseName), entry.caseName);
    }
  }
  for (const entry of localCases) {
    if (entry.caseName)
      names.set(gravityBearingCaseNameKey(entry.caseName), entry.caseName);
  }
  if (caseName) names.set(activeKey, caseName);
  const localNames = new Set(
    localCases.map((entry) => gravityBearingCaseNameKey(entry.caseName)),
  );
  const parsedName = gravityBearingCaseNameSchema.safeParse(name);
  const duplicate =
    parsedName.success &&
    localNames.has(gravityBearingCaseNameKey(parsedName.data));
  const select = (next: string) => {
    setSelection(next);
    setAdding(false);
    setName("");
  };
  const save = (input: GravityBearingInput | null) => onSave(input, caseName);
  const options = [...names].sort(([, a], [, b]) => a.localeCompare(b));
  return (
    <details className="field-section" data-gravity-bearing>
      <summary>Check vertical bearing loads</summary>
      <p>{gravityBearingScope}</p>
      <label className="field">
        Bearing load case
        <select
          value={activeKey}
          onChange={(event) => select(names.get(event.target.value) ?? "")}
        >
          <option value="">Unnamed case</option>
          {options.map(([key, label]) => (
            <option key={key} value={key}>
              {label}
              {localNames.has(key) ? "" : " (unsaved on this member)"}
            </option>
          ))}
        </select>
      </label>
      {!("problem" in geometry) && (
        <button
          type="button"
          className="text-button"
          onClick={() => setAdding(!adding)}
        >
          {adding ? "Cancel new case" : "Add bearing case"}
        </button>
      )}
      {adding && (
        <div className="field-section">
          <label className="field">
            New bearing case name
            <input
              value={name}
              maxLength={80}
              onChange={(event) => setName(event.target.value)}
            />
            <small>
              Use the same case name on connected members to link forces for
              that case.
            </small>
          </label>
          {duplicate && (
            <p className="form-error">
              This member already has a case with that name. Select it above.
            </p>
          )}
          <button
            type="button"
            className="button secondary"
            disabled={!parsedName.success || duplicate}
            onClick={() => {
              if (parsedName.success && !duplicate) select(parsedName.data);
            }}
          >
            Use case name
          </button>
        </div>
      )}
      {review && (
        <ul
          aria-label="Saved bearing load check"
          className={review.state === "inside" ? undefined : "form-error"}
        >
          {review.lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      {"problem" in geometry ? (
        <>
          {!review && <p className="small-note">{geometry.problem}</p>}
          {saved && (
            <button
              className="text-button"
              type="button"
              onClick={() => save(null)}
            >
              Remove bearing load case
            </button>
          )}
        </>
      ) : (
        <>
          <p className="small-note">
            Bearing on{" "}
            {[
              ...geometry.supportIds.map((id) => partLabel(project, id)),
              ...(geometry.onFloor ? ["the modeled floor"] : []),
            ].join(", ")}
            .
          </p>
          {!geometry.onFloor &&
            geometry.supportIds.map((id) => (
              <button
                className="text-button"
                type="button"
                key={id}
                onClick={() => onOpenBearing(id, caseName)}
              >
                Check bearing below on {partLabel(project, id)}
              </button>
            ))}
          <GravityBearingForm
            key={`${pieceId}/${activeKey}/${JSON.stringify(saved)}`}
            geometry={geometry}
            saved={saved}
            onSave={save}
            onOpenScrews={onOpenScrews}
            incoming={incoming}
            savedTransferCurrent={!saved?.incoming || review?.state !== "stale"}
          />
        </>
      )}
      <p>
        <a href={gravityBearingSource} target="_blank" rel="noreferrer">
          Support polygon equilibrium reference
        </a>
      </p>
    </details>
  );
}
