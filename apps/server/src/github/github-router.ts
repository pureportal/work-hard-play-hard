import { implement } from "@orpc/server";
import { ApiError, decodeCursor, encodeCursor, guard, type ApiContext } from "@pureportal/api";
import { canUseWorkObject, GITHUB_TRAY_ASSET_ID } from "@workhard/shared";
import * as z from "zod";
import { githubContract } from "../api/contract/github.js";
import type { Office } from "../api/office/office.js";
import type { AccountAuthorization } from "../integrations/account-authorization.js";
import { integrationErrors } from "../integrations/integration-error.js";
import { GitHubError } from "./github-error.js";
import type { GitHubService } from "./github-service.js";
import type { GitHubSettings } from "./github-settings.js";

const repositoriesCursor = z.object({ page: z.number().int().min(2) });

export interface GitHubRouterOptions {
  service: GitHubService;
  settings: GitHubSettings;
  authorization: AccountAuthorization;
}

export function githubRouter(office: Office, { service, settings, authorization }: GitHubRouterOptions) {
  const { store } = office;
  const github = implement(githubContract).$context<ApiContext>().use(guard).use(integrationErrors);

  const standsAtTray = (memberId: string, objectId: string): boolean => {
    const object = store.getObject(objectId);
    const layout = object && store.getVisibleLayout(object.floorId, memberId);
    const player = office.players().get(memberId);
    return object?.assetId === GITHUB_TRAY_ASSET_ID && Boolean(layout && player?.connected && canUseWorkObject(object, layout, player));
  };

  return implement(githubContract).$context<ApiContext>().router({
    getConnection: github.getConnection.handler(async ({ context }) => service.status(await office.memberId(context))),
    authorize: github.authorize.handler(async ({ input, context }) => {
      const { url, cookie } = authorization.start(await office.session(context), input.native);
      if (cookie) context.resHeaders?.append("set-cookie", cookie);
      return { url };
    }),
    disconnect: github.disconnect.handler(async ({ context }) => {
      await service.disconnect(await office.memberId(context));
    }),
    listRepositories: github.listRepositories.handler(async ({ input, context }) => {
      const session = await office.session(context);
      const { repositories, nextPage } = await service.repositories(session.userId, decodeCursor(input.cursor, repositoriesCursor)?.page ?? 1, input.limit);
      if (!await session.isActive()) throw new ApiError("unauthorized", "Sign in to continue.");
      return { items: repositories, nextCursor: nextPage ? encodeCursor({ page: nextPage }) : null };
    }),
    getTray: github.getTray.handler(async ({ input, context }) => {
      const session = await office.session(context);
      const requireTray = async () => {
        if (!await session.isActive() || !standsAtTray(session.userId, input.objectId)) {
          throw new GitHubError("GITHUB_TRAY_UNAVAILABLE", "Move closer to the PR tray to open it.", 403);
        }
      };
      await requireTray();
      const mailroom = await service.mailroom(session.userId, input.repository, input.view, input.cursor);
      await requireTray();
      return mailroom;
    }),
    getSettings: github.getSettings.handler(async ({ context }) => {
      await office.administratorId(context);
      return settings.view();
    }),
    updateSettings: github.updateSettings.handler(async ({ input, context }) => {
      await office.administratorId(context);
      return settings.update(input);
    }),
  });
}
