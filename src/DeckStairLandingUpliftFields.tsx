import type { LandingUpliftPreview } from "./deckStairLandingUplift";
import { landingTransferKey, type DeckStairLandingUpliftInput } from "./deckStairLandingUpliftSchema";
import { stairDimension } from "./deckStairLayout";
import type { Project } from "./model";
import { partLabel } from "./partLabels";

type PostDraft = { postId: string; design: string; upper: string; base: string; connections: string;
  foundationMethod: "documented" | "footing-weight"; foundationAllowable: string; effectivePcf: string; weightFactor: string; foundationSource: string };
type TransferDraft = { bearingId: string; joistId?: string; design: string; allowable: string; source: string };
export type LandingUpliftDraft = { gravityFactor: string; source: string; posts: PostDraft[]; transfers: TransferDraft[] };
const PostDefault = (postId: string): PostDraft => ({ postId, design: "0", upper: "", base: "", connections: "", foundationMethod: "documented",
  foundationAllowable: "", effectivePcf: "", weightFactor: "", foundationSource: "" });
const TransferDefault = ({ bearingId, joistId }: LandingUpliftPreview["transfers"][number]): TransferDraft => ({ bearingId, joistId, design: "0", allowable: "", source: "" });
const number = (value: string) => value.trim() ? Number(value) : undefined;

export function upliftFormDefaults(saved?: DeckStairLandingUpliftInput): LandingUpliftDraft {
  return { gravityFactor: String(saved?.gravityFactor ?? 1), source: saved?.source ?? "", posts: saved?.posts.map((post) => ({
    ...PostDefault(post.postId), design: String(post.designLbf), upper: String(post.upperLbf), base: String(post.baseLbf),
    connections: post.connections, foundationMethod: post.foundation.method, foundationSource: post.foundationSource,
    ...(post.foundation.method === "documented" ? { foundationAllowable: String(post.foundation.allowableLbf) }
      : { effectivePcf: String(post.foundation.effectivePcf), weightFactor: String(post.foundation.weightFactor) }),
  })) ?? [], transfers: saved?.transfers.map(({ bearingId, joistId, designLbf, allowableLbf, source }) =>
    ({ bearingId, joistId, design: String(designLbf), allowable: String(allowableLbf), source })) ?? [] };
}

export function upliftFormInput(draft: LandingUpliftDraft) {
  return { gravityFactor: number(draft.gravityFactor), source: draft.source,
    posts: draft.posts.map((post) => ({ postId: post.postId, designLbf: number(post.design), upperLbf: number(post.upper), baseLbf: number(post.base),
      connections: post.connections, foundationSource: post.foundationSource,
      foundation: post.foundationMethod === "documented" ? { method: post.foundationMethod, allowableLbf: number(post.foundationAllowable) }
        : { method: post.foundationMethod, effectivePcf: number(post.effectivePcf), weightFactor: number(post.weightFactor) },
    })), transfers: draft.transfers.map((row) => ({ bearingId: row.bearingId, joistId: row.joistId, designLbf: number(row.design), allowableLbf: number(row.allowable), source: row.source })) };
}

