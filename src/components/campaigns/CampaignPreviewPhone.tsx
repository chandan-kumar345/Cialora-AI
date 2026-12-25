"use client";

import React, { useMemo } from "react";
import {
  ArrowLeft,
  Bookmark,
  Camera,
  ExternalLink,
  Heart,
  Image as ImageIcon,
  Mail,
  MessageCircle,
  MessageSquare,
  Mic,
  MoreVertical,
  Paperclip,
  Phone,
  Send,
  Share2,
  Smile,
  ThumbsUp,
  Video,
} from "lucide-react";
import {
  CHANNEL_LABEL_MAP,
  CampaignActionDraft,
  CampaignTypeValue,
  ChannelValue,
} from "@/components/campaigns/types";

function renderFormattedLine(line: string, lineIdx: number): React.ReactNode {
  const tokenRegex = /(\*[^*]+\*|_[^_]+_|~[^~]+~)/g;
  const parts = line.split(tokenRegex);

  return (
    <React.Fragment key={lineIdx}>
      {parts.map((part, idx) => {
        if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
          return (
            <strong key={idx} className="font-bold text-slate-900">
              {part.slice(1, -1)}
            </strong>
          );
        }
        if (part.startsWith("_") && part.endsWith("_") && part.length > 2) {
          return (
            <em key={idx} className="italic text-slate-800">
              {part.slice(1, -1)}
            </em>
          );
        }
        if (part.startsWith("~") && part.endsWith("~") && part.length > 2) {
          return (
            <del key={idx} className="line-through text-slate-500">
              {part.slice(1, -1)}
            </del>
          );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </React.Fragment>
  );
}

function applySampleMergeTags(
  text: string,
  sample?: { name: string; company: string | null; target: string } | null
): string {
  if (!text) return text;
  const firstName =
    sample?.name && !/^\+?\d{7,}$/.test(sample.name.replace(/\s/g, ""))
      ? sample.name.trim().split(/\s+/)[0]
      : "Aarav";
  const fullName =
    sample?.name && !/^\+?\d{7,}$/.test(sample.name.replace(/\s/g, ""))
      ? sample.name.trim()
      : "Aarav Mehta";
  return text
    .replace(/\{\{\s*first_name\s*\}\}/gi, firstName)
    .replace(/\{\{\s*name\s*\}\}/gi, fullName)
    .replace(/\{\{\s*company\s*\}\}/gi, sample?.company || "Cielora Studio")
    .replace(/\{\{\s*phone\s*\}\}/gi, sample?.target || "+919876543210")
    .replace(/\{\{\s*email\s*\}\}/gi, sample?.target || "hello@brand.com");
}

export function CampaignPreviewPhone({
  workspaceName,
  channel,
  type,
  name,
  subject,
  description,
  footerText,
  mediaType,
  mediaUrl,
  actions,
  locale,
  timezone,
  sampleRecipient,
  templateName,
  socialPostType,
  hashtags,
  carouselCount,
  adHeadline,
  adDestinationUrl,
  adCtaLabel,
  googleFormat,
}: {
  workspaceName: string;
  channel: ChannelValue | string;
  type: CampaignTypeValue | string;
  name: string;
  subject?: string;
  description: string;
  footerText?: string;
  mediaType?: string;
  mediaUrl?: string | null;
  actions: CampaignActionDraft[];
  locale: string;
  timezone: string;
  sampleRecipient?: { name: string; company: string | null; target: string } | null;
  templateName?: string | null;
  socialPostType?: string;
  hashtags?: string[];
  carouselCount?: number;
  adHeadline?: string;
  adDestinationUrl?: string;
  adCtaLabel?: string;
  googleFormat?: string;
}) {
  const previewTime = useMemo(() => {
    try {
      return new Intl.DateTimeFormat(locale, {
        timeZone: timezone,
        hour: "numeric",
        minute: "2-digit",
      }).format(new Date());
    } catch {
      return "10:24 AM";
    }
  }, [locale, timezone]);

  const channelLabel = CHANNEL_LABEL_MAP[channel] ?? channel;
  const typeLabel = type.charAt(0) + type.slice(1).toLowerCase();
  const visibleActions = actions.filter((a) => a.label.trim().length > 0);
  const personalizedBody = useMemo(
    () => applySampleMergeTags(description, sampleRecipient),
    [description, sampleRecipient]
  );
  const personalizedSubject = useMemo(
    () => applySampleMergeTags(subject || "", sampleRecipient),
    [subject, sampleRecipient]
  );
  const formattedLines = personalizedBody.trim()
    ? personalizedBody.split("\n")
    : [];

  const isWhatsApp = channel === "WHATSAPP";
  const isSms = channel === "SMS";
  const isEmail = channel === "EMAIL";
  const isSocial =
    channel === "INSTAGRAM" || channel === "FACEBOOK" || channel === "LINKEDIN";
  const isAd = channel === "META_ADS" || channel === "GOOGLE_ADS";

  const showImage =
    mediaType === "IMAGE" ||
    mediaType === "VIDEO" ||
    (Boolean(mediaUrl) && mediaType !== "NONE");
  const isVideoMedia =
    mediaType === "VIDEO" ||
    socialPostType === "REEL" ||
    Boolean(mediaUrl && /\.(mp4|mov|m4v|webm)(\?.*)?$/i.test(mediaUrl));
  const isGoogleAd = channel === "GOOGLE_ADS";
  const displayDomain = useMemo(() => {
    const raw =
      adDestinationUrl?.trim() ||
      visibleActions.find((a) => a.type === "VISIT_WEBSITE" && a.url)?.url ||
      "";
    if (!raw) return "yourbrand.com";
    try {
      return new URL(raw).hostname.replace(/^www\./, "");
    } catch {
      return "yourbrand.com";
    }
  }, [adDestinationUrl, visibleActions]);
  const tagLine = (hashtags ?? [])
    .slice(0, 6)
    .map((t) => (t.startsWith("#") ? t : `#${t}`))
    .join(" ");

  return (
    <div className="mx-auto w-full max-w-[308px] select-none">
      <div className="relative rounded-[44px] bg-gradient-to-b from-[#3B2E58] via-[#1B1230] to-[#2B1D4A] p-[9px] shadow-[0_26px_52px_-16px_rgba(46,16,101,0.48)] ring-1 ring-white/30">
        {/* Hardware keys */}
        <span
          aria-hidden="true"
          className="absolute -left-[2.5px] top-24 h-8 w-[3px] rounded-l bg-[#524373]"
        />
        <span
          aria-hidden="true"
          className="absolute -left-[2.5px] top-36 h-8 w-[3px] rounded-l bg-[#524373]"
        />
        <span
          aria-hidden="true"
          className="absolute -right-[2.5px] top-28 h-12 w-[3px] rounded-r bg-[#524373]"
        />

        <div className="relative flex min-h-[504px] flex-col overflow-hidden rounded-[36px] bg-white">
          {/* Status bar + Dynamic Island */}
          <div className="flex items-center justify-between bg-[#F7F8FA] px-5 pt-2.5 pb-1 text-[11px] font-bold text-slate-900">
            <span className="tabular-nums">{previewTime.replace(/\s?(AM|PM)/i, "")}</span>
            <div className="flex h-[20px] w-[78px] items-center justify-end rounded-full bg-[#09090B] px-2">
              <span className="h-2 w-2 rounded-full bg-[#1E1B4B] ring-1 ring-indigo-900/60" />
            </div>
            <div className="flex items-center gap-1 text-slate-900">
              <svg className="h-2.5 w-3.5" viewBox="0 0 16 11" fill="currentColor" aria-hidden="true">
                <rect x="0" y="7" width="2.5" height="4" rx="0.6" />
                <rect x="4" y="5" width="2.5" height="6" rx="0.6" />
                <rect x="8" y="3" width="2.5" height="8" rx="0.6" />
                <rect x="12" y="0.5" width="2.5" height="10.5" rx="0.6" />
              </svg>
              <svg className="h-2.5 w-4" viewBox="0 0 22 11" fill="none" aria-hidden="true">
                <rect x="0.7" y="0.8" width="18" height="9.4" rx="2.4" stroke="currentColor" strokeWidth="1.2" />
                <rect x="2.2" y="2.3" width="15" height="6.4" rx="1.2" fill="currentColor" />
                <path d="M20.2 3.8v3.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
              </svg>
            </div>
          </div>

          {/* App Header */}
          <div className="flex items-center justify-between border-b border-slate-200/80 bg-[#F7F8FA] px-3 py-2">
            <div className="flex min-w-0 items-center gap-2">
              <ArrowLeft className="h-4 w-4 shrink-0 text-slate-700" />
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white p-1 ring-1 ring-violet-200 shadow-2xs">
                <img
                  src="/images/cielora-mark.png"
                  alt=""
                  aria-hidden="true"
                  className="h-full w-full object-contain"
                />
              </div>
              <div className="min-w-0 leading-tight">
                <div className="flex items-center gap-1">
                  <span className="truncate text-[12px] font-bold text-slate-900">
                    {workspaceName || "Cielora AI"}
                  </span>
                  {isWhatsApp && (
                    <svg
                      className="h-3.5 w-3.5 shrink-0 text-[#22C55E]"
                      viewBox="0 0 20 20"
                      fill="currentColor"
                      aria-label="Verified Business"
                    >
                      <path d="M10 1.5l2.2 1.3 2.5-.2 1.1 2.3 2.2 1.3-.3 2.5 1.3 2.2-1.3 2.2.3 2.5-2.2 1.3-1.1 2.3-2.5-.2L10 18.5l-2.2-1.3-2.5.2-1.1-2.3-2.2-1.3.3-2.5L1 10l1.3-2.2-.3-2.5 2.2-1.3 1.1-2.3 2.5.2L10 1.5z" />
                      <path
                        d="M6.8 10.2l2.1 2.1 4.4-4.5"
                        stroke="#fff"
                        strokeWidth="1.9"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        fill="none"
                      />
                    </svg>
                  )}
                </div>
                <div className="text-[9.5px] font-medium text-slate-500">
                  {isWhatsApp
                    ? templateName
                      ? `Template: ${templateName}`
                      : "Business Account"
                    : isAd
                      ? `Sponsored · ${channelLabel}`
                      : `${channelLabel} · ${typeLabel}`}
                </div>
              </div>
            </div>
            {isWhatsApp ? (
              <div className="flex items-center gap-2 text-slate-700">
                <Video className="h-3.5 w-3.5" />
                <Phone className="h-3.5 w-3.5" />
                <MoreVertical className="h-3.5 w-3.5" />
              </div>
            ) : (
              <div className="flex items-center gap-1.5 text-slate-600">
                {isEmail ? <Mail className="h-3.5 w-3.5" /> : <Share2 className="h-3.5 w-3.5" />}
                <MoreVertical className="h-3.5 w-3.5" />
              </div>
            )}
          </div>

          {/* Adaptive Body */}
          {isEmail ? (
            <div className="flex-1 overflow-y-auto bg-[#F8F6FF] p-3">
              <div className="overflow-hidden rounded-2xl border border-violet-100 bg-white shadow-sm">
                <div className="border-b border-slate-100 px-3 py-2.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-violet-500">
                    Subject
                  </div>
                  <div className="mt-0.5 text-[12px] font-bold text-slate-900">
                    {personalizedSubject.trim() || name.trim() || "Your campaign subject line"}
                  </div>
                  <div className="mt-1 text-[9.5px] text-slate-400">
                    From {workspaceName || "Cielora AI"} · To{" "}
                    {sampleRecipient?.target || "lead@company.com"}
                  </div>
                </div>
                {showImage && mediaUrl && (
                  <img
                    src={mediaUrl}
                    alt={name || "Email banner"}
                    className="h-[130px] w-full object-cover"
                  />
                )}
                <div className="space-y-2 p-3">
                  {formattedLines.length > 0 ? (
                    <div className="space-y-1 text-[11.5px] leading-relaxed text-slate-700 break-words">
                      {formattedLines.map((line, i) => (
                        <div key={i} className="min-h-[0.9em]">
                          {renderFormattedLine(line, i)}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11.5px] text-slate-400">
                      Your email body appears here with live personalization.
                    </p>
                  )}

                  {visibleActions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-2">
                      {visibleActions.map((act, idx) => (
                        <span
                          key={act.id}
                          className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[10.5px] font-bold ${
                            idx === 0
                              ? "bg-violet-600 text-white"
                              : "bg-violet-50 text-violet-700"
                          }`}
                        >
                          {act.label}
                          <ExternalLink className="h-3 w-3" />
                        </span>
                      ))}
                    </div>
                  )}

                  {footerText?.trim() && (
                    <p className="border-t border-slate-100 pt-2 text-[9.5px] text-slate-400">
                      {footerText}
                    </p>
                  )}
                </div>
              </div>
            </div>
          ) : isSms ? (
            <div className="flex flex-1 flex-col justify-start overflow-y-auto bg-white p-3.5">
              <div className="mx-auto mb-3 rounded-full bg-slate-100 px-2.5 py-0.5 text-[9.5px] font-semibold text-slate-500">
                Today · {previewTime}
              </div>
              <div className="max-w-[88%] rounded-2xl rounded-tl-md bg-[#E9E9EB] px-3.5 py-2.5 text-[12px] leading-relaxed text-slate-900 break-words">
                {personalizedBody.trim() ||
                  name.trim() ||
                  "Compose a short, punchy SMS message..."}
                {visibleActions.some((a) => a.type === "VISIT_WEBSITE" && a.url) && (
                  <div className="mt-1.5 space-y-1 border-t border-slate-300/60 pt-1.5 text-[11px] font-semibold text-sky-700">
                    {visibleActions
                      .filter((a) => a.type === "VISIT_WEBSITE" && a.url)
                      .map((a) => (
                        <div key={a.id} className="truncate">
                          🔗 {a.label}: {a.url}
                        </div>
                      ))}
                  </div>
                )}
                {footerText?.trim() && (
                  <div className="mt-1.5 text-[10px] text-slate-500">
                    {footerText}
                  </div>
                )}
              </div>
            </div>
          ) : isGoogleAd ? (
            <div className="flex-1 overflow-y-auto bg-[#F8FAFC] p-3">
              {/* Google Search Bar mock */}
              <div className="mb-3 flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[10.5px] text-slate-500 shadow-2xs">
                <span className="font-black text-[#4285F4]">G</span>
                <span className="truncate">
                  {name.trim() || "search query for your offer"}
                </span>
              </div>
              <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-extrabold text-slate-900">
                    Sponsored
                  </span>
                  {googleFormat && (
                    <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[9px] font-bold text-amber-800">
                      {googleFormat.replaceAll("_", " ")}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 pt-0.5">
                  <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-violet-50 ring-1 ring-violet-100">
                    <img
                      src="/images/cielora-mark.png"
                      alt=""
                      aria-hidden="true"
                      className="h-4 w-4 object-contain"
                    />
                  </div>
                  <div className="min-w-0 leading-tight">
                    <div className="truncate text-[10.5px] font-semibold text-slate-800">
                      {workspaceName || "Cielora AI"}
                    </div>
                    <div className="truncate text-[9.5px] text-slate-500">
                      https://{displayDomain}
                    </div>
                  </div>
                </div>
                <div className="text-[13px] font-bold leading-snug text-[#1A0DAB]">
                  {adHeadline?.trim() || name.trim() || "Your Google Search Ad Headline"}
                </div>
                <p className="text-[11px] leading-relaxed text-[#4D5156] break-words">
                  {personalizedBody.trim() ||
                    "Write compelling search ad copy highlighting your core benefit and offer."}
                </p>
                {showImage && mediaUrl && googleFormat === "DISPLAY" && (
                  <img
                    src={mediaUrl}
                    alt={adHeadline || name || "Display ad"}
                    className="mt-2 h-[120px] w-full rounded-xl object-cover"
                  />
                )}
                {visibleActions.length > 0 && (
                  <div className="flex flex-wrap gap-x-3 gap-y-1 border-t border-slate-100 pt-2 text-[10.5px] font-semibold text-[#1A0DAB]">
                    {visibleActions.slice(0, 3).map((act) => (
                      <span key={act.id} className="hover:underline">
                        {act.label}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : isSocial || isAd ? (
            <div className="flex-1 overflow-y-auto bg-[#FAF7FF] p-3">
              <div className="overflow-hidden rounded-2xl border border-violet-100 bg-white shadow-sm">
                {/* Social Platform Mini Header */}
                <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
                  <div className="flex items-center gap-2">
                    <div
                      className={`flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-black text-white ${
                        channel === "LINKEDIN"
                          ? "bg-[#0A66C2]"
                          : channel === "FACEBOOK"
                            ? "bg-[#1877F2]"
                            : channel === "INSTAGRAM"
                              ? "bg-gradient-to-tr from-amber-500 via-pink-500 to-violet-600"
                              : "bg-indigo-600"
                      }`}
                    >
                      {(workspaceName || "C").charAt(0).toUpperCase()}
                    </div>
                    <div className="leading-tight">
                      <div className="text-[11px] font-bold text-slate-900">
                        {workspaceName || "Cielora AI"}
                      </div>
                      <div className="text-[9px] text-slate-400">
                        {isAd
                          ? `Sponsored · ${displayDomain}`
                          : socialPostType
                            ? `${socialPostType} · ${channelLabel}`
                            : channelLabel}
                      </div>
                    </div>
                  </div>
                  {channel === "LINKEDIN" && (
                    <span className="text-[10px] font-bold text-[#0A66C2]">+ Follow</span>
                  )}
                </div>

                {showImage && (
                  <div className="relative overflow-hidden">
                    {mediaUrl ? (
                      isVideoMedia ? (
                        <video
                          src={mediaUrl}
                          muted
                          playsInline
                          controls={false}
                          className="h-[190px] w-full bg-black object-cover"
                        />
                      ) : (
                        <img
                          src={mediaUrl}
                          alt={name || "Creative visual"}
                          className="h-[178px] w-full object-cover"
                        />
                      )
                    ) : (
                      <div className="flex h-[154px] w-full flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-violet-50 via-pink-50 to-amber-50 px-4 text-center">
                        <ImageIcon className="h-6 w-6 text-violet-400" />
                        <span className="text-[11px] font-medium text-violet-600">
                          {isVideoMedia
                            ? "Upload or paste an HTTPS MP4 video"
                            : "Upload or pick a creative graphic"}
                        </span>
                      </div>
                    )}
                    {isAd && (
                      <span className="absolute top-2.5 left-2.5 rounded-full bg-slate-900/75 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white backdrop-blur-xs">
                        Sponsored
                      </span>
                    )}
                    {socialPostType === "REEL" && (
                      <span className="absolute top-2.5 right-2.5 rounded-full bg-black/70 px-2 py-0.5 text-[9px] font-bold text-white">
                        REEL 9:16
                      </span>
                    )}
                    {socialPostType === "STORY" && (
                      <span className="absolute top-2.5 right-2.5 rounded-full bg-pink-600/85 px-2 py-0.5 text-[9px] font-bold text-white">
                        STORY
                      </span>
                    )}
                    {socialPostType === "CAROUSEL" && (carouselCount ?? 0) > 0 && (
                      <span className="absolute top-2.5 right-2.5 rounded-full bg-black/70 px-2 py-0.5 text-[9px] font-bold text-white">
                        1/{carouselCount}
                      </span>
                    )}
                  </div>
                )}

                <div className="space-y-2 p-3">
                  {(adHeadline?.trim() || name.trim()) && (
                    <div className="text-[12.5px] font-extrabold leading-snug text-slate-900">
                      {isAd && adHeadline?.trim() ? adHeadline : name}
                    </div>
                  )}
                  {formattedLines.length > 0 ? (
                    <div className="space-y-0.5 text-[11.5px] leading-relaxed text-slate-700 break-words">
                      {formattedLines.map((line, i) => (
                        <div key={i}>{renderFormattedLine(line, i)}</div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11.5px] text-slate-400">
                      Your caption or ad copy will preview right here.
                    </p>
                  )}

                  {tagLine && isSocial && (
                    <p className="text-[10.5px] font-semibold text-[#00376B]">
                      {tagLine}
                    </p>
                  )}

                  {footerText?.trim() && (
                    <p className="text-[10px] font-medium text-violet-500">
                      {footerText}
                    </p>
                  )}

                  {(isAd && adCtaLabel) ? (
                    <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 ring-1 ring-slate-200/80">
                      <div className="min-w-0">
                        <div className="truncate text-[9px] uppercase text-slate-400">
                          {displayDomain}
                        </div>
                        <div className="truncate text-[11px] font-bold text-slate-900">
                          {adHeadline?.trim() || name.trim() || "Learn more"}
                        </div>
                      </div>
                      <span className="shrink-0 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-3 py-1.5 text-[10px] font-bold text-white">
                        {adCtaLabel.replaceAll("_", " ")}
                      </span>
                    </div>
                  ) : visibleActions.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {visibleActions.map((act, idx) => (
                        <span
                          key={act.id}
                          className={`inline-flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-[11px] font-bold ${
                            idx === 0
                              ? "bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white"
                              : "bg-violet-50 text-violet-700"
                          }`}
                        >
                          <span>{act.label}</span>
                          {act.type === "VISIT_WEBSITE" && (
                            <ExternalLink className="h-3 w-3" />
                          )}
                        </span>
                      ))}
                    </div>
                  ) : null}

                  {isSocial && (
                    <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-slate-500">
                      <div className="flex items-center gap-3">
                        {channel === "INSTAGRAM" ? (
                          <>
                            <Heart className="h-4 w-4" />
                            <MessageCircle className="h-4 w-4" />
                            <Send className="h-4 w-4" />
                          </>
                        ) : channel === "LINKEDIN" ? (
                          <>
                            <ThumbsUp className="h-3.5 w-3.5" />
                            <MessageSquare className="h-3.5 w-3.5" />
                            <Share2 className="h-3.5 w-3.5" />
                          </>
                        ) : (
                          <>
                            <ThumbsUp className="h-4 w-4" />
                            <MessageSquare className="h-4 w-4" />
                            <Share2 className="h-4 w-4" />
                          </>
                        )}
                      </div>
                      <Bookmark className="h-4 w-4" />
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            /* WhatsApp Live Chat View */
            <div
              className="flex-1 overflow-y-auto p-3"
              style={{
                backgroundImage: "url('/images/whatsapp-wallpaper.svg')",
                backgroundRepeat: "repeat",
                backgroundSize: "150px 150px",
                backgroundColor: "#EFEAE2",
              }}
            >
              <div className="rounded-2xl rounded-tl-md bg-white p-2 shadow-[0_1px_3px_rgba(15,23,42,0.12)]">
                {showImage && (
                  <div className="overflow-hidden rounded-xl">
                    {mediaUrl ? (
                      <img
                        src={mediaUrl}
                        alt={name || "Campaign visual"}
                        className="h-[146px] w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-[130px] w-full flex-col items-center justify-center gap-1.5 border border-dashed border-violet-200 bg-gradient-to-br from-violet-50 via-[#FAF7FF] to-purple-50 px-4 text-center">
                        <ImageIcon className="h-6 w-6 text-violet-400" />
                        <span className="text-[11px] font-medium text-violet-600">
                          Add or choose a studio image to preview
                        </span>
                      </div>
                    )}
                  </div>
                )}

                <div className="px-1.5 pt-2.5 pb-1">
                  {formattedLines.length > 0 ? (
                    <div className="space-y-0.5 text-[12px] leading-[1.42] text-slate-800 break-words">
                      {formattedLines.map((line, i) => (
                        <div key={i} className="min-h-[1em]">
                          {renderFormattedLine(line, i)}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[12px] font-medium text-slate-400">
                      {name.trim()
                        ? name
                        : "Write your campaign copy or pick a Meta template to preview..."}
                    </p>
                  )}

                  {footerText?.trim() && (
                    <p className="mt-1.5 text-[10.5px] italic text-slate-400">
                      {footerText}
                    </p>
                  )}

                  <div className="mt-1 text-right text-[9.5px] font-medium text-slate-400">
                    {previewTime}
                  </div>
                </div>

                {visibleActions.length > 0 && (
                  <div className="mt-1 divide-y divide-slate-100 border-t border-slate-100">
                    {visibleActions.map((act) => (
                      <div
                        key={act.id}
                        className="flex items-center justify-center gap-1.5 py-2 text-[11.5px] font-semibold text-[#2563EB]"
                      >
                        {act.type === "VISIT_WEBSITE" && (
                          <ExternalLink className="h-3.5 w-3.5" />
                        )}
                        {act.type === "CALL_PHONE" && (
                          <Phone className="h-3.5 w-3.5" />
                        )}
                        {act.type === "QUICK_REPLY" && (
                          <MessageCircle className="h-3.5 w-3.5" />
                        )}
                        <span>{act.label}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Bottom Bar + Home Indicator */}
          <div
            className={`px-2.5 pt-1.5 pb-2 ${
              isWhatsApp ? "bg-[#EFEAE2]/95" : "border-t border-slate-100 bg-white"
            }`}
          >
            {isWhatsApp && (
              <div className="flex items-center gap-1.5">
                <div className="flex flex-1 items-center justify-between rounded-full bg-white px-3 py-1.5 text-slate-400 shadow-2xs">
                  <div className="flex items-center gap-2">
                    <Smile className="h-4 w-4 text-slate-500" />
                    <span className="text-[11.5px]">Message</span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-500">
                    <Paperclip className="h-3.5 w-3.5 -rotate-45" />
                    <Camera className="h-3.5 w-3.5" />
                  </div>
                </div>
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#00A884] text-white shadow-xs">
                  <Mic className="h-4 w-4" />
                </div>
              </div>
            )}
            <div className="mx-auto mt-2 h-1 w-24 rounded-full bg-slate-900/75" />
          </div>
        </div>
      </div>
    </div>
  );
}
