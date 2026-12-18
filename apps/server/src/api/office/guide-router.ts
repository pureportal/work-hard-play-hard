import { implement } from "@orpc/server";
import { guard, type ApiContext } from "@pureportal/api";
import type { ApplicationDatabase } from "../../persistence/application-database.js";
import { guideContract } from "../contract/guide.js";
import type { Office } from "./office.js";

export function guideRouter(office: Office, database: ApplicationDatabase) {
  const guide = implement(guideContract).$context<ApiContext>().use(guard);
  return implement(guideContract).$context<ApiContext>().router({
    get: guide.get.handler(async ({ context }) => ({ status: await database.loadGameGuideStatus(await office.memberId(context)) })),
    set: guide.set.handler(async ({ input, context }) => {
      await database.saveGameGuideStatus(await office.memberId(context), input.status);
      return { status: input.status };
    }),
  });
}
