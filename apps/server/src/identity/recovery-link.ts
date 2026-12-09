import type { Auth } from "@pureportal/auth";
import { ACTION_PAGE_PATH } from "./identity.js";

export async function issueRecoveryLink(auth: Auth, publicOrigin: string, email: string): Promise<string | null> {
  const token = await auth.issueRecoveryToken(email);
  return token && `${publicOrigin}${ACTION_PAGE_PATH}#action=recover&token=${token}`;
}
