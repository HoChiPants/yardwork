import type { Request, Response } from "express";
import { z } from "zod";
import { chatMessageSchema, workspaceCommandSchema } from "../src/workspaceChatSchema";
import { generatePlannerJson, plannerProviderForRequest, plannerProviderLabel } from "./plannerProvider";

const inputSchema = z.strictObject({
  text: z.string().trim().min(1).max(4000),
  messages: z.array(chatMessageSchema).max(8),
  selected: z.array(z.strictObject({ label: z.string().max(40), name: z.string().max(120) })).max(500),
  walls: z.array(z.string().max(120)).max(300),
});
const responseSchema = z.strictObject({ command: workspaceCommandSchema.nullable() });

export async function workspaceCommandHandler(req: Request, res: Response) {
  const input = inputSchema.safeParse(req.body);
  if (!input.success) return res.status(400).json({ error: "Send a message and its selected workspace parts." });
  const provider = plannerProviderForRequest(req);
  if (provider === "built-in") return res.json({ command: null });
  const controller = new AbortController();
  const cancel = () => controller.abort();
  res.once("close", cancel);
  try {
    const output = await generatePlannerJson({
      provider, signal: controller.signal, schema: responseSchema.toJSONSchema(),
      messages: [
        { role: "system", content: [
          "Interpret a Yardwork workshop edit as a single structured action, using only the supplied current selection and wall names.",
          "Convert explicit feet or inches to inches. Y is up, X is width, Z is depth. Ask for missing measurements or a selection.",
          "gap adds to or sets the clear space between two selected parts. The first is stationary. move translates the current selection.",
          "board places an upright framing board. Use a supplied wall name, a requested left/right wall, or 'selected wall' only for an explicit request to use the selected member. A null wall places a loose board.",
          "Return null for an entire design or assembly proposal. Do not invent fasteners, sizes, selections, or walls. The app will verify geometry.",
        ].join(" ") },
        { role: "user", content: JSON.stringify(input.data) },
      ],
    });
    if (!controller.signal.aborted) res.json(responseSchema.parse(output));
  } catch {
    if (!controller.signal.aborted)
      res.status(502).json({ error: `${plannerProviderLabel(provider)} could not interpret this workspace edit. Try a measured request or check Planner settings.` });
  } finally {
    res.off("close", cancel);
  }
}
