import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, FileText } from "lucide-react";
import { CieloraJellyLogo } from "@/components/landing/CieloraJellyLogo";

export const metadata: Metadata = {
  title: "Terms of Service | Cielora AI",
  description:
    "Terms governing the use of Cielora AI's omnichannel marketing, CRM, messaging, loyalty, and advertising integrations platform.",
};

const UPDATED_DATE = "January 1, 2027";
const CONTACT_EMAIL = "chandanyaduvanshi190@gmail.com";

export default function TermsOfServicePage() {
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
              href="/privacy"
              className="jelly-pill inline-flex items-center rounded-full px-4 py-2 text-xs font-bold text-slate-800"
            >
              Privacy Policy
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
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border-2 border-white bg-gradient-to-br from-fuchsia-500 to-violet-700 text-white shadow-md">
              <FileText className="h-6 w-6" />
            </span>
            <div>
              <h1 className="jelly-text-display text-3xl text-[#1E103D] sm:text-4xl">
                Terms of Service
              </h1>
              <p className="mt-1 text-xs font-semibold text-[#5B438E]">
                Last updated: {UPDATED_DATE}
              </p>
            </div>
          </div>

          <div className="mt-8 space-y-7 text-sm leading-relaxed text-slate-700">
            <section className="space-y-2">
              <h2 className="text-base font-extrabold text-[#1E103D]">
                1. Acceptance of Terms
              </h2>
              <p>
                By creating an account or accessing{" "}
                <a
                  href="https://cielora-ai.vercel.app"
                  className="font-semibold text-violet-700 underline underline-offset-2"
                >
                  https://cielora-ai.vercel.app
                </a>
                , you agree to these Terms of Service and our{" "}
                <Link
                  href="/privacy"
                  className="font-semibold text-violet-700 underline underline-offset-2"
                >
                  Privacy Policy
                </Link>
                .
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-extrabold text-[#1E103D]">
                2. Account Responsibility
              </h2>
              <p>
                You are responsible for maintaining the confidentiality of your login
                credentials and for all activities performed inside your workspace.
                You must only connect third-party accounts (Google Ads, Meta,
                WhatsApp, LinkedIn, Email/SMS) that you are legally authorized to
                manage.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-extrabold text-[#1E103D]">
                3. Acceptable Use &amp; Messaging Compliance
              </h2>
              <ul className="list-disc space-y-1.5 pl-5">
                <li>
                  Obtain valid opt-in consent before sending WhatsApp, SMS, or email
                  broadcasts to customers, and honor unsubscribe or opt-out requests
                  promptly.
                </li>
                <li>
                  Comply with the platform policies of Google Ads, Meta (Facebook,
                  Instagram, WhatsApp Business), and LinkedIn whenever publishing
                  content or running ads through Cielora AI.
                </li>
                <li>
                  Do not send spam, unlawful, fraudulent, abusive, or deceptive
                  content, or attempt to interfere with platform security or other
                  users&apos; isolated workspaces.
                </li>
              </ul>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-extrabold text-[#1E103D]">
                4. Subscriptions, Wallet &amp; Third-Party Fees
              </h2>
              <p>
                Paid plans and prepaid ad/messaging wallet balances are displayed
                before checkout. Advertising spend and platform fees billed directly
                by Google, Meta, Twilio, or LinkedIn remain governed by your agreement
                with those providers.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-extrabold text-[#1E103D]">
                5. Third-Party Services &amp; Availability
              </h2>
              <p>
                Cielora AI depends on external APIs (such as Google Ads API, Meta Graph
                API, and LinkedIn API). We do not control their uptime, approval
                decisions, rate limits, or policy changes.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-extrabold text-[#1E103D]">
                6. Limitation of Liability
              </h2>
              <p>
                To the maximum extent permitted by law, Cielora AI is provided
                &ldquo;as is&rdquo; without warranties of uninterrupted availability,
                and we are not liable for indirect, incidental, or consequential
                damages resulting from your use of the service or connected platforms.
              </p>
            </section>

            <section className="space-y-2 border-t border-violet-100 pt-5">
              <h2 className="text-base font-extrabold text-[#1E103D]">
                7. Contact
              </h2>
              <p>
                For questions regarding these Terms, contact{" "}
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
