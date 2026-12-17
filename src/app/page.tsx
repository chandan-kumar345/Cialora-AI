import React from "react";
import { getAuthContext } from "@/lib/auth";
import { CialoraLandingClient } from "@/components/landing/CialoraLandingClient";

export const dynamic = "force-dynamic";

export default async function RootPage() {
  const auth = await getAuthContext();
  return <CialoraLandingClient isAuthenticated={Boolean(auth)} />;
}