export function DeckStairLandingUpliftFields({ project, preview, value, onChange }: {
  project: Project; preview?: LandingUpliftPreview; value: LandingUpliftDraft; onChange: (next: LandingUpliftDraft) => void;
}) {
  const posts = (preview?.posts ?? []).filter((row) => !value.posts.some(({ postId }) => postId === row.postId));
  const transfers = (preview?.transfers ?? []).filter((row) => !value.transfers.some((item) =>
    landingTransferKey(row.bearingId, row.joistId) === landingTransferKey(item.bearingId, item.joistId)));
  const transferLabel = ({ bearingId, joistId }: { bearingId: string; joistId?: string }) =>
    joistId ? `${partLabel(project, joistId)} to ${partLabel(project, bearingId)}` : `Landing to ${partLabel(project, bearingId)}`;
  const updatePost = (index: number, patch: Partial<PostDraft>) => onChange({ ...value, posts: value.posts.map((row, i) => i === index ? { ...row, ...patch } : row) });
  const updateTransfer = (index: number, patch: Partial<TransferDraft>) => onChange({ ...value, transfers: value.transfers.map((row, i) => i === index ? { ...row, ...patch } : row) });
  return <fieldset>
    <legend>Uplift transfer and foundation resistance</legend>
    <p>Record compatible allowable-stress design values for the installed assemblies. Include governing documented demands and allowables adjusted for simultaneous actions where applicable.</p>
    <label className="field">Stabilizing dead load fraction in the modeled live case<input type="number" min="0" max="1" step="any" required
      value={value.gravityFactor} onChange={(event) => onChange({ ...value, gravityFactor: event.target.value })} /></label>
    <label className="field">Uplift load cases and dead load basis<input required maxLength={400} value={value.source}
      onChange={(event) => onChange({ ...value, source: event.target.value })} /></label>
    {!preview && <p>Model four posts and two transverse bearing rows to review the uplift connections.</p>}
    {(posts.some(({ demandLbf }) => demandLbf > 0.00001) || transfers.some(({ demandLbf }) => demandLbf > 0.00001)) && <button type="button" className="text-button" onClick={() => onChange({
      ...value, posts: [...value.posts, ...posts.filter(({ demandLbf }) => demandLbf > 0.00001).map(({ postId }) => PostDefault(postId))],
      transfers: [...value.transfers, ...transfers.filter(({ demandLbf }) => demandLbf > 0.00001).map(TransferDefault)],
    })}>Add joints with modeled uplift</button>}
    {transfers.length > 0 && <label className="field">Add a framing transfer detail<select value="" onChange={(event) => {
      const chosen = transfers.find((item) => landingTransferKey(item.bearingId, item.joistId) === event.target.value);
      if (chosen) onChange({ ...value, transfers: [...value.transfers, TransferDefault(chosen)] });
    }}>
      <option value="">Choose a modeled joint</option>
      {transfers.map((row) => <option key={landingTransferKey(row.bearingId, row.joistId)} value={landingTransferKey(row.bearingId, row.joistId)}>{transferLabel(row)}</option>)}
    </select></label>}
    {posts.length > 0 && <label className="field">Add a post uplift detail<select value="" onChange={(event) => {
      if (event.target.value) onChange({ ...value, posts: [...value.posts, PostDefault(event.target.value)] });
    }}>
      <option value="">Choose a modeled post</option>
      {posts.map(({ postId }) => <option key={postId} value={postId}>{partLabel(project, postId)}</option>)}
    </select></label>}
    {value.transfers.map((row, i) => <fieldset key={landingTransferKey(row.bearingId, row.joistId)}>
      <legend>{transferLabel(row)} uplift</legend>
      <label className="field">Documented design demand (lbf)<input type="number" min="0" step="any" required value={row.design}
        onChange={(event) => updateTransfer(i, { design: event.target.value })} /></label>
      <label className="field">Framing transfer allowable (lbf)<input type="number" min="0.01" step="any" required value={row.allowable}
        onChange={(event) => updateTransfer(i, { allowable: event.target.value })} /></label>
      <label className="field">Transfer connector detail and source<input required maxLength={400} value={row.source}
        onChange={(event) => updateTransfer(i, { source: event.target.value })} /></label>
      <button type="button" className="text-button" onClick={() => onChange({ ...value, transfers: value.transfers.filter((_, index) => index !== i) })}>Remove transfer detail</button>
    </fieldset>)}
    {value.posts.map((row, i) => <fieldset key={row.postId}>
      <legend>Uplift at {partLabel(project, row.postId)}</legend>
      <label className="field">Documented design demand (lbf)<input type="number" min="0" step="any" required value={row.design}
        onChange={(event) => updatePost(i, { design: event.target.value })} /></label>
      <label className="field">Post and top connection allowable (lbf)<input type="number" min="0.01" step="any" required value={row.upper}
        onChange={(event) => updatePost(i, { upper: event.target.value })} /></label>
      <label className="field">Base and concrete anchorage allowable (lbf)<input type="number" min="0.01" step="any" required value={row.base}
        onChange={(event) => updatePost(i, { base: event.target.value })} /></label>
      <label className="field">Post connection details and sources<input required maxLength={400} value={row.connections}
        onChange={(event) => updatePost(i, { connections: event.target.value })} /></label>
      <label className="field">Footing resistance basis<select value={row.foundationMethod}
        onChange={(event) => updatePost(i, { foundationMethod: event.target.value as PostDraft["foundationMethod"] })}>
        <option value="documented">Documented foundation resistance</option><option value="footing-weight">Isolated pad weight for centered vertical uplift</option>
      </select></label>
      {row.foundationMethod === "documented" ? <label className="field">Foundation uplift allowable (lbf)<input type="number" min="0.01" step="any" required
        value={row.foundationAllowable} onChange={(event) => updatePost(i, { foundationAllowable: event.target.value })} /></label> : <>
        <p>Use only for an isolated pad with centered axial uplift and the applicable effective concrete weight and reduction. This comparison credits concrete only.</p>
        <label className="field">Effective concrete unit weight (pcf)<input type="number" min="0.01" step="any" required value={row.effectivePcf}
          onChange={(event) => updatePost(i, { effectivePcf: event.target.value })} /></label>
        <label className="field">Credited fraction of pad weight<input type="number" min="0.01" max="1" step="any" required value={row.weightFactor}
          onChange={(event) => updatePost(i, { weightFactor: event.target.value })} /></label>
      </>}
      <label className="field">Foundation uplift design source<input required maxLength={400} value={row.foundationSource}
        onChange={(event) => updatePost(i, { foundationSource: event.target.value })} /></label>
      <button type="button" className="text-button" onClick={() => onChange({ ...value, posts: value.posts.filter((_, index) => index !== i) })}>Remove post uplift detail</button>
    </fieldset>)}
    {preview?.posts.some(({ demandLbf }) => demandLbf > 0.00001) && <p>Largest governing post uplift {stairDimension(Math.max(...preview.posts.map(({ demandLbf }) => demandLbf)))} lbf.</p>}
  </fieldset>;
}
