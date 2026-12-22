import type { ApplicationDatabase } from "../persistence/application-database.js";
import type {
  BrandingLogoReference,
  BrandingLogoWrite,
  StoredBrandingLogo,
} from "./branding-logo-record.js";

export type { BrandingLogoReference } from "./branding-logo-record.js";

export function brandingLogoUrl(reference: BrandingLogoReference | undefined): string | undefined {
  return reference ? `/v1/branding/logo.webp?v=${encodeURIComponent(reference.version)}` : undefined;
}

export class BrandingLogoStore {
  constructor(private readonly database: ApplicationDatabase) {}

  getReference(): Promise<BrandingLogoReference | undefined> {
    return this.database.getBrandingLogoReference();
  }

  save(logo: BrandingLogoWrite): Promise<BrandingLogoReference> {
    return this.database.saveBrandingLogo(logo);
  }

  read(): Promise<StoredBrandingLogo | undefined> {
    return this.database.readBrandingLogo();
  }

  remove(): Promise<boolean> {
    return this.database.removeBrandingLogo();
  }
}
