import { operation } from "@pureportal/api";
import { GAME_GUIDE_STATUSES } from "@workhard/shared";
import * as z from "zod";

const TAG = "Guide";
const AREA = "guide";
const REASON = "Progress through the Northstar app's guided tour only matters to the app";

const guideStatus = z.enum(GAME_GUIDE_STATUSES);
const guideState = z.object({ status: guideStatus.nullable() });

export const guideContract = {
  get: operation({
    method: "GET",
    path: "/game-guides/current",
    operationId: "get_game_guide",
    summary: "Get your guide progress",
    description: "Returns whether you started, skipped or completed the guided tour.",
    tag: TAG,
    area: AREA,
    access: "session",
    mcp: "excluded",
    reason: REASON,
  })
    .input(z.object({}))
    .output(guideState),
  set: operation({
    method: "PUT",
    path: "/game-guides/current",
    operationId: "set_game_guide",
    summary: "Save your guide progress",
    description: "Records that you started, skipped or completed the guided tour.",
    tag: TAG,
    area: AREA,
    access: "session",
    mcp: "excluded",
    reason: REASON,
  })
    .input(z.object({ status: guideStatus }))
    .output(guideState),
};
