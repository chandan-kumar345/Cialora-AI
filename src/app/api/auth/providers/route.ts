import { NextResponse } from "next/server";

export async function GET() {
  const googleEnabled = Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() &&
      process.env.GOOGLE_CLIENT_SECRET?.trim()
  );
  const linkedinEnabled = Boolean(
    process.env.LINKEDIN_CLIENT_ID?.trim() &&
      process.env.LINKEDIN_CLIENT_SECRET?.trim()
  );
  const googleAdsOAuthEnabled = Boolean(
    (process.env.GOOGLE_ADS_CLIENT_ID?.trim() || process.env.GOOGLE_CLIENT_ID?.trim()) &&
      (process.env.GOOGLE_ADS_CLIENT_SECRET?.trim() ||
        process.env.GOOGLE_CLIENT_SECRET?.trim())
  );
  const aiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());

  return NextResponse.json({
    googleEnabled,
    linkedinEnabled,
    googleAdsOAuthEnabled,
    aiConfigured,
  });
}
