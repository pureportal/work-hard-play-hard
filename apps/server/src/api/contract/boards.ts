import { operation } from "@pureportal/api";
import * as z from "zod";
import { whiteboardDocumentSchema } from "../../work/whiteboard-schema.js";
import { checklistItemSchema, revisionSchema } from "../../work/work-object-state.js";
import { IMAGE_UPLOAD_MAX_BODY_BYTES, imageFile, reference } from "./shared.js";

const TAG = "Boards";
const AREA = "boards";
const REASON = "Boards are used by standing at them in the office";

const objectId = reference("ID of the board in the office.");
const itemId = reference("ID of the item on the checklist.");

export const boardsContract = {
  updateWhiteboard: operation({
    method: "PATCH",
    path: "/whiteboards/{objectId}",
    operationId: "update_whiteboard",
    summary: "Save a whiteboard",
    description: "Replaces a whiteboard's notes and cards. You must stand at the board. Fails with a conflict when it changed since baseRevision.",
    tag: TAG,
    area: AREA,
    access: "session",
    mcp: "excluded",
    reason: REASON,
  })
    .input(z.object({
      objectId,
      baseRevision: revisionSchema.describe("The revision your changes are based on."),
      document: whiteboardDocumentSchema,
    }))
    .output(z.object({ revision: revisionSchema })),
  uploadImage: operation({
    method: "POST",
    path: "/whiteboards/{objectId}/images",
    operationId: "upload_whiteboard_image",
    summary: "Upload a whiteboard image",
    description: "Stores a PNG, JPEG, GIF or WebP image of up to 5 MB for a whiteboard and returns its address for an image card. You must stand at the board.",
    tag: TAG,
    area: AREA,
    access: "session",
    mcp: "excluded",
    reason: "Binary image upload",
    successStatus: 201,
    maxBodyBytes: IMAGE_UPLOAD_MAX_BODY_BYTES,
    rateLimit: { limit: 30, windowMs: 15 * 60 * 1_000 },
  })
    .input(z.object({ objectId, image: imageFile }))
    .output(z.object({ url: z.string() })),
  addChecklistItem: operation({
    method: "POST",
    path: "/checklists/{objectId}/items",
    operationId: "add_checklist_item",
    summary: "Add a checklist item",
    description: "Adds an item to a checklist board. You must stand at the board.",
    tag: TAG,
    area: AREA,
    access: "session",
    mcp: "excluded",
    reason: REASON,
    successStatus: 201,
  })
    .input(z.object({ objectId, text: checklistItemSchema.shape.text }))
    .output(checklistItemSchema),
  updateChecklistItem: operation({
    method: "PATCH",
    path: "/checklists/{objectId}/items/{itemId}",
    operationId: "update_checklist_item",
    summary: "Change a checklist item",
    description: "Renames, completes or reopens an item on a checklist board. You must stand at the board.",
    tag: TAG,
    area: AREA,
    access: "session",
    mcp: "excluded",
    reason: REASON,
  })
    .input(z.object({ objectId, itemId, ...checklistItemSchema.pick({ text: true, completed: true }).partial().shape }))
    .output(checklistItemSchema),
  removeChecklistItem: operation({
    method: "DELETE",
    path: "/checklists/{objectId}/items/{itemId}",
    operationId: "remove_checklist_item",
    summary: "Remove a checklist item",
    description: "Removes an item from a checklist board. You must stand at the board.",
    tag: TAG,
    area: AREA,
    access: "session",
    mcp: "excluded",
    reason: REASON,
    successStatus: 204,
    destructive: true,
  })
    .input(z.object({ objectId, itemId }))
    .output(z.void()),
};
