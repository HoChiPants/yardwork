import { useState } from "react";
import { homeDepotReferenceKey } from "./homeDepotCatalogSchema";
import type { Project, Section } from "./model";
import { sidingFinishTrim, sidingInstallation, sidingJChannel, sidingPanelReferenceIssue, sidingPanels, sidingStarter } from "./sidingProductEvidence";
import { reviewWallSiding, sidingGuideLines, sidingMaterialOrders, sidingReviews, wallSidingScope } from "./wallSiding";
import type { WallSiding } from "./wallSidingSchema";

type Review = NonNullable<ReturnType<typeof reviewWallSiding>>;

export function WallSidingPlot({ review }: { review: Review }) {
  const { width, height, wall, plan, courses, openings, starter, surrounds, topFinish } = review;
  return <>
    <svg role="img" aria-label={`${wall.name} ${plan.face} siding course map`} width="100%"
      viewBox={`-2 -2 ${width + 4} ${height + 4}`}>
      <rect x={0} y={0} width={width} height={height} fill="#eeece6" />
      {courses.map(({ x, y, width, height: rise }, index) => <rect key={index} x={x} y={height - y - rise}
        width={width} height={rise} fill={index % 2 ? "#dde0d8" : "#eeece6"} stroke="#657062" strokeWidth=".55" />)}
      {openings.map(({ x, y, width, height: rise }, index) => <rect key={index} x={x} y={height - y - rise}
        width={width} height={rise} fill="#505b61" />)}
      {[starter, surrounds, topFinish].map((segments, group) => <g key={group}
        stroke={["#387959", "#244d71", "#815021"][group]} strokeWidth="1" strokeDasharray={group === 2 ? "2 2" : undefined}>
        {segments.map(({ x1, x2, y1, y2 }, index) => <line key={index} x1={x1} x2={x2} y1={height - y1} y2={height - y2} />)}
      </g>)}
    </svg>
    <p className="small-note">Green shows starter, blue shows J-channel, and dashed brown shows finish trim.</p>
  </>;
}

export function WallSidingGuide({ project }: { project: Project }) {
  const reviews = sidingReviews(project);
  return reviews.length ? <section aria-label="Illustrated siding plans">
    <h3>Exterior siding</h3>
    {reviews.map((review) => <section key={review.wall.id}>
      <h4>{review.wall.name} · {review.plan.face} face</h4>
      <WallSidingPlot review={review} />
      <ul>{sidingGuideLines(review, project.homeDepotReferences).map((line) => <li key={line}>{line}</li>)}</ul>
      <ul>{sidingMaterialOrders([review]).map(({ product }) => <li key={product.id}>
        <a href={product.listing?.url}>{product.name} · model {product.model}</a>
        {" · "}<a href={product.facts[0].url}>Manufacturer data</a>
        {product.discrepancies.length > 0 && <p>{product.discrepancies.join(" ")}</p>}
      </li>)}</ul>
      <a href={sidingInstallation}>Ply Gem installation instructions</a>
    </section>)}
  </section> : null;
}

