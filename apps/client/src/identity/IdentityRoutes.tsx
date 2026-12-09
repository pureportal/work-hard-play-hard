import { AuthActionPage } from "@pureportal/auth-react";
import { DEFAULT_CORPORATE_IDENTITY } from "@workhard/shared";
import { BrandMark } from "../components/BrandMark";
import { AuthTheme } from "./AuthTheme";
import { ConsentPage } from "./ConsentPage";

export const ACTION_PATH = "/sign-in/action";
export const CONSENT_PATH = "/sign-in/consent";

export function isIdentityRoute(pathname: string): boolean {
  return pathname === ACTION_PATH || pathname === CONSENT_PATH;
}

export function safeReturnTo(): string | null {
  const value = new URLSearchParams(window.location.search).get("returnTo");
  return value && value.startsWith("/") && !value.startsWith("//") ? value : null;
}

export function IdentityRoute({ pathname }: { pathname: string }) {
  if (pathname === CONSENT_PATH) return <ConsentPage />;
  return (
    <main className="auth-shell centered">
      <div className="auth-layout">
        <section className="auth-card">
          <span className="auth-brand"><BrandMark identity={DEFAULT_CORPORATE_IDENTITY} size={27} /></span>
          <AuthTheme identity={DEFAULT_CORPORATE_IDENTITY}>
            <AuthActionPage signInUrl="/" onSignedIn={() => window.location.assign("/")} onComplete={() => window.location.assign("/")} />
          </AuthTheme>
        </section>
      </div>
    </main>
  );
}
