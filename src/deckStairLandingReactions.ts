import { floorBearingTolerance as epsilon } from "./floorBearingSeats";

type Interval = { low: number; high: number };
export type LandingReactionGrid = [
  { stationIn: number; posts: [{ id: string; acrossIn: number }, { id: string; acrossIn: number }] },
  { stationIn: number; posts: [{ id: string; acrossIn: number }, { id: string; acrossIn: number }] },
];
export type LandingLoadZone = { travel: Interval; across: Interval; deadLbf: number; liveLbf: number };
type SignedShare = { positive: number; negative: number };

/** Mean positive and negative parts of a linear influence over a uniform load strip. */
function signedMean(interval: Interval, influence: (value: number) => number): SignedShare {
  const a = influence(interval.low), b = influence(interval.high);
  if (a >= 0 && b >= 0) return { positive: (a + b) / 2, negative: 0 };
  if (a <= 0 && b <= 0) return { positive: 0, negative: (a + b) / 2 };
  const rise = Math.max(a, b), fall = Math.min(a, b), total = rise - fall;
  return { positive: (rise / total) * rise / 2, negative: (-fall / total) * fall / 2 };
}

function transfer(interval: Interval, from: number, to: number, far: boolean) {
  return signedMean(interval, (value) => far ? (value - from) / (to - from) : (to - value) / (to - from));
}

function joistShare(interval: Interval, stations: readonly number[], index: number): SignedShare {
  const width = interval.high - interval.low;
  const share = { positive: 0, negative: 0 };
  if (width <= epsilon) return share;
  const firstSpan = Math.max(0, index - 1), lastSpan = Math.min(stations.length - 2, index);
  for (let span = firstSpan; span <= lastSpan; span++) {
    const from = stations[span], to = stations[span + 1];
    const low = span === 0 ? interval.low : Math.max(interval.low, from);
    const high = span === stations.length - 2 ? interval.high : Math.min(interval.high, to);
    if (high <= low) continue;
    const segment = transfer({ low, high }, from, to, index === span + 1);
    const fraction = (high - low) / width;
    share.positive += segment.positive * fraction;
    share.negative += segment.negative * fraction;
  }
  return share;
}

function reaction(zones: readonly LandingLoadZone[], travel: (interval: Interval) => SignedShare,
  across: (interval: Interval) => SignedShare) {
  let deadLbf = 0, maxLiveLbf = 0, minLiveLbf = 0;
  for (const zone of zones) {
    const a = travel(zone.travel), b = across(zone.across);
    const positive = a.positive * b.positive + a.negative * b.negative;
    const negative = a.positive * b.negative + a.negative * b.positive;
    deadLbf += zone.deadLbf * (positive + negative);
    maxLiveLbf += zone.liveLbf * positive;
    minLiveLbf += zone.liveLbf * negative;
  }
  return { deadLbf, uniformLbf: deadLbf + maxLiveLbf + minLiveLbf, maxLbf: deadLbf + maxLiveLbf, minLbf: deadLbf + minLiveLbf };
}

/** Two simple support lines, each on two simple supports. Live load may occupy the favorable or adverse parts independently. */
export function landingPostReactions(rows: LandingReactionGrid, zones: readonly LandingLoadZone[]) {
  if (rows[1].stationIn - rows[0].stationIn <= epsilon || rows.some(({ posts }) => posts[1].acrossIn - posts[0].acrossIn <= epsilon)) return [];
  return rows.flatMap((row, i) => row.posts.map((post, j) => ({ postId: post.id,
    ...reaction(zones, (interval) => transfer(interval, rows[0].stationIn, rows[1].stationIn, i === 1),
      (interval) => transfer(interval, row.posts[0].acrossIn, row.posts[1].acrossIn, j === 1)),
  })));
}

/** Direct decking-to-row transfer or individual joist seats under simple decking spans. */
export function landingTransferReactions(rows: [{ id: string; stationIn: number }, { id: string; stationIn: number }],
  zones: readonly LandingLoadZone[], joists?: readonly { id: string; acrossIn: number }[]) {
  if (rows[1].stationIn - rows[0].stationIn <= epsilon) return [];
  const stations = joists?.map(({ acrossIn }) => acrossIn);
  if (stations && (stations.length < 2 || stations.some((value, index) => index > 0 && value - stations[index - 1] <= epsilon))) return [];
  return rows.flatMap<{ bearingId: string; joistId?: string } & ReturnType<typeof reaction>>(({ id: bearingId }, i) => {
    const travel = (interval: Interval) => transfer(interval, rows[0].stationIn, rows[1].stationIn, i === 1);
    return joists && stations ? joists.map(({ id: joistId }, index) => ({ bearingId, joistId,
      ...reaction(zones, travel, (interval) => joistShare(interval, stations, index)),
    })) : [{ bearingId, joistId: undefined, ...reaction(zones, travel, () => ({ positive: 1, negative: 0 })) }];
  });
}
