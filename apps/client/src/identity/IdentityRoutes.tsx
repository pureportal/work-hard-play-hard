import { AuthActionPage } from "@pureportal/auth-react";
import { DEFAULT_CORPORATE_IDENTITY } from "@workhard/shared";
import { BrandMark } from "../components/BrandMark";
import { AuthTheme } from "./AuthTheme";
import { ConsentPage } from "./ConsentPage";
import { LEGAL_LINKS } from "./legal-links";

export const ACTION_PATH = "/sign-in/action";
export const CONSENT_PATH = "/sign-in/consent";
export const SECURITY_QUERY = "security";

export function isIdentityRoute(pathname: string): boolean {
  return pathname === ACTION_PATH || pathname === CONSENT_PATH;
}

const MAX_RETURN_TO_LENGTH = 2048;

export function safeReturnTo(): string | null {
  const value = new URLSearchParams(window.location.search).get("returnTo");
  if (!value?.startsWith("/") || value.length > MAX_RETURN_TO_LENGTH || value.includes("\\")) return null;
  if ([...value].some((character) => character.charCodeAt(0) < 0x20)) return null;
  const target = new URL(value, window.location.origin);
  return target.origin === window.location.origin ? `${target.pathname}${target.search}${target.hash}` : null;
}

export function IdentityRoute({ pathname, navigate }: { pathname: string; navigate: (destination: string) => void }) {
  if (pathname === CONSENT_PATH) return <ConsentPage />;
  return (
    <main className="auth-shell centered">
      <div className="auth-layout">
        <section className="auth-card">
          <span className="auth-brand"><BrandMark identity={DEFAULT_CORPORATE_IDENTITY} size={27} /></span>
          <AuthTheme identity={DEFAULT_CORPORATE_IDENTITY}>
            <AuthActionPage signInUrl="/" securityUrl={`/?${SECURITY_QUERY}`} legal={LEGAL_LINKS} onSignedIn={navigate} onComplete={() => navigate("/")} />
          </AuthTheme>
        </section>
      </div>
    </main>
  );
}
