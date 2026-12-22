import { implement } from "@orpc/server";
import { ApiError, guard, type ApiContext } from "@pureportal/api";
import type { CorporateIdentity } from "@workhard/shared";
import type { Billing, NorthstarEntitlement } from "../../billing/billing.js";
import { BrandingLogoInputError, processBrandingLogo } from "../../branding/branding-logo-processor.js";
import { brandingLogoUrl, type BrandingLogoStore } from "../../branding/branding-logo-store.js";
import { detectImageMimeType } from "../../images/image-input.js";
import { administrationContract } from "../contract/administration.js";
import type { Office } from "./office.js";

export interface AdministrationOptions {
  billing: Billing;
  brandingLogo: BrandingLogoStore;
  persist: () => Promise<void>;
}

export function administrationRouter(office: Office, options: AdministrationOptions) {
  const { store, runtime } = office;
  const { billing, brandingLogo, persist } = options;
  const administration = implement(administrationContract).$context<ApiContext>().use(guard);

  const administrator = async (context: ApiContext, entitlement?: NorthstarEntitlement) => {
    const memberId = await office.memberId(context);
    if (!store.canManageGlobalSettings(memberId)) {
      throw new ApiError("forbidden", "Only the owner and administrators can manage server settings.");
    }
    if (entitlement && !billing.has(entitlement)) {
      throw new ApiError("forbidden", "Upgrade to use this feature.", { reason: "upgrade_required" });
    }
    return memberId;
  };

  const publishBranding = async (corporateIdentity: CorporateIdentity) => {
    await persist();
    runtime.publishCorporateIdentity(corporateIdentity);
    return corporateIdentity;
  };

  return implement(administrationContract).$context<ApiContext>().router({
    getRegistration: administration.getRegistration.handler(async ({ context }) => {
      await administrator(context);
      return store.getRegistrationSettings();
    }),
    updateRegistration: administration.updateRegistration.handler(async ({ input, context }) => {
      const memberId = await administrator(context, "registration.policies");
      if (input.defaultRole === "admin" && store.getRegistrationSettings().defaultRole !== "admin" && store.getMember(memberId)?.role !== "owner") {
        throw new ApiError("forbidden", "Only the server owner can make Administrator the default role.");
      }
      return store.updateRegistrationSettings(input);
    }),
    getApprovalRates: administration.getApprovalRates.handler(async ({ context }) => {
      await administrator(context);
      return store.publicEconomy.getApprovalRates();
    }),
    updateApprovalRates: administration.updateApprovalRates.handler(async ({ input, context }) => {
      await administrator(context);
      const rates = store.publicEconomy.updateApprovalRates(input);
      store.markDirty();
      await persist();
      return rates;
    }),
    getBranding: administration.getBranding.handler(async ({ context }) => {
      await office.memberId(context);
      return store.getCorporateIdentity();
    }),
    updateBranding: administration.updateBranding.handler(async ({ input, context }) => {
      await administrator(context, "branding");
      return publishBranding(store.updateCorporateIdentity(input));
    }),
    uploadLogo: administration.uploadLogo.handler(async ({ input, context }) => {
      await administrator(context, "branding");
      const source = Buffer.from(await input.image.arrayBuffer());
      if (detectImageMimeType(source) !== input.image.type) {
        throw new ApiError("invalid_input", "Choose a PNG, JPEG, GIF, or WebP image.");
      }
      const processed = await processBrandingLogo(source).catch((error: unknown) => {
        if (error instanceof BrandingLogoInputError) throw new ApiError("invalid_input", "Choose a valid image.");
        throw error;
      });
      const reference = await brandingLogo.save(processed);
      return publishBranding(store.updateCorporateIdentityLogo(brandingLogoUrl(reference)));
    }),
    removeLogo: administration.removeLogo.handler(async ({ context }) => {
      await administrator(context, "branding");
      await brandingLogo.remove();
      await publishBranding(store.updateCorporateIdentityLogo(undefined));
    }),
  });
}
