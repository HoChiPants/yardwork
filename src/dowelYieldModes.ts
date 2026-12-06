type DowelYieldInput = {
  diameter: number;
  mainLength: number;
  sideLength: number;
  mainBearing: number;
  sideBearing: number;
  bendingYield: number;
  bearingReduction: number;
  rotationReduction: number;
  hingeReduction: number;
  symmetricDouble?: boolean;
};

// 2018 NDS Table 12.3.1A. The double-shear entries are for the whole fastener.
export function dowelYieldModes({ diameter: d, mainLength: main, sideLength: side, mainBearing, sideBearing, bendingYield,
  bearingReduction, rotationReduction, hingeReduction, symmetricDouble }: DowelYieldInput): Record<string, number> {
  const bearingRatio = mainBearing / sideBearing;
  const lengthRatio = main / side;
  const k3 = Math.sqrt(2 * (1 + bearingRatio) / bearingRatio + 2 * bendingYield * (2 + bearingRatio) * d ** 2 / (3 * mainBearing * side ** 2)) - 1;
  const mainYield = d * main * mainBearing / bearingReduction;
  const sideYield = d * side * sideBearing / bearingReduction;
  const sideHinge = k3 * d * side * mainBearing / ((2 + bearingRatio) * hingeReduction);
  const bothHinges = d ** 2 / hingeReduction * Math.sqrt(2 * mainBearing * bendingYield / (3 * (1 + bearingRatio)));
  if (symmetricDouble) return { Im: mainYield, Is: 2 * sideYield, IIIs: 2 * sideHinge, IV: 2 * bothHinges };

  const k1 = (Math.sqrt(bearingRatio + 2 * bearingRatio ** 2 * (1 + lengthRatio + lengthRatio ** 2) +
    lengthRatio ** 2 * bearingRatio ** 3) - bearingRatio * (1 + lengthRatio)) / (1 + bearingRatio);
  const k2 = Math.sqrt(2 * (1 + bearingRatio) + 2 * bendingYield * (1 + 2 * bearingRatio) * d ** 2 / (3 * mainBearing * main ** 2)) - 1;
  return {
    Im: mainYield,
    Is: sideYield,
    II: k1 * d * side * sideBearing / rotationReduction,
    IIIm: k2 * d * main * mainBearing / ((1 + 2 * bearingRatio) * hingeReduction),
    IIIs: sideHinge,
    IV: bothHinges,
  };
}
