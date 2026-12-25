"use client";

import React, { useState } from "react";
import {
  Bookmark,
  ExternalLink,
  Heart,
  Image as ImageIcon,
  MessageCircle,
  MoreHorizontal,
  Send,
  Share2,
  ThumbsUp,
} from "lucide-react";

const CTA_LABELS: Record<string, string> = {
  LEARN_MORE: "Learn More",
  SHOP_NOW: "Shop Now",
  SIGN_UP: "Sign Up",
  CONTACT_US: "Contact Us",
  BOOK_NOW: "Book Now",
  APPLY_NOW: "Apply Now",
  DOWNLOAD: "Download",
  WHATSAPP_MESSAGE: "Send WhatsApp Message",
};

function getDisplayDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toUpperCase();
  } catch {
    return "YOURWEBSITE.COM";
  }
}

export function AdPreviewCard({
  pageName,
  instagramHandle,
  headline,
  primaryText,
  description,
  destinationUrl,
  callToAction,
  mediaUrl,
  defaultPlacement = "INSTAGRAM",
}: {
  pageName: string;
  instagramHandle?: string | null;
  headline: string;
  primaryText: string;
  description?: string;
  destinationUrl: string;
  callToAction: string;
  mediaUrl?: string;
  defaultPlacement?: "INSTAGRAM" | "FACEBOOK";
}) {
  const [view, setView] = useState<"INSTAGRAM" | "FACEBOOK">(defaultPlacement);
  const ctaText = CTA_LABELS[callToAction] ?? "Learn More";
  const displayName =
    view === "INSTAGRAM"
      ? (instagramHandle || pageName || "yourbrand").replace(/^@/, "")
      : pageName || "Your Business Page";
  const domain =
    callToAction === "WHATSAPP_MESSAGE"
      ? "WHATSAPP"
      : getDisplayDomain(destinationUrl);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="jelly-text-display text-lg text-[#1E103D]">
          Live Ad Preview
        </span>
        <div className="jelly-segmented inline-flex p-0.5 text-[11px]">
          <button
            type="button"
            onClick={() => setView("INSTAGRAM")}
            className={`cursor-pointer rounded-full px-3 py-1 font-bold transition ${
              view === "INSTAGRAM" ? "jelly-pill-active text-white" : "text-slate-600"
            }`}
          >
            Instagram
          </button>
          <button
            type="button"
            onClick={() => setView("FACEBOOK")}
            className={`cursor-pointer rounded-full px-3 py-1 font-bold transition ${
              view === "FACEBOOK" ? "jelly-pill-active text-white" : "text-slate-600"
            }`}
          >
            Facebook
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-[26px] border-2 border-white bg-white shadow-[0_18px_40px_-14px_rgba(30,16,61,0.22)]">
        {/* Header */}
        <div className="flex items-center justify-between px-3.5 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-amber-400 via-pink-500 to-violet-600 p-[2px]">
              <div className="flex h-full w-full items-center justify-center rounded-full bg-white text-[11px] font-black text-violet-700">
                {(displayName[0] || "C").toUpperCase()}
              </div>
            </div>
            <div className="min-w-0 leading-tight">
              <div className="truncate text-xs font-extrabold text-slate-900">
                {displayName}
              </div>
              <div className="text-[10px] font-medium text-slate-500">
                Sponsored
              </div>
            </div>
          </div>
          <MoreHorizontal className="h-4 w-4 text-slate-500" />
        </div>

        {/* Facebook puts primary text above media */}
        {view === "FACEBOOK" && (
          <div className="px-3.5 pb-2.5 text-xs leading-relaxed text-slate-800 whitespace-pre-line">
            {primaryText.trim() || "Your primary ad text appears here above the image."}
          </div>
        )}

        {/* Creative Image */}
        <div className="relative aspect-square w-full bg-gradient-to-br from-violet-50 via-pink-50 to-amber-50">
          {mediaUrl ? (
            <img
              src={mediaUrl}
              alt={headline || "Ad creative preview"}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
              <ImageIcon className="h-9 w-9 text-violet-300" />
              <span className="text-xs font-semibold text-violet-500">
                Upload an ad image or paste an HTTPS URL
              </span>
            </div>
          )}
        </div>

        {/* CTA Banner Strip */}
        <div className="flex items-center justify-between gap-3 border-y border-slate-100 bg-slate-50 px-3.5 py-2.5">
          <div className="min-w-0">
            <div className="text-[9.5px] font-bold uppercase tracking-wide text-slate-400">
              {domain}
            </div>
            <div className="truncate text-xs font-extrabold text-slate-900">
              {headline.trim() || "Your punchy ad headline"}
            </div>
            {description?.trim() && (
              <div className="truncate text-[10.5px] text-slate-500">
                {description}
              </div>
            )}
          </div>
          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-3 py-1.5 text-[11px] font-bold ${
              callToAction === "WHATSAPP_MESSAGE"
                ? "bg-[#22C55E] text-white"
                : "bg-slate-200 text-slate-900"
            }`}
          >
            <span>{ctaText}</span>
            {callToAction !== "WHATSAPP_MESSAGE" && (
              <ExternalLink className="h-3 w-3 opacity-70" />
            )}
          </span>
        </div>

        {/* Action Row + IG Caption */}
        <div className="space-y-2 px-3.5 py-2.5">
          <div className="flex items-center justify-between text-slate-700">
            {view === "INSTAGRAM" ? (
              <>
                <div className="flex items-center gap-3.5">
                  <Heart className="h-4.5 w-4.5" />
                  <MessageCircle className="h-4.5 w-4.5" />
                  <Send className="h-4.5 w-4.5" />
                </div>
                <Bookmark className="h-4.5 w-4.5" />
              </>
            ) : (
              <div className="flex w-full items-center justify-around text-[11px] font-semibold text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <ThumbsUp className="h-3.5 w-3.5" /> Like
                </span>
                <span className="inline-flex items-center gap-1">
                  <MessageCircle className="h-3.5 w-3.5" /> Comment
                </span>
                <span className="inline-flex items-center gap-1">
                  <Share2 className="h-3.5 w-3.5" /> Share
                </span>
              </div>
            )}
          </div>

          {view === "INSTAGRAM" && (
            <p className="text-[11.5px] leading-snug text-slate-800 whitespace-pre-line">
              <strong className="mr-1 font-extrabold">{displayName}</strong>
              {primaryText.trim() || "Write your ad caption to preview it right here."}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
