import type { Methods } from "@pureportal/auth-react";
import type { SignInConnection, SignInConnectionUpdate } from "@workhard/shared";
import { failure, officeApi } from "./client";

export async function fetchSignInConnection(): Promise<SignInConnection | null> {
  const { data, error, response } = await officeApi.GET("/sign-in-connections/current", { cache: "no-store" });
  if (response.status === 404) return null;
  if (!data) throw failure(error, response, "Sign-in settings could not load.");
  return data;
}

export async function saveSignInConnection(connection: SignInConnectionUpdate): Promise<void> {
  const { error, response } = await officeApi.PUT("/sign-in-connections/current", { body: connection });
  if (error) throw failure(error, response, "Sign-in provider could not be saved.");
}

export async function removeSignInConnection(): Promise<void> {
  const { error, response } = await officeApi.DELETE("/sign-in-connections/current");
  if (error) throw failure(error, response, "Sign-in provider could not be removed.");
}

export async function fetchStepUpMethods(): Promise<Methods> {
  const { data, error, response } = await officeApi.GET("/step-up-methods", { cache: "no-store" });
  if (!data) throw failure(error, response, "Confirmation methods could not load.");
  return data;
}
