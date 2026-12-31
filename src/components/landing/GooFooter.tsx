"use client";

import React from "react";
import Link from "next/link";
import { CieloraJellyLogo } from "./CieloraJellyLogo";
import type { RolePalette } from "./cialoraData";

export function GooFooter({
  palette,
  isAuthenticated = false,
}: {
  palette: RolePalette;
  isAuthenticated?: boolean;
}) {
  return (
    <footer
      className="relative z-10 border-t border-black/5 px-5 py-12 transition-colors duration-500 sm:px-8"
      style={{ color: palette.ink }}
    >
      <div className="mx-auto flex max-w-[1160px] flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <CieloraJellyLogo
            size="md"
            showWordmark
            showTagline
            inkColor={palette.ink}
            mutedColor={palette.muted}
          />

          <nav
            aria-label="Around the page"
            className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold"
          >
            <Link href="/#be" className="hover:underline">
              Back to the top
            </Link>
            <Link href="/#who" className="hover:underline">
              Who it becomes
            </Link>
            <Link href="/#day" className="hover:underline">
              What it does
            </Link>
            <Link href="/#team" className="hover:underline">
              How it splits
            </Link>
            <Link href="/#boss" className="hover:underline">
              You stay the boss
            </Link>
            <Link href="/#questions" className="hover:underline">
              Questions
            </Link>
          </nav>

          <nav
            aria-label="Cielora pages"
            className="mt-2.5 flex flex-wrap gap-x-5 gap-y-2 text-xs font-semibold opacity-85"
          >
            <Link href="/features" className="hover:underline">
              Suite Modules
            </Link>
            <Link href="/use-cases" className="hover:underline">
              Industry Playbooks
            </Link>
            <Link href="/pricing" className="hover:underline">
              Plans &amp; Global Pricing
            </Link>
            <Link
              href={isAuthenticated ? "/dashboard" : "/register"}
              className="hover:underline"
            >
              {isAuthenticated ? "Open Workspace" : "Create Free Workspace"}
            </Link>
            {!isAuthenticated && (
              <Link href="/login" className="hover:underline">
                Sign In
              </Link>
            )}
            <Link href="/privacy" className="hover:underline">
              Privacy Policy
            </Link>
            <Link href="/terms" className="hover:underline">
              Terms of Service
            </Link>
          </nav>
        </div>

        <div
          className="max-w-sm text-xs leading-relaxed sm:text-right"
          style={{ color: palette.muted }}
        >
          <p className="font-semibold">
            &copy; {new Date().getFullYear()} Cielora AI. Strictly user-isolated omnichannel marketing suite.
          </p>
          <p className="mt-1">
            Interactive hero personas illustrate adaptive workflow modes; logged-in workspaces run with zero dummy data.
          </p>
        </div>
      </div>
    </footer>
  );
}
