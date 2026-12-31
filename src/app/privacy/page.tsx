import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { CieloraJellyLogo } from "@/components/landing/CieloraJellyLogo";

export const metadata: Metadata = {
  title: "Privacy Policy | Cielora AI",
  description:
    "How Cielora AI collects, encrypts, uses, and protects your workspace and third-party OAuth data (Google Ads, Meta, WhatsApp, and LinkedIn).",
};

const UPDATED_DATE = "January 1, 2027";
const CONTACT_EMAIL = "chandanyaduvanshi190@gmail.com";

export default function PrivacyPolicyPage() {
  return (
    <div
      className="min-h-screen px-4 py-8 text-slate-900 sm:px-8 sm:py-12"
      style={{
        background:
          "radial-gradient(circle at 12% 10%, rgba(196, 181, 253, 0.35) 0%, transparent 45%), radial-gradient(circle at 88% 12%, rgba(244, 114, 182, 0.25) 0%, transparent 45%), radial-gradient(circle at 50% 95%, rgba(167, 243, 208, 0.28) 0%, transparent 50%), #FAF8FF",
      }}
    >
      <div className="mx-auto max-w-3xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <Link href="/" className="inline-flex items-center">
            <CieloraJellyLogo size="md" showWordmark />
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/terms"
              className="jelly-pill inline-flex items-center rounded-full px-4 py-2 text-xs font-bold text-slate-800"
            >
              Terms of Service
            </Link>
            <Link
              href="/"
              className="jelly-pill-active inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Home</span>
            </Link>
          </div>
        </header>

        <main className="jelly-surface rounded-[30px] p-6 sm:p-10">
          <div className="flex items-start gap-3.5">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border-2 border-white bg-gradient-to-br from-emerald-400 to-teal-600 text-white shadow-md">
              <ShieldCheck className="h-6 w-6" />
            </span>
            <div>
              <h1 className="jelly-text-display text-3xl text-[#1E103D] sm:text-4xl">
                Privacy Policy
              </h1>
              <p className="mt-1 text-xs font-semibold text-[#5B438E]">
                Last updated: {UPDATED_DATE} · Applies to{" "}
                <a
                  href="https://cielora-ai.vercel.app"
                  className="underline decoration-violet-300 underline-offset-2"
                >
                  https://cielora-ai.vercel.app
                </a>
              </p>
            </div>
          </div>

          <div className="mt-8 space-y-7 text-sm leading-relaxed text-slate-700">
            <section className="space-y-2">
              <h2 className="text-base font-extrabold text-[#1E103D]">
                1. Overview
              </h2>
              <p>
                Cielora AI (&ldquo;we&rdquo;, &ldquo;our&rdquo;, &ldquo;us&rdquo;) provides a
                multi-tenant omnichannel marketing, CRM, loyalty, gamification, and
                analytics workspace. This Privacy Policy explains how we collect, use,
                store, and protect information when you visit our website or connect
                third-party platforms inside your workspace.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-extrabold text-[#1E103D]">
                2. Information We Collect
              </h2>
              <ul className="list-disc space-y-1.5 pl-5">
                <li>
                  <strong>Account &amp; Workspace Data:</strong> name, email address,
                  workspace name, hashed password, locale, currency, and timezone.
                </li>
                <li>
                  <strong>Workspace Content &amp; CRM Records:</strong> campaigns,
                  social posts, ad tracking settings, bulk messaging recipients,
                  leads, loyalty balances, reward redemptions, and invoices that you
                  explicitly create or upload.
                </li>
                <li>
                  <strong>Technical &amp; Security Logs:</strong> session identifiers,
                  IP address, browser user agent, and audit log events used to protect
                  your account from unauthorized access.
                </li>
              </ul>
            </section>

            <section className="space-y-3 rounded-[22px] border border-violet-200/80 bg-violet-50/55 p-4 sm:p-5">
              <h2 className="text-base font-extrabold text-[#1E103D]">
                3. Third-Party OAuth &amp; API Data (Google, Meta, LinkedIn)
              </h2>
              <p>
                When you voluntarily connect external accounts in{" "}
                <strong>Integrations</strong>, we request only the permissions required
                for the features you enable:
              </p>
              <ul className="list-disc space-y-1.5 pl-5">
                <li>
                  <strong>Google Ads API</strong> (
                  <code className="rounded bg-white px-1.5 py-0.5 font-mono text-xs text-violet-800">
                    https://www.googleapis.com/auth/adwords
                  </code>
                  ): used solely to list accessible Google Ads Customer IDs and sync
                  campaign performance metrics (impressions, clicks, spend,
                  conversions, and ROI) into your isolated Cielora workspace.
                </li>
                <li>
                  <strong>Meta Platforms (Facebook Pages, Instagram &amp; WhatsApp Cloud API):</strong>{" "}
                  used to publish posts you schedule, sync post/ad metrics, subscribe
                  webhooks, send requested broadcasts/OTP codes, and manage customer
                  conversations.
                </li>
                <li>
                  <strong>LinkedIn API:</strong> used to authenticate your LinkedIn
                  account, publish posts you approve, and sync available engagement
                  statistics.
                </li>
                <li>
                  <strong>Email / SMS Providers:</strong> SMTP credentials or API keys
                  you configure are used strictly to deliver messages initiated by your
                  workspace.
                </li>
              </ul>
              <p className="text-xs font-semibold text-[#2B1B54]">
                Google API Limited Use Disclosure: Cielora AI&apos;s use and transfer
                of information received from Google APIs will adhere to the{" "}
                <a
                  href="https://developers.google.com/terms/api-services-user-data-policy"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-violet-700 underline underline-offset-2"
                >
                  Google API Services User Data Policy
                </a>
                , including the Limited Use requirements. We do not sell Google, Meta,
                or LinkedIn user data, and we do not use it to serve third-party ads or
                train generalized AI models.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-extrabold text-[#1E103D]">
                4. How We Use &amp; Protect Your Data
              </h2>
              <ul className="list-disc space-y-1.5 pl-5">
                <li>
                  All workspace data is strictly isolated per authenticated user
                  account; workspaces cannot access one another&apos;s data.
                </li>
                <li>
                  Passwords are hashed with <strong>scrypt</strong>, and third-party
                  OAuth tokens and API secrets are encrypted at rest with{" "}
                  <strong>AES-256-GCM</strong>.
                </li>
                <li>
                  All traffic between your browser, Cielora AI, and connected APIs uses
                  encrypted HTTPS/TLS connections.
                </li>
                <li>
                  We share data only with the service providers strictly necessary to
                  run your requested features (such as cloud hosting, database storage,
                  payment processing via Razorpay/Stripe, and the APIs you connect).
                </li>
              </ul>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-extrabold text-[#1E103D]">
                5. Cookies &amp; Session Storage
              </h2>
              <p>
                We use essential HTTP-only session cookies and short-lived OAuth state
                cookies to keep you signed in securely and prevent CSRF attacks. We do
                not use third-party advertising tracking cookies.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-extrabold text-[#1E103D]">
                6. Data Retention, Disconnection &amp; Deletion
              </h2>
              <p>
                You can disconnect any third-party integration at any time inside{" "}
                <strong>Integrations</strong> (which immediately removes stored OAuth
                tokens from our database). You may also revoke Cielora AI&apos;s access
                directly in your Google Account security settings, Meta Business
                Integrations, or LinkedIn Permitted Services.
              </p>
              <p>
                To request export or permanent deletion of your account and all
                associated workspace data, email us at{" "}
                <a
                  href={`mailto:${CONTACT_EMAIL}`}
                  className="font-bold text-violet-700 underline underline-offset-2"
                >
                  {CONTACT_EMAIL}
                </a>
                . Verified deletion requests are completed within 30 days.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-extrabold text-[#1E103D]">
                7. Changes to This Policy
              </h2>
              <p>
                We may update this Privacy Policy as our platform or legal obligations
                evolve. Material changes will be reflected by updating the date at the
                top of this page.
              </p>
            </section>

            <section className="space-y-2 border-t border-violet-100 pt-5">
              <h2 className="text-base font-extrabold text-[#1E103D]">
                8. Contact Us
              </h2>
              <p>
                Questions about privacy or data deletion? Contact the Cielora AI team
                at{" "}
                <a
                  href={`mailto:${CONTACT_EMAIL}`}
                  className="font-bold text-violet-700 underline underline-offset-2"
                >
                  {CONTACT_EMAIL}
                </a>
                .
              </p>
            </section>
          </div>
        </main>
      </div>
    </div>
  );
}
