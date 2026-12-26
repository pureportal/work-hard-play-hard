import type { AnalyticsConfig } from "@pureportal/analytics";
import { SetupScreen, SignInScreen } from "@pureportal/auth-react";
import type { CorporateIdentity } from "@workhard/shared";
import { LogIn, ServerCog } from "lucide-react";
import { useState } from "react";
import { AuthWorldPreview } from "../components/AuthWorldPreview";
import { BrandMark } from "../components/BrandMark";
import { ServerConnectionForm } from "../components/ServerConnectionForm";
import { isNativeClient } from "../native-client";
import { AuthTheme } from "./AuthTheme";
import { safeReturnTo } from "./IdentityRoutes";
import { PRIVACY_DETAILS } from "./privacy-details";
import { signInWithBrowser } from "./native-auth";

interface IdentityScreenProps {
  setupRequired: boolean;
  analytics: AnalyticsConfig | null;
  corporateIdentity: CorporateIdentity;
  error?: string | undefined;
  onSignedIn: () => void;
  onServerChanged: () => void;
}

function NativeSignIn({ corporateIdentity, error: initialError, onSignedIn, onServerChanged }: IdentityScreenProps) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(initialError);
  const [showServer, setShowServer] = useState(false);
  const signIn = async () => {
    setPending(true);
    setError(undefined);
    try {
      await signInWithBrowser();
      onSignedIn();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Sign-in failed. Try again.");
    } finally {
      setPending(false);
    }
  };
  return <>
    <h1 id="auth-title">{corporateIdentity.applicationName}</h1>
    {error && <output className="auth-error" role="alert">{error}</output>}
    <button type="button" className="auth-submit" disabled={pending} onClick={() => void signIn()}>
      <LogIn size={16} />{pending ? "Waiting for browser…" : "Sign in"}
    </button>
    {showServer && <ServerConnectionForm disabled={pending} onConnected={onServerChanged} />}
    <div className="auth-utilities">
      <button type="button" className="auth-link-button" aria-expanded={showServer} onClick={() => setShowServer(!showServer)}>
        <ServerCog size={16} /><span>Server</span>
      </button>
    </div>
  </>;
}

export function IdentityScreen(props: IdentityScreenProps) {
  const { analytics, corporateIdentity, setupRequired, onSignedIn } = props;
  const returnTo = safeReturnTo();
  return (
    <main className={`auth-shell ${corporateIdentity.authenticationLayout}`}>
      <div className="auth-layout">
        <div className="auth-visual">
          <AuthWorldPreview />
        </div>
        <section className="auth-card" aria-labelledby="auth-title">
          <span className="auth-brand"><BrandMark identity={corporateIdentity} size={27} /></span>
          {isNativeClient()
            ? <NativeSignIn {...props} />
            : <AuthTheme identity={corporateIdentity}>
              {setupRequired ? <SetupScreen privacyDetails={PRIVACY_DETAILS} analytics={analytics} onSignedIn={onSignedIn} /> : <SignInScreen onSignedIn={onSignedIn} {...returnTo ? { returnTo } : {}} />}
            </AuthTheme>}
        </section>
      </div>
    </main>
  );
}
