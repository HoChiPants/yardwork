import { floorBearingTolerance as epsilon } from "./floorBearingSeats";

export const deckStairIRC = "https://codes.iccsafe.org/content/IRC2021P1/chapter-3-building-planning";
export const deckStairAWC = "https://awc.org/wp-content/uploads/2022/02/AWC-DCA62015-DeckGuide-1804.pdf";
export const stairMinimumWidthIn = 36;
export const stairLandingDepthIn = 36;
export const stairHeadroomIn = 80;
export const stairRiserMaxIn = 7.75;
export const stairTreadMinIn = 10;
export const stairNosingExceptionIn = 11;
export const stairFlightRiseMaxIn = 151;
export const stairDimension = (value: number) => Number(value.toFixed(3));
export const dcaStair = {
  riseMaxIn: 144,
  blankDepthIn: 11.25,
  blankThicknessIn: 1.5,
  hangerLbf: 625,
  cut: { title: "Cut 2×12 stringers", spanIn: 72, spacingIn: 18, count: 3, throatIn: 5 },
  solid: { title: "Solid 2×12 stringers with tread ledgers", spanIn: 159, spacingIn: 36, count: 2 },
} as const;

export function stairSection(riseIn: number, runIn: number, risers: number) {
  const treads = risers - 1;
  const riserIn = riseIn / risers;
  const treadIn = runIn / treads;
  const pitch = Math.atan2(riserIn, treadIn);
  return {
    risers, treads, riserIn, treadIn, pitchDegrees: pitch * 180 / Math.PI,
    nosingLineIn: Math.hypot(riseIn - riserIn, runIn),
    notchDepthIn: riserIn * Math.cos(pitch),
  };
}

export function stairLayoutOptions(riseIn: number, runIn: number) {
  const minimumRisers = Math.max(2, Math.ceil((riseIn - epsilon) / stairRiserMaxIn));
  const maximumRisers = 1 + Math.floor((runIn + epsilon) / stairTreadMinIn);
  const options = Array.from({ length: Math.max(0, Math.min(maximumRisers - minimumRisers + 1, 6)) }, (_, index) =>
    stairSection(riseIn, runIn, minimumRisers + index));
  return { minimumRisers, minimumRunIn: (minimumRisers - 1) * stairTreadMinIn, options };
}
