import { createAuthClient } from "@pureportal/auth-react";
import { isNativeClient } from "../native-client";
import { signOutNative } from "./native-auth";

export async function signOut(): Promise<void> {
  if (isNativeClient()) await signOutNative();
  else await createAuthClient().signOut();
}
