import type { ApprovalRates, CorporateIdentity, CorporateIdentitySettings, RegistrationSettings } from "@workhard/shared";
import { failure, imageForm, officeApi } from "./client";

export async function fetchRegistrationSettings(): Promise<RegistrationSettings> {
  const { data, error, response } = await officeApi.GET("/registration-settings", { cache: "no-store" });
  if (!data) throw failure(error, response, "Registration settings could not load.");
  return data;
}

export async function updateRegistrationSettings(settings: RegistrationSettings): Promise<RegistrationSettings> {
  const { data, error, response } = await officeApi.PUT("/registration-settings", { body: settings });
  if (!data) throw failure(error, response, "Registration settings could not be saved.");
  return data;
}

export async function fetchApprovalRates(): Promise<ApprovalRates> {
  const { data, error, response } = await officeApi.GET("/approval-rates", { cache: "no-store" });
  if (!data) throw failure(error, response, "Approval rates could not load.");
  return data;
}

export async function updateApprovalRates(rates: ApprovalRates): Promise<ApprovalRates> {
  const { data, error, response } = await officeApi.PUT("/approval-rates", { body: rates });
  if (!data) throw failure(error, response, "Approval rates could not be saved.");
  return data;
}

export async function fetchBranding(): Promise<CorporateIdentity> {
  const { data, error, response } = await officeApi.GET("/branding-settings", { cache: "no-store" });
  if (!data) throw failure(error, response, "Branding could not load.");
  return data;
}

export async function updateBranding(settings: CorporateIdentitySettings): Promise<CorporateIdentity> {
  const { data, error, response } = await officeApi.PUT("/branding-settings", { body: settings });
  if (!data) throw failure(error, response, "Branding could not be saved.");
  return data;
}

export async function uploadLogo(image: File): Promise<CorporateIdentity> {
  const { data, error, response } = await officeApi.PUT("/logos/current", { body: { image }, bodySerializer: imageForm });
  if (!data) throw failure(error, response, "Logo could not be updated.");
  return data;
}

export async function removeLogo(): Promise<void> {
  const { error, response } = await officeApi.DELETE("/logos/current");
  if (error) throw failure(error, response, "Logo could not be removed.");
}
