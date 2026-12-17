import React from "react";
import { getAuthContext } from "@/lib/auth";
import { UseCasesLandingClient } from "@/components/landing/UseCasesLandingClient";

export const dynamic = "force-dynamic";

export default async function UseCasesPage() {
  const auth = await getAuthContext();
  return <UseCasesLandingClient isAuthenticated={Boolean(auth)} />;
}
