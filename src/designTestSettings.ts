import { z } from "zod";
import { outdoorAirflowMax } from "./fanAirflowCatalog";
import { paintFaces } from "./paintPlanSchema";

const reference = z.string().max(256);
const percent = z.number().min(0).max(100);

export const designTestSettingsSchema = z.object({
  mode: z.enum(["rain", "air", "heat", "water", "paint", "tornado", "hurricane", "earthquake"]),
  angle: z.number().min(0).max(315).multipleOf(45),
  wind: percent,
  intensity: z.number().min(5).max(100),
  routeId: reference,
  reverse: z.boolean(),
  openingId: reference,
  openingPercent: percent,
  offsetX: z.number().min(-100).max(100),
  offsetZ: z.number().min(-100).max(100),
  inside: z.number().min(-20).max(220),
  outside: z.number().min(-40).max(145),
  rValue: z.number().min(1).max(80),
  comparison: z.number().min(1).max(80),
  insulationKey: reference,
  heatSource: z.enum(["face", "air"]),
  manualCfm: z.number().min(0).max(outdoorAirflowMax),
  fanRatingKey: reference,
  recovery: percent,
  heatRouteId: reference,
  paintColor: z.string().regex(/^#[0-9a-f]{6}$/i),
  planId: reference,
  face: z.enum(paintFaces),
  chosenPart: reference,
});

export type DesignTestSettings = z.infer<typeof designTestSettingsSchema>;
export type TestMode = DesignTestSettings["mode"];

export function defaultDesignTestSettings(mode: TestMode, chosenPart = ""): DesignTestSettings {
  return {
    mode, angle: 0, wind: 30, intensity: 55, routeId: "", reverse: false,
    openingId: "", openingPercent: 100, offsetX: 0, offsetZ: 0, inside: 70, outside: 35,
    rValue: 3, comparison: 13, insulationKey: "", heatSource: "face", manualCfm: 75,
    fanRatingKey: "", recovery: 65, heatRouteId: "", paintColor: "#337787",
    planId: "", face: "+Y", chosenPart,
  };
}
