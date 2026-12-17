import React from "react";
import { getAuthContext } from "@/lib/auth";
import { FeaturesLandingClient } from "@/components/landing/FeaturesLandingClient";

export const dynamic = "force-dynamic";

export default async function FeaturesPage() {
  const auth = await getAuthContext();
  return <FeaturesLandingClient isAuthenticated={Boolean(auth)} />;
}
