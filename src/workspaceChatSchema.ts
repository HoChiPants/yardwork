import { z } from "zod";
import { imageNameSchema, maxPlannerImages } from "./plannerImages";

export const chatMessageSchema = z.strictObject({
  role: z.enum(["user", "assistant"]),
  text: z.string().min(1).max(4000),
  imageNames: z.array(imageNameSchema).min(1).max(maxPlannerImages).optional(),
});
export const workspaceChatSchema = z.strictObject({
  id: z.string().uuid(),
  title: z.string().min(1).max(100),
  bindingId: z.string().uuid().optional(),
  sectionIds: z.array(z.string().uuid()).min(1).max(300).optional(),
  messages: z.array(chatMessageSchema).max(200),
  pendingRequest: z.string().min(1).max(3000).optional(),
});
export type ChatMessage = z.infer<typeof chatMessageSchema>;
export type WorkspaceChat = z.infer<typeof workspaceChatSchema>;

const axis = z.enum(["X", "Y", "Z"]);
const inches = z.number().finite().positive().max(1200);
export const workspaceCommandSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("gap"), inches, mode: z.enum(["add", "set"]), axis: axis.nullable() }),
  z.strictObject({ kind: z.literal("move"), inches, axis, direction: z.enum(["positive", "negative"]) }),
  z.strictObject({
    kind: z.literal("board"),
    size: z.enum(["2x4", "2x6", "2x8"]),
    length: inches,
    wall: z.string().min(1).max(120).nullable(),
  }),
  z.strictObject({ kind: z.literal("clarify"), text: z.string().min(1).max(500) }),
]);
export type WorkspaceCommand = z.infer<typeof workspaceCommandSchema>;
