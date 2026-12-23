import { implement } from "@orpc/server";
import { guard, type ApiContext } from "@pureportal/api";
import { spotifyContract } from "../api/contract/spotify.js";
import type { Office } from "../api/office/office.js";
import type { Billing } from "../billing/billing.js";
import { requireEntitlement } from "../billing/require-entitlement.js";
import type { AccountAuthorization } from "../integrations/account-authorization.js";
import { integrationErrors } from "../integrations/integration-error.js";
import type { SpotifyService } from "./spotify-service.js";
import type { SpotifySettings } from "./spotify-settings.js";

export interface SpotifyRouterOptions {
  service: SpotifyService;
  settings: SpotifySettings;
  authorization: AccountAuthorization;
  billing: Billing;
}

export function spotifyRouter(office: Office, { service, settings, authorization, billing }: SpotifyRouterOptions) {
  const spotify = implement(spotifyContract).$context<ApiContext>().use(guard).use(integrationErrors);

  return implement(spotifyContract).$context<ApiContext>().router({
    getConnection: spotify.getConnection.handler(async ({ context }) => service.status(await office.memberId(context))),
    authorize: spotify.authorize.handler(async ({ input, context }) => {
      const { url, cookie } = authorization.start(await office.session(context), input.native);
      if (cookie) context.resHeaders?.append("set-cookie", cookie);
      return { url };
    }),
    disconnect: spotify.disconnect.handler(async ({ context }) => {
      await service.disconnect(await office.memberId(context));
    }),
    updateConnection: spotify.updateConnection.handler(async ({ input, context }) => {
      const memberId = await office.memberId(context);
      if (input.sharing !== undefined) await service.setSharing(memberId, input.sharing);
      if (input.jamUrl !== undefined) service.setJam(memberId, input.jamUrl);
      return service.status(memberId);
    }),
    play: spotify.play.handler(async ({ input, context }) => {
      await service.playSameSong(await office.memberId(context), input.memberId, input.trackId);
      return { trackId: input.trackId };
    }),
    getSettings: spotify.getSettings.handler(async ({ context }) => {
      await office.administratorId(context);
      return settings.view();
    }),
    updateSettings: spotify.updateSettings.handler(async ({ input, context }) => {
      await office.administratorId(context);
      requireEntitlement(billing, "integrations.spotify");
      return settings.update(input);
    }),
  });
}
