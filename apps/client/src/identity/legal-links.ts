import type { LegalLinks } from "@pureportal/auth-react";

const LEGAL_BASE = "https://account.pureportal.io/legal";

export const LEGAL_LINKS: LegalLinks = {
  terms: `${LEGAL_BASE}/terms`,
  privacy: `${LEGAL_BASE}/privacy`,
  imprint: `${LEGAL_BASE}/imprint`,
};
