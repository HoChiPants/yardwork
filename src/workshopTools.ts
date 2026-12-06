import { z } from "zod";
import { toolCapabilities, type ToolCapability } from "./toolCapabilities";

export const workshopToolsKey = "yardwork/workshop-tool-capabilities";

const capability = z.enum(toolCapabilities);
const toolSchema = z.object({
  id: z.string(),
  name: z.string().trim().min(1).max(100),
  capabilities: z.array(capability).min(1),
});
const inventorySchema = z.object({ tools: z.array(toolSchema), operations: z.array(capability) });
export type WorkshopTool = z.infer<typeof toolSchema>;
export type WorkshopTools = z.infer<typeof inventorySchema>;

export function readWorkshopTools(): WorkshopTools {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(workshopToolsKey) ?? "null");
    if (Array.isArray(saved)) {
      return { tools: [], operations: toolCapabilities.filter((id) => saved.includes(id)) };
    }
    const inventory = inventorySchema.safeParse(saved);
    if (inventory.success) return inventory.data;
  } catch {}
  return { tools: [], operations: [] };
}

export function saveWorkshopTools(inventory: WorkshopTools) {
  localStorage.setItem(workshopToolsKey, JSON.stringify(inventory));
}

export const workshopToolTypes: Record<string, readonly ToolCapability[]> = {
  "Tape measure": ["measure"],
  "Speed square": ["square"],
  "Clamps": ["clamp"],
  "Circular saw": ["wood-crosscut", "wood-rip"],
  "Miter saw": ["wood-crosscut", "wood-angle-crosscut"],
  "Table saw": ["wood-rip"],
  "Jigsaw": ["wood-pocket-cut"],
  "Drill/driver": ["drill-pilot", "drive-screw"],
  "Impact driver": ["drive-screw"],
  "Hammer": ["drive-nail"],
  "1/16 in drill bit": ["pilot-bit-1-16"],
  "T25 driver bit": ["drive-t25"],
  "T15 driver bit": ["drive-t15"],
  "Safety glasses": ["ppe-eye"],
  "Hearing protection": ["ppe-hearing"],
};

export function ownedToolNames(inventory: WorkshopTools, operation: ToolCapability) {
  return [...new Set(inventory.tools.flatMap((tool) => tool.capabilities.includes(operation) ? [tool.name] : []))];
}

export function toolOnHand(inventory: WorkshopTools, operation: ToolCapability): string | undefined {
  const names = ownedToolNames(inventory, operation);
  if (names.length) return `${names.join(", ")} on hand`;
  if (inventory.operations.includes(operation)) return "Tool on hand";
}
