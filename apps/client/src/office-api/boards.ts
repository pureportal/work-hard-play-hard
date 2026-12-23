import type { WhiteboardDocument, WorkObjectEdit } from "@workhard/shared";
import { failure, imageForm, officeApi } from "./client";

const SAVE_FAILED = "Your board could not be saved. Try saving again.";

export async function saveBoard(objectId: string, baseRevision: number, edit: WorkObjectEdit): Promise<void> {
  if (edit.type === "whiteboard.save") return saveWhiteboard(objectId, baseRevision, edit.document);
  if (edit.type === "checklist.add") return addChecklistItem(objectId, edit.text);
  if (edit.type === "checklist.remove") return removeChecklistItem(objectId, edit.itemId);
  const { itemId, text, completed } = edit;
  return updateChecklistItem(objectId, itemId, { ...(text === undefined ? {} : { text }), ...(completed === undefined ? {} : { completed }) });
}

export async function uploadWhiteboardImage(objectId: string, image: File): Promise<string> {
  const { data, error, response } = await officeApi.POST("/whiteboards/{objectId}/images", {
    params: { path: { objectId } },
    body: { image },
    bodySerializer: imageForm,
  });
  if (!data) throw failure(error, response, "Image could not be uploaded. Try again.");
  return data.url;
}

async function saveWhiteboard(objectId: string, baseRevision: number, document: WhiteboardDocument): Promise<void> {
  const { error, response } = await officeApi.PATCH("/whiteboards/{objectId}", { params: { path: { objectId } }, body: { baseRevision, document } });
  if (error) throw failure(error, response, SAVE_FAILED);
}

async function addChecklistItem(objectId: string, text: string): Promise<void> {
  const { error, response } = await officeApi.POST("/checklists/{objectId}/items", { params: { path: { objectId } }, body: { text } });
  if (error) throw failure(error, response, SAVE_FAILED);
}

async function updateChecklistItem(objectId: string, itemId: string, change: { text?: string; completed?: boolean }): Promise<void> {
  const { error, response } = await officeApi.PATCH("/checklists/{objectId}/items/{itemId}", { params: { path: { objectId, itemId } }, body: change });
  if (error) throw failure(error, response, SAVE_FAILED);
}

async function removeChecklistItem(objectId: string, itemId: string): Promise<void> {
  const { error, response } = await officeApi.DELETE("/checklists/{objectId}/items/{itemId}", { params: { path: { objectId, itemId } } });
  if (error) throw failure(error, response, SAVE_FAILED);
}
