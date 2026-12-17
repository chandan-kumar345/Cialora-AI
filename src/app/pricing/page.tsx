import React from "react";
import { getAuthContext } from "@/lib/auth";
import { PricingLandingClient } from "@/components/landing/PricingLandingClient";

export const dynamic = "force-dynamic";

export default async function PricingPage() {
  const auth = await getAuthContext();
  return <PricingLandingClient isAuthenticated={Boolean(auth)} />;
}
