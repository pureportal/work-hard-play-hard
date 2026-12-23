import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  CHECKLIST_ITEM_LIMIT,
  CHECKLIST_TEXT_LIMIT,
  type WorkObjectEdit,
  type WorkObjectState,
} from "@workhard/shared";
import { whiteboardDocumentSchema } from "./whiteboard-schema.js";

export const checklistItemSchema = z.strictObject({
  id: z.string().min(1).max(100),
  text: z.string().trim().min(1).max(CHECKLIST_TEXT_LIMIT),
  completed: z.boolean(),
});
export const revisionSchema = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER - 1);

export const workObjectStateSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("whiteboard"), revision: revisionSchema, document: whiteboardDocumentSchema }).strict(),
  z.object({
    kind: z.literal("checklist"), revision: revisionSchema,
    items: z.array(checklistItemSchema)
      .max(CHECKLIST_ITEM_LIMIT)
      .refine((items) => new Set(items.map((item) => item.id)).size === items.length),
  }).strict(),
]);

export function applyWorkObjectEdit(state: WorkObjectState, edit: WorkObjectEdit): WorkObjectState {
  if (state.kind === "whiteboard" && edit.type === "whiteboard.save") {
    return { ...state, revision: state.revision + 1, document: structuredClone(edit.document) };
  }
  if (state.kind !== "checklist" || edit.type === "whiteboard.save") throw new Error("WORK_OBJECT_INVALID");
  let items = state.items;
  if (edit.type === "checklist.add") {
    if (items.length >= CHECKLIST_ITEM_LIMIT) throw new Error("CHECKLIST_FULL");
    items = [...items, { id: randomUUID(), text: edit.text, completed: false }];
  } else {
    if (!items.some((item) => item.id === edit.itemId)) throw new Error("CHECKLIST_ITEM_NOT_FOUND");
    if (edit.type === "checklist.remove") {
      items = items.filter((item) => item.id !== edit.itemId);
    } else {
      items = items.map((item) => item.id !== edit.itemId ? item : {
        ...item, text: edit.text ?? item.text, completed: edit.completed ?? item.completed,
      });
    }
  }
  return { ...state, revision: state.revision + 1, items };
}
