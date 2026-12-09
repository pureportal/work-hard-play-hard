import { AuthThemeProvider } from "@pureportal/auth-react";
import "@pureportal/auth-react/styles.css";
import type { CorporateIdentity } from "@workhard/shared";
import type { ReactNode } from "react";

export function AuthTheme({ identity, children }: { identity: CorporateIdentity; children: ReactNode }) {
  const tokens = { accent: identity.primaryColor, radius: "8px", fontFamily: "Inter, system-ui, sans-serif" };
  return <AuthThemeProvider light={tokens} dark={tokens}>{children}</AuthThemeProvider>;
}
