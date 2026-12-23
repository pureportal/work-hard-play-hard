import { implement, os } from "@orpc/server";
import { ApiError, guard, setLocation, type ApiContext, type ErrorCode } from "@pureportal/api";
import type { ChecklistItem, WhiteboardDocument, WorkObjectEdit, WorkObjectState } from "@workhard/shared";
import { boardsContract } from "../api/contract/boards.js";
import type { Office } from "../api/office/office.js";
import { detectImageMimeType } from "../images/image-input.js";
import type { ApplicationDatabase } from "../persistence/application-database.js";
import { storedImageIds, storeWhiteboardImage, WhiteboardImageInputError } from "./whiteboard-images.js";

const BOARD_ERRORS: Readonly<Record<string, readonly [ErrorCode, string]>> = {
  WORK_OBJECT_NOT_FOUND: ["not_found", "This board was removed. Close it and select another."],
  WORK_OBJECT_TOO_FAR: ["forbidden", "Move closer to the board to edit it."],
  WORK_OBJECT_CONFLICT: ["conflict", "The board changed. Review the latest version and try again."],
  WORK_OBJECT_INVALID: ["invalid_input", "This action does not belong to this board."],
  CHECKLIST_FULL: ["conflict", "This checklist is full. Remove an item to add another."],
  CHECKLIST_ITEM_NOT_FOUND: ["not_found", "This item was removed. Add it again if needed."],
};

const boardErrors = os.$context<ApiContext>().middleware(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    const known = error instanceof Error ? BOARD_ERRORS[error.message] : undefined;
    if (!known) throw error;
    throw new ApiError(known[0], known[1], { reason: (error as Error).message.toLowerCase() });
  }
});

export function boardsRouter(office: Office, { database, persist }: { database: ApplicationDatabase; persist: () => Promise<void> }) {
  const { runtime } = office;
  const boards = implement(boardsContract).$context<ApiContext>().use(guard).use(boardErrors);

  const save = async (memberId: string, objectId: string, edit: WorkObjectEdit, baseRevision?: number): Promise<WorkObjectState> => {
    const state = runtime.updateWorkObject(memberId, objectId, edit, baseRevision);
    await persist();
    return state;
  };

  const saveChecklist = async (context: ApiContext, objectId: string, edit: WorkObjectEdit): Promise<ChecklistItem[]> => {
    const state = await save(await office.memberId(context), objectId, edit);
    return state.kind === "checklist" ? state.items : [];
  };

  const keepImages = async (objectId: string, previous: WorkObjectState, document: WhiteboardDocument) => {
    const kept = previous.kind === "whiteboard" ? storedImageIds(previous.document) : new Set<string>();
    const added = [...storedImageIds(document)].filter((id) => !kept.has(id));
    if (added.length && !await database.retainWhiteboardImages(objectId, added)) {
      throw new ApiError("conflict", "An image has expired. Remove it and upload it again.", { reason: "image_expired" });
    }
  };

  return implement(boardsContract).$context<ApiContext>().router({
    updateWhiteboard: boards.updateWhiteboard.handler(async ({ input, context }) => {
      const memberId = await office.memberId(context);
      const { objectId, baseRevision, document } = input;
      await keepImages(objectId, runtime.requireWorkObject(memberId, objectId).state, document);
      const { revision } = await save(memberId, objectId, { type: "whiteboard.save", document }, baseRevision);
      return { revision };
    }),
    uploadImage: boards.uploadImage.handler(async ({ input, context }) => {
      const memberId = await office.memberId(context);
      if (runtime.requireWorkObject(memberId, input.objectId).state.kind !== "whiteboard") throw new Error("WORK_OBJECT_INVALID");
      const source = Buffer.from(await input.image.arrayBuffer());
      if (detectImageMimeType(source) !== input.image.type) {
        throw new ApiError("invalid_input", "Choose a PNG, JPEG, GIF, or WebP image.");
      }
      const url = await storeWhiteboardImage(database, input.objectId, source).catch((error: unknown) => {
        if (error instanceof WhiteboardImageInputError) throw new ApiError("invalid_input", error.message);
        throw error;
      });
      setLocation(context, url);
      return { url };
    }),
    addChecklistItem: boards.addChecklistItem.handler(async ({ input, context }) => {
      const item = (await saveChecklist(context, input.objectId, { type: "checklist.add", text: input.text })).at(-1)!;
      setLocation(context, `/api/v1/checklists/${encodeURIComponent(input.objectId)}/items/${encodeURIComponent(item.id)}`);
      return item;
    }),
    updateChecklistItem: boards.updateChecklistItem.handler(async ({ input, context }) => {
      const { objectId, ...change } = input;
      const items = await saveChecklist(context, objectId, { type: "checklist.update", ...change });
      return items.find((item) => item.id === input.itemId)!;
    }),
    removeChecklistItem: boards.removeChecklistItem.handler(async ({ input, context }) => {
      await saveChecklist(context, input.objectId, { type: "checklist.remove", itemId: input.itemId });
    }),
  });
}