export function WallSidingPanel({ project, initialWall, onApply, onBrowse }: {
  project: Project; initialWall: string | null;
  onApply: (wall: Section, plan: WallSiding) => void;
  onBrowse: () => void;
}) {
  const walls = project.sections.filter(({ generator }) => generator?.type === "wall");
  const initial = walls.find(({ id }) => id === initialWall) ?? walls[0];
  const [wallId, setWallId] = useState(initial?.id ?? "");
  const [productId, setProductId] = useState(initial?.wallSiding?.panel.id ?? sidingPanels[0].product.id);
  const [face, setFace] = useState<WallSiding["face"]>(initial?.wallSiding?.face ?? "back");
  const [extraPercent, setExtraPercent] = useState(initial?.wallSiding?.extraPercent ?? 10);
  const [draft, setDraft] = useState<Review>();
  const wall = walls.find(({ id }) => id === wallId);
  const profile = sidingPanels.find(({ product }) => product.id === productId);
  const references = (project.homeDepotReferences ?? []).filter((reference) => /siding/i.test(reference.name) ||
    ("internetNumber" in reference && sidingPanels.some(({ product }) => product.listing?.internetNumber === reference.internetNumber)));
  const qualification = (id: string) => {
    const verified = sidingPanels.find(({ product }) => product.listing?.internetNumber === id);
    const saved = references.find((entry) => "internetNumber" in entry && entry.internetNumber === id);
    if (!verified) return "Reference only · no reviewed carton and profile match.";
    return saved && sidingPanelReferenceIssue(saved, verified);
  };
  const issue = profile?.product.listing && qualification(profile.product.listing.internetNumber);

  return <>
    <h2 id="modal-title">Plan wall siding</h2>
    <form onChange={() => setDraft(undefined)} onSubmit={(event) => {
      event.preventDefault();
      if (wall && profile && !issue) setDraft(reviewWallSiding(wall, {
        face, extraPercent, panel: profile.product, starter: sidingStarter, jChannel: sidingJChannel, finishTrim: sidingFinishTrim,
      }));
    }}>
      <label className="field">Framed wall
        <select value={wallId} onChange={(event) => {
          const selected = walls.find(({ id }) => id === event.target.value);
          setWallId(event.target.value);
          setFace(selected?.wallSiding?.face ?? "back");
          setExtraPercent(selected?.wallSiding?.extraPercent ?? 10);
          setProductId(selected?.wallSiding?.panel.id ?? sidingPanels[0].product.id);
        }}>
          {walls.map(({ id, name }) => <option value={id} key={id}>{name}</option>)}
        </select>
      </label>
      <label className="field">Exterior face
        <select value={face} onChange={(event) => setFace(event.target.value as WallSiding["face"])}>
          <option value="front">Front</option><option value="back">Back</option>
        </select>
      </label>
      <label className="field">Siding carton
        <select value={productId} onChange={(event) => setProductId(event.target.value)}>
          {sidingPanels.map(({ product, exposure, piecesPerCarton }) => <option value={product.id} key={product.id}>
            {product.name} · {exposure} in exposure · {piecesPerCarton} per carton
          </option>)}
        </select>
      </label>
      <label className="field">Extra panels (%)
        <input type="number" min={0} max={30} required value={Number.isFinite(extraPercent) ? extraPercent : ""}
          onChange={(event) => setExtraPercent(event.target.valueAsNumber)} />
      </label>
      {issue && <p role="status">{issue}</p>}
      <button type="submit" className="button secondary" disabled={!wall || !profile || !!issue}>Preview siding layout</button>
    </form>
    <details className="field-section">
      <summary>Compare siding products</summary>
      <ul>{sidingPanels.map(({ product, exposure, length, piecesPerCarton, coverage }) => <li key={product.id}>
        {product.name} · {exposure} in exposure · {length} in stock · {piecesPerCarton} panels / {coverage} sq ft per carton.
        {" "}<a href={product.listing?.url}>Home Depot #{product.listing?.internetNumber}</a>
        {" · "}<a href={product.facts[0].url}>Ply Gem specification</a>
      </li>)}</ul>
      {!!references.length && <ul aria-label="Saved siding product comparisons">{references.map((reference) => {
        const id = "internetNumber" in reference ? reference.internetNumber : "";
        const problem = qualification(id);
        const selected = sidingPanels.find(({ product }) => product.listing?.internetNumber === id);
        return <li key={homeDepotReferenceKey(reference)}>{reference.name} · {problem ?? "Reviewed for the current siding workflow"}
          {!problem && selected && <button type="button" className="text-button" onClick={() => {
            setDraft(undefined);
            setProductId(selected.product.id);
          }}>Choose saved carton</button>}
        </li>;
      })}</ul>}
      <button type="button" className="text-button" onClick={onBrowse}>Search Home Depot catalog</button>
    </details>
    {draft ? <>
      <WallSidingPlot review={draft} />
      <ul>{sidingGuideLines(draft, project.homeDepotReferences).map((line) => <li key={line}>{line}</li>)}</ul>
      <button type="button" className="button primary"
        onClick={() => onApply(draft.wall, draft.plan)}>{wall?.wallSiding ? "Replace siding plan" : "Save siding plan"}</button>
    </> : wall?.wallSiding ? <WallSidingGuide project={{ ...project, sections: [wall] }} /> : <p className="small-note">{wallSidingScope}</p>}
  </>;
}
