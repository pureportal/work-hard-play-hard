import { operation } from "@pureportal/api";
import * as z from "zod";
import { IMAGE_UPLOAD_MAX_BODY_BYTES, imageFile } from "./shared.js";

const AREA = "administration";
const ADMINISTRATORS = "Only the owner and administrators can";

const registrationSettings = z.strictObject({
  defaultRole: z.enum(["admin", "member", "guest"]).describe("The role people get when they join: admin, member or guest. Only the owner can choose admin."),
});

const approvalRate = z.number().int().min(0).max(100);
const approvalRates = z.strictObject({
  serverSettings: approvalRate.describe("Percent of votes a proposal to change server settings needs."),
  building: approvalRate.describe("Percent of votes a proposal to change buildings and rooms needs."),
  organisation: approvalRate.describe("Percent of votes a proposal to change the organisation needs."),
  funds: approvalRate.describe("Percent of votes a proposal to spend from funds needs."),
});

const brandColor = (description: string) => z.string().regex(/^#[0-9a-fA-F]{6}$/).max(7).describe(description);
const brandingInput = z.strictObject({
  applicationName: z.string().trim().min(1).max(60).describe("The name shown in the app and on the sign-in page."),
  primaryColor: brandColor("Main color as #rrggbb."),
  secondaryColor: brandColor("Accent color as #rrggbb."),
  authenticationLayout: z.enum(["split", "centered"]).describe("Sign-in page layout: split shows artwork beside the form, centered shows the form alone."),
});
const branding = z.object({
  applicationName: z.string(),
  primaryColor: z.string(),
  secondaryColor: z.string(),
  authenticationLayout: z.enum(["split", "centered"]),
  logoUrl: z.string().optional().describe("Path of the logo image, when one is set."),
});

export const administrationContract = {
  getRegistration: operation({
    method: "GET",
    path: "/registration-settings",
    operationId: "get_registration_settings",
    summary: "Get registration settings",
    description: `Returns the role new members get when they join the office. ${ADMINISTRATORS} read it.`,
    tag: "Registration settings",
    area: AREA,
    synonyms: ["default role", "new members", "joining"],
  })
    .input(z.object({}))
    .output(registrationSettings),
  updateRegistration: operation({
    method: "PUT",
    path: "/registration-settings",
    operationId: "update_registration_settings",
    summary: "Change registration settings",
    description: `Sets the role new members get when they join the office. ${ADMINISTRATORS} change it, and only the owner can make admin the default.`,
    tag: "Registration settings",
    area: AREA,
    synonyms: ["default role", "new members", "joining"],
  })
    .input(registrationSettings)
    .output(registrationSettings),
  getApprovalRates: operation({
    method: "GET",
    path: "/approval-rates",
    operationId: "get_approval_rates",
    summary: "Get approval rates",
    description: `Returns the percent of votes each kind of public proposal needs to pass. ${ADMINISTRATORS} read them.`,
    tag: "Approval rates",
    area: AREA,
    synonyms: ["voting threshold", "proposals", "governance"],
  })
    .input(z.object({}))
    .output(approvalRates),
  updateApprovalRates: operation({
    method: "PUT",
    path: "/approval-rates",
    operationId: "update_approval_rates",
    summary: "Change approval rates",
    description: `Sets the percent of votes each kind of public proposal needs to pass; 0 applies proposals at once. Send all four rates. ${ADMINISTRATORS} change them.`,
    tag: "Approval rates",
    area: AREA,
    synonyms: ["voting threshold", "proposals", "governance"],
  })
    .input(approvalRates)
    .output(approvalRates),
  getBranding: operation({
    method: "GET",
    path: "/branding-settings",
    operationId: "get_branding_settings",
    summary: "Get branding",
    description: "Returns the office's name, colors, sign-in layout and logo.",
    tag: "Branding",
    area: AREA,
    synonyms: ["corporate identity", "app name", "colors", "logo", "theme"],
  })
    .input(z.object({}))
    .output(branding),
  updateBranding: operation({
    method: "PUT",
    path: "/branding-settings",
    operationId: "update_branding_settings",
    summary: "Change branding",
    description: `Sets the office's name, colors and sign-in layout; the logo stays. Send every field, so read get_branding_settings first to keep the others. ${ADMINISTRATORS} change it, on plans with branding.`,
    tag: "Branding",
    area: AREA,
    synonyms: ["corporate identity", "app name", "colors", "rename", "theme"],
  })
    .input(brandingInput)
    .output(branding),
  uploadLogo: operation({
    method: "PUT",
    path: "/logos/current",
    operationId: "upload_logo",
    summary: "Upload the logo",
    description: `Replaces the office's logo with a PNG, JPEG, GIF or WebP image of up to 5 MB. ${ADMINISTRATORS} change it, on plans with branding.`,
    tag: "Logos",
    area: AREA,
    mcp: "excluded",
    reason: "Binary image upload",
    maxBodyBytes: IMAGE_UPLOAD_MAX_BODY_BYTES,
    rateLimit: { limit: 20, windowMs: 15 * 60 * 1_000 },
  })
    .input(z.object({ image: imageFile }))
    .output(branding),
  removeLogo: operation({
    method: "DELETE",
    path: "/logos/current",
    operationId: "remove_logo",
    summary: "Remove the logo",
    description: `Removes the office's logo; the app shows its name instead. ${ADMINISTRATORS} change it, on plans with branding.`,
    tag: "Logos",
    area: AREA,
    successStatus: 204,
    destructive: true,
    synonyms: ["delete logo", "corporate identity"],
  })
    .output(z.void()),
};
