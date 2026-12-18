export interface RolePalette {
  bg: string;
  spot: string;
  wall: string;
  ink: string;
  muted: string;
  jellyA: string;
  jellyB: string;
  jellyRim: string;
  darkPill: string;
  darkPillEdge: string;
  accent: string;
  wordColor: string;
}

export type RoleIconKey =
  | "megaphone"
  | "reels"
  | "ads"
  | "message"
  | "automation"
  | "leads"
  | "promotion"
  | "social"
  | "chart"
  | "pen"
  | "mail"
  | "zap"
  | "palette"
  | "globe"
  | "heart"
  | "rocket"
  | "search"
  | "pencil"
  | "question"
  | "check"
  | "crown"
  | "bot";

export interface CialoraRole {
  id: string;
  name: string;
  shortWord: string;
  article: "a" | "an";
  icon: RoleIconKey;
  summary: string;
  heroTag: string;
  palette: RolePalette;
}

export const PALETTES: Record<string, RolePalette> = {
  rose: {
    bg: "#FF9EC6",
    spot: "#D60045",
    wall: "#FFC4DC",
    ink: "#2E061B",
    muted: "#5C1637",
    jellyA: "#D60045",
    jellyB: "#800029",
    jellyRim: "#FFC2DC",
    darkPill: "#260516",
    darkPillEdge: "#510E31",
    accent: "#B0003A",
    wordColor: "rgba(255, 255, 255, 0.94)",
  },
  apricot: {
    bg: "#FFA960",
    spot: "#DF4B00",
    wall: "#FFC799",
    ink: "#300E02",
    muted: "#63240A",
    jellyA: "#D94400",
    jellyB: "#8A2400",
    jellyRim: "#FFD4B8",
    darkPill: "#240A02",
    darkPillEdge: "#4D1B07",
    accent: "#B53600",
    wordColor: "rgba(255, 255, 255, 0.94)",
  },
  sunshine: {
    bg: "#FFD64D",
    spot: "#DE8600",
    wall: "#FFE58A",
    ink: "#2B1802",
    muted: "#5E3805",
    jellyA: "#D98200",
    jellyB: "#8C4200",
    jellyRim: "#FEF08A",
    darkPill: "#221301",
    darkPillEdge: "#472905",
    accent: "#A85900",
    wordColor: "rgba(255, 255, 255, 0.95)",
  },
  lavender: {
    bg: "#C49EFF",
    spot: "#6200DE",
    wall: "#DEC8FF",
    ink: "#160A36",
    muted: "#39226E",
    jellyA: "#5A00CC",
    jellyB: "#2E0075",
    jellyRim: "#DDD6FE",
    darkPill: "#13082E",
    darkPillEdge: "#2D1563",
    accent: "#4B00AD",
    wordColor: "rgba(255, 255, 255, 0.94)",
  },
  ice: {
    bg: "#88CCFF",
    spot: "#005CE6",
    wall: "#C2E5FF",
    ink: "#061C3B",
    muted: "#193F73",
    jellyA: "#0055D6",
    jellyB: "#002680",
    jellyRim: "#BAE6FD",
    darkPill: "#051630",
    darkPillEdge: "#103263",
    accent: "#0047B3",
    wordColor: "rgba(255, 255, 255, 0.94)",
  },
  mint: {
    bg: "#6BE8C4",
    spot: "#00995E",
    wall: "#AAF5DF",
    ink: "#04291B",
    muted: "#104F37",
    jellyA: "#008C57",
    jellyB: "#004A31",
    jellyRim: "#A7F3D0",
    darkPill: "#042116",
    darkPillEdge: "#0B422E",
    accent: "#007347",
    wordColor: "rgba(255, 255, 255, 0.94)",
  },
  berry: {
    bg: "#B6EE5E",
    spot: "#2BB000",
    wall: "#D6F79D",
    ink: "#122B02",
    muted: "#2D5A0B",
    jellyA: "#2AA300",
    jellyB: "#105700",
    jellyRim: "#DCFCE7",
    darkPill: "#0E2102",
    darkPillEdge: "#204706",
    accent: "#218000",
    wordColor: "rgba(255, 255, 255, 0.94)",
  },
};

export const CIALORA_ROLES: CialoraRole[] = [
  {
    id: "campaign-planner",
    name: "Campaign",
    shortWord: "CAMPAIGN",
    article: "a",
    icon: "megaphone",
    summary:
      "As your campaign planner, it maps the omnichannel launch, aligns every channel, and tracks deliveries live.",
    heroTag: "Omnichannel Campaign Engine",
    palette: PALETTES.rose,
  },
  {
    id: "viral-reels",
    name: "Viral Reels",
    shortWord: "REELS",
    article: "a",
    icon: "reels",
    summary:
      "As your viral reels studio, it scripts hooks, prepares vertical video posts, and schedules peak posting windows.",
    heroTag: "Viral Reels Posting",
    palette: PALETTES.berry,
  },
  {
    id: "ads-runner",
    name: "Ads Run",
    shortWord: "ADS RUN",
    article: "an",
    icon: "ads",
    summary:
      "As your paid ads runner, it manages Meta and Google budgets, monitors CTR, and boosts winning creatives fast.",
    heroTag: "Paid Ads Runner · Meta & Google",
    palette: PALETTES.ice,
  },
  {
    id: "messaging-hub",
    name: "Messaging",
    shortWord: "MESSAGING",
    article: "a",
    icon: "message",
    summary:
      "As your messaging concierge, it sends bulk WhatsApp, SMS, and Email broadcasts and replies in real time.",
    heroTag: "WhatsApp · SMS · Email Broadcasts",
    palette: PALETTES.mint,
  },
  {
    id: "automation-flow",
    name: "Automation",
    shortWord: "AUTOMATE",
    article: "an",
    icon: "automation",
    summary:
      "As your automation builder, it links new leads and clicks to instant follow-up journeys around the clock.",
    heroTag: "Always-On Trigger Journeys",
    palette: PALETTES.lavender,
  },
  {
    id: "leads-crm",
    name: "Leads",
    shortWord: "LEADS",
    article: "a",
    icon: "leads",
    summary:
      "As your leads magnet, it captures global E.164 contacts, scores intent, and tracks every stage to won.",
    heroTag: "Leads Capture & Pipeline CRM",
    palette: PALETTES.apricot,
  },
  {
    id: "promotion-engine",
    name: "Promotion",
    shortWord: "PROMOTION",
    article: "a",
    icon: "promotion",
    summary:
      "As your promotion specialist, it launches festive offers, coupon drops, and high-urgency buyer nudges.",
    heroTag: "Offers & Seasonal Promotions",
    palette: PALETTES.sunshine,
  },
  {
    id: "social-posting",
    name: "Social Studio",
    shortWord: "SOCIAL",
    article: "a",
    icon: "social",
    summary:
      "As your social studio, it formats posts for Instagram, Facebook, LinkedIn, X, and YouTube on one calendar.",
    heroTag: "Multi-Network Publishing",
    palette: PALETTES.rose,
  },
  {
    id: "growth-analytics",
    name: "Analytics",
    shortWord: "ANALYTICS",
    article: "an",
    icon: "chart",
    summary:
      "As your growth analyst, it turns raw sends, clicks, and ad spend into one crisp revenue chart.",
    heroTag: "Live Telemetry & ROAS",
    palette: PALETTES.mint,
  },
  {
    id: "copywriter",
    name: "Copywriter",
    shortWord: "WRITER",
    article: "a",
    icon: "pen",
    summary:
      "As a copywriter, it crafts scroll-stopping hooks, sharpens captions, and adapts voice per channel.",
    heroTag: "AI Brand Copywriting",
    palette: PALETTES.apricot,
  },
  {
    id: "email-marketer",
    name: "Email Marketer",
    shortWord: "EMAIL",
    article: "an",
    icon: "mail",
    summary:
      "As an email marketer, it designs lifecycle drips, refines subject lines, and revives quiet subscribers.",
    heroTag: "Lifecycle Email Drips",
    palette: PALETTES.lavender,
  },
  {
    id: "sms-closer",
    name: "SMS Closer",
    shortWord: "SMS",
    article: "an",
    icon: "zap",
    summary:
      "As an SMS closer, it fires instant flash-sale alerts and confirms bookings in one tap.",
    heroTag: "Instant Mobile Nudges",
    palette: PALETTES.sunshine,
  },
  {
    id: "brand-designer",
    name: "Designer",
    shortWord: "DESIGNER",
    article: "a",
    icon: "palette",
    summary:
      "As a brand designer, it keeps campaign visuals cohesive across reels, carousels, and ad sets.",
    heroTag: "Creative Asset Direction",
    palette: PALETTES.berry,
  },
  {
    id: "global-localizer",
    name: "Global Scale",
    shortWord: "GLOBAL",
    article: "a",
    icon: "globe",
    summary:
      "As your global localizer, it formats budgets and timestamps across 11+ currencies and every timezone.",
    heroTag: "Multi-Currency Localization",
    palette: PALETTES.ice,
  },
  {
    id: "retention-care",
    name: "Retention",
    shortWord: "RETENTION",
    article: "a",
    icon: "heart",
    summary:
      "As a retention coach, it detects repeat buyers early and triggers thoughtful loyalty follow-ups.",
    heroTag: "Customer LTV Care",
    palette: PALETTES.rose,
  },
  {
    id: "growth-copilot",
    name: "Growth Rocket",
    shortWord: "GROWTH",
    article: "a",
    icon: "rocket",
    summary:
      "As your CMO copilot, it reads your live workspace metrics and launches the highest-leverage next move.",
    heroTag: "Executive AI Copilot",
    palette: PALETTES.mint,
  },
];

export function getIndefiniteArticle(phrase: string): "a" | "an" {
  const cleaned = phrase.trim().toLowerCase();
  if (!cleaned) return "a";
  if (/^(honest|hour|honor|heir|seo|sms|hr|ai|mba|sdr|roi|cmo|crm|ads|analytics|automation|email)/.test(cleaned)) {
    return "an";
  }
  return /^[aeiou]/.test(cleaned) ? "an" : "a";
}

export function createCustomRole(rawInput: string): CialoraRole {
  const cleaned = rawInput.trim().replace(/\s+/g, " ");
  const normalized = cleaned.toLowerCase();

  const existing = CIALORA_ROLES.find(
    (r) =>
      r.name.toLowerCase() === normalized ||
      r.shortWord.toLowerCase() === normalized ||
      r.id === normalized
  );
  if (existing) return existing;

  // Smart keyword icon matching for Cielora workflows
  let icon: RoleIconKey | null = null;
  if (/reel|video|short|tiktok|clip|story/.test(normalized)) icon = "reels";
  else if (/ad|meta|google|roas|cpc|boost/.test(normalized)) icon = "ads";
  else if (/promo|offer|sale|discount|deal|launch/.test(normalized)) icon = "promotion";
  else if (/lead|crm|client|buyer|prospect|contact/.test(normalized)) icon = "leads";
  else if (/auto|flow|trigger|journey|bot|workflow/.test(normalized)) icon = "automation";
  else if (/msg|message|whatsapp|chat|reply|broadcast/.test(normalized)) icon = "message";
  else if (/campaign|push|blast/.test(normalized)) icon = "megaphone";
  else if (/social|insta|post|content|calendar/.test(normalized)) icon = "social";
  else if (/mail|newsletter/.test(normalized)) icon = "mail";
  else if (/sms|text|alert/.test(normalized)) icon = "zap";
  else if (/chart|report|data|metric|analyst/.test(normalized)) icon = "chart";
  else if (/write|copy|script|caption|blog/.test(normalized)) icon = "pen";
  else if (/design|brand|creative|art/.test(normalized)) icon = "palette";
  else if (/global|world|country|currency/.test(normalized)) icon = "globe";
  else if (/rocket|founder|growth|scale|cmo/.test(normalized)) icon = "rocket";

  const titleCase = cleaned
    .split(" ")
    .map((part) => (part.length ? part[0].toUpperCase() + part.slice(1) : ""))
    .join(" ");

  const paletteKeys = Object.keys(PALETTES);
  let hash = 0;
  for (let i = 0; i < normalized.length; i++) {
    hash = (hash * 31 + normalized.charCodeAt(i)) >>> 0;
  }
  const palette = PALETTES[paletteKeys[hash % paletteKeys.length]];
  const iconChoices: RoleIconKey[] = [
    "rocket",
    "megaphone",
    "reels",
    "ads",
    "message",
    "automation",
    "leads",
    "promotion",
  ];
  const finalIcon = icon ?? iconChoices[hash % iconChoices.length];
  const article = getIndefiniteArticle(titleCase);
  const shortWord =
    titleCase.length <= 12
      ? titleCase.toUpperCase()
      : titleCase.split(" ")[0].toUpperCase();

  return {
    id: `custom-${hash}`,
    name: titleCase,
    shortWord,
    article,
    icon: finalIcon,
    summary: `As ${article} ${titleCase.toLowerCase()}, Cielora adapts its sculpted workflows, messaging channels, and live analytics to execute the job end-to-end.`,
    heroTag: `Custom ${titleCase} Mode`,
    palette,
  };
}

export interface DayChapter {
  id: string;
  time: string;
  timeWord: string;
  prompt: string;
  heading: string;
  detail: string;
  outcome: string;
  roleWord: string;
  icon: RoleIconKey;
  align: "left" | "right";
  palette: RolePalette;
}

export const DAY_CHAPTERS: DayChapter[] = [
  {
    id: "day-1",
    time: "9:00 AM · Campaign & Promotion",
    timeWord: "9 am",
    prompt: "Launch our weekend promotion across reels and WhatsApp.",
    heading: "It turns into a campaign & promo lead.",
    detail:
      "It pairs a festive offer broadcast with an Instagram viral reel hook, schedules peak timezone delivery, and drafts every caption.",
    outcome: "You get one synchronized launch ready in seconds.",
    roleWord: "PROMOTION",
    icon: "promotion",
    align: "left",
    palette: PALETTES.apricot,
  },
  {
    id: "day-2",
    time: "12:00 PM · Ads Run & ROAS",
    timeWord: "12 pm",
    prompt: "Are our Meta and Google ads actually beating yesterday's ROAS?",
    heading: "It turns into an ads runner.",
    detail:
      "It audits impressions, clicks, and conversions across ad sets, flags fatigued creatives, and shows exactly where budget converts.",
    outcome: "You get one clear scaling move before lunch.",
    roleWord: "ADS RUN",
    icon: "ads",
    align: "right",
    palette: PALETTES.berry,
  },
  {
    id: "day-3",
    time: "3:00 PM · Messaging & Leads",
    timeWord: "3 pm",
    prompt: "Reels went viral—40 DMs and WhatsApp inquiries just landed.",
    heading: "It turns into a messaging & leads magnet.",
    detail:
      "It answers sizing and pricing questions naturally on WhatsApp, captures E.164 phone numbers into Leads CRM, and tags hot buyers.",
    outcome: "You review ready-to-close buyers instead of forty unread chats.",
    roleWord: "MESSAGING",
    icon: "message",
    align: "left",
    palette: PALETTES.ice,
  },
  {
    id: "day-4",
    time: "7:00 PM · Automation & Analytics",
    timeWord: "7 pm",
    prompt: "Follow up with everyone who clicked and wrap today's revenue.",
    heading: "It turns into automation & analytics.",
    detail:
      "It triggers automated SMS and email nudges for warm clicks and rolls up attributed revenue in your workspace currency.",
    outcome: "You get automated follow-ups running overnight and one crisp report.",
    roleWord: "AUTOMATION",
    icon: "globe",
    align: "right",
    palette: PALETTES.sunshine,
  },
];

export interface MitosisSpecialist {
  id: string;
  label: string;
  role: string;
  icon: RoleIconKey;
  colorA: string;
  colorB: string;
  angle: number;
}

export const MITOSIS_SPECIALISTS: MitosisSpecialist[] = [
  {
    id: "spec-creative",
    label: "Creative",
    role: "designs visual posts & reels",
    icon: "pen",
    colorA: "#6600CC",
    colorB: "#330075",
    angle: -135,
  },
  {
    id: "spec-copy",
    label: "Copywriter",
    role: "writes offers & hooks",
    icon: "pencil",
    colorA: "#D97700",
    colorB: "#8C3B00",
    angle: -45,
  },
  {
    id: "spec-auto",
    label: "Automation",
    role: "runs leads & triggers",
    icon: "automation",
    colorA: "#2AA300",
    colorB: "#105700",
    angle: 135,
  },
  {
    id: "spec-campaign",
    label: "Marketer",
    role: "launches ads & WhatsApp",
    icon: "megaphone",
    colorA: "#D60045",
    colorB: "#800029",
    angle: 45,
  },
];

export interface BossActionItem {
  id: string;
  question: string;
  yesLabel: string;
  noLabel: string;
  approvedReply: string;
  heldReply: string;
}

export const BOSS_ACTIONS: BossActionItem[] = [
  {
    id: "whatsapp-broadcast",
    question:
      "The promo WhatsApp blast is ready for 1,240 opted-in leads. Shall I send it?",
    yesLabel: "Yes, send it",
    noLabel: "Not yet",
    approvedReply:
      "Sent! Live delivery and click telemetry are streaming into your Campaigns dashboard.",
    heldReply:
      "Okay. It stays safely queued as a draft in your isolated workspace.",
  },
  {
    id: "meta-budget",
    question:
      "Viral Reel Ad #2 is hitting 4.6x ROAS. Shift +$150 daily budget into Ads Run?",
    yesLabel: "Yes, boost it",
    noLabel: "Hold for review",
    approvedReply:
      "Updated. Your Ads Manager guardrails logged the budget shift in Audit Logs.",
    heldReply:
      "Held. Your ad spend stays untouched until you say the word.",
  },
  {
    id: "crm-automation",
    question:
      "184 new leads entered from today's Viral Reels. Trigger the WhatsApp automation flow?",
    yesLabel: "Yes, run flow",
    noLabel: "Not yet",
    approvedReply:
      "Running! Every reply logs cleanly back to its lead card in your CRM.",
    heldReply:
      "Paused. Leads stay tagged in your CRM waiting for your go-ahead.",
  },
];

export const BOSS_PRINCIPLES = [
  {
    title: "It asks before sending or spending.",
    body: "Every bulk WhatsApp blast, ad budget increase, or automation trigger waits for your yes.",
    colorA: "#8B5CF6",
    colorB: "#EC4899",
  },
  {
    title: "It shows real workspace telemetry.",
    body: "Every recommendation reads your live campaigns, reels, leads, and ad spend—never guessed numbers.",
    colorA: "#0EA5E9",
    colorB: "#6366F1",
  },
  {
    title: "Strict user-wise isolation.",
    body: "Your leads, broadcasts, and integration tokens stay locked inside an AES-256-GCM encrypted boundary.",
    colorA: "#10B981",
    colorB: "#06B6D4",
  },
  {
    title: "Zero dummy data. Ever.",
    body: "Start clean at zero, connect WhatsApp or Meta Ads when ready, and clear or export records anytime.",
    colorA: "#F59E0B",
    colorB: "#F97316",
  },
];

export interface FaqItem {
  q: string;
  a: string;
}

export const CIALORA_FAQS: FaqItem[] = [
  {
    q: "Can I use Cielora today?",
    a: "Yes. Cielora AI is a complete, login-gated omnichannel marketing suite right inside this app. Click Get Cielora to create an isolated workspace for Campaigns, Viral Reels, Paid Ads, Bulk Messaging, Leads CRM, and Automation.",
  },
  {
    q: "Why is Cielora made of living jelly?",
    a: "Jelly can stretch into any shape—megaphone, reel frame, ad target, lead magnet, chat bubble—while staying one unified intelligence. One workspace replaces six fragmented tools.",
  },
  {
    q: "How does multi-agent splitting map to real marketing work?",
    a: "When you plan a promotion in Cielora, one workspace coordinates Viral Reels scheduling, Paid Ads telemetry, Bulk WhatsApp/SMS/Email broadcasts, Leads CRM capture, and Automation journeys in parallel.",
  },
  {
    q: "What can I do with the jelly right here on the page?",
    a: "Press and pull outward hard on the hero jelly to extract up to 6 floating specialist pieces—drag any piece back into the center or hit Merge to re-absorb them, or type any job like 'viral reels' or 'ads run' and click Swap!",
  },
  {
    q: "Does Cielora work globally for different currencies and timezones?",
    a: "Yes. Cielora formats budgets, revenue, and reports across USD, EUR, GBP, INR, AED, SGD, AUD, CAD, JPY, CHF, and BRL, converts UTC timestamps to your local timezone, and validates global E.164 phone numbers.",
  },
  {
    q: "How is my workspace data kept private?",
    a: "Every record is scoped server-side by authenticated userId sessions, passwords use scrypt hashing, and third-party provider secrets (WhatsApp, Meta, Google, SMTP, Twilio) are encrypted at rest with AES-256-GCM.",
  },
];

export interface ModuleLandingCard {
  slug: string;
  title: string;
  badge: string;
  headline: string;
  description: string;
  highlights: string[];
  appRoute: string;
  icon: RoleIconKey;
  palette: RolePalette;
  previewMetrics: { label: string; value: string }[];
}

export const SUITE_MODULES: ModuleLandingCard[] = [
  {
    slug: "campaigns",
    title: "Campaigns & Promotions",
    badge: "OMNICHANNEL HUB",
    headline: "Plan launches and seasonal promotions from one canvas.",
    description:
      "Coordinate WhatsApp, Meta Ads, Google Ads, Email, and SMS campaigns with daily atomic telemetry and instant lifecycle controls.",
    highlights: [
      "Draft, Schedule, Active, Paused & Completed lifecycles",
      "Real-time daily delivery, click, lead & revenue tracking",
      "Direct linkage to promotions, broadcasts, and CRM leads",
    ],
    appRoute: "/campaigns",
    icon: "megaphone",
    palette: PALETTES.rose,
    previewMetrics: [
      { label: "Channels", value: "8 Unified" },
      { label: "Telemetry", value: "Daily Atomic" },
      { label: "Isolation", value: "100% Scoped" },
    ],
  },
  {
    slug: "viral-reels",
    title: "Viral Reels & Social Posting",
    badge: "CONTENT ENGINE",
    headline: "Script, schedule, and publish viral reels across 5 social feeds.",
    description:
      "Manage Instagram Reels, Facebook, LinkedIn, X, and YouTube posts in Studio List or visual Calendar Schedule mode.",
    highlights: [
      "Multi-network content studio & visual posting calendar",
      "Track Likes, Comments, Shares, and Reach per reel/post",
      "AI caption & hook variations tuned for viral momentum",
    ],
    appRoute: "/social",
    icon: "reels",
    palette: PALETTES.berry,
    previewMetrics: [
      { label: "Platforms", value: "5 Social Feeds" },
      { label: "Views", value: "Studio & Cal" },
      { label: "AI Drafts", value: "Viral Hooks" },
    ],
  },
  {
    slug: "ads-run",
    title: "Paid Ads Run & ROAS",
    badge: "PERFORMANCE MEDIA",
    headline: "Run and monitor Meta, Google, LinkedIn, and TikTok ads in one view.",
    description:
      "Track daily budgets, spend in your workspace currency, impressions, clicks, conversions, CTR, CPC, and server-computed ROAS.",
    highlights: [
      "Cross-network ROAS, CTR, and CPC diagnostics",
      "Native multi-currency reporting (USD, EUR, INR, AED…)",
      "Fast pause/resume controls for ad sets",
    ],
    appRoute: "/ads",
    icon: "ads",
    palette: PALETTES.ice,
    previewMetrics: [
      { label: "Networks", value: "Meta · Google+" },
      { label: "Currencies", value: "11 ISO-4217" },
      { label: "ROAS Engine", value: "Server Computed" },
    ],
  },
  {
    slug: "messaging",
    title: "Bulk Messaging & WhatsApp AI",
    badge: "CONVERSATIONAL",
    headline: "Send WhatsApp, SMS, and Email blasts with instant AI replies.",
    description:
      "Link WhatsApp via QR or Cloud API alongside SMS and Email broadcasts—with smart AI auto-replies that qualify leads in seconds.",
    highlights: [
      "WhatsApp QR linking & Cloud API webhook support",
      "AI reply engine with preview sandbox & custom tone",
      "Targeted broadcasts by lead stage or custom audience",
    ],
    appRoute: "/messaging",
    icon: "message",
    palette: PALETTES.mint,
    previewMetrics: [
      { label: "Channels", value: "WA · SMS · Mail" },
      { label: "Phone Std", value: "Global E.164" },
      { label: "Reply Latency", value: "Sub-second" },
    ],
  },
  {
    slug: "leads-crm",
    title: "Leads CRM & Exports",
    badge: "PIPELINE CLARITY",
    headline: "Capture high-intent leads from reels, ads, and WhatsApp chats.",
    description:
      "Organize leads with E.164 international phone validation, move them cleanly from New to Won, and export sanitized CSV reports.",
    highlights: [
      "6 pipeline stages from New through Proposal to Won",
      "Estimated deal value tracked in integer minor units",
      "CSV formula-injection protection on every export",
    ],
    appRoute: "/leads",
    icon: "leads",
    palette: PALETTES.apricot,
    previewMetrics: [
      { label: "Stages", value: "6 Clear Steps" },
      { label: "Exports", value: "CSV Sanitized" },
      { label: "Search", value: "Instant Global" },
    ],
  },
  {
    slug: "automation",
    title: "Marketing Automation Flows",
    badge: "ALWAYS-ON FLOWS",
    headline: "Trigger reels, WhatsApp replies, and email drips automatically.",
    description:
      "Connect live triggers—new leads, post schedules, campaign clicks, or stage changes—to automated actions while you sleep.",
    highlights: [
      "Visual pipeline builder for scheduled posts & lead flows",
      "Dry-run test execution & run-count diagnostics",
      "Instant pause/activate switches with audit safety",
    ],
    appRoute: "/automation",
    icon: "automation",
    palette: PALETTES.lavender,
    previewMetrics: [
      { label: "Triggers", value: "4 Core Events" },
      { label: "Actions", value: "WA · Mail · Post" },
      { label: "Control", value: "Instant Pause" },
    ],
  },
];

export interface UseCasePlaybook {
  id: string;
  persona: string;
  tag: string;
  headline: string;
  summary: string;
  splitSquad: string[];
  workflow: { step: string; detail: string }[];
  palette: RolePalette;
  icon: RoleIconKey;
}

export const USE_CASE_PLAYBOOKS: UseCasePlaybook[] = [
  {
    id: "d2c-retail",
    persona: "D2C & Retail Drops",
    tag: "PROMOTIONS & VIRAL REELS",
    headline: "Turn viral reels and festive promos into WhatsApp sellouts.",
    summary:
      "Launch coordinated drops across Meta Ads, Instagram Viral Reels, and opted-in WhatsApp broadcasts—while Cielora qualifies buyer inquiries automatically.",
    splitSquad: ["Viral Reels", "Promotion Lead", "Ads Runner", "WhatsApp Closer"],
    workflow: [
      { step: "1. Brief Cielora", detail: "Name the promotion, offer, and drop window." },
      { step: "2. Squad Splits", detail: "Builds reel posts, ad creatives, and WhatsApp templates." },
      { step: "3. Captures Leads", detail: "Saves warm WhatsApp and DM buyers into Leads CRM." },
      { step: "4. Measures ROAS", detail: "Tracks conversions and revenue in one live view." },
    ],
    palette: PALETTES.rose,
    icon: "promotion",
  },
  {
    id: "global-saas",
    persona: "Global SaaS Growth",
    tag: "ADS RUN & AUTOMATION",
    headline: "Run search ads, email drips, and pipeline analytics worldwide.",
    summary:
      "Track Google & Meta Ads spend, automate trial follow-ups, and measure pipeline in USD, EUR, GBP, or JPY with timezone-accurate timestamps.",
    splitSquad: ["Ads Runner", "Automation Flow", "Email Marketer", "Analytics"],
    workflow: [
      { step: "1. Set Currency & TZ", detail: "Pick reporting currency and IANA timezone once." },
      { step: "2. Run Paid Ads", detail: "Track impressions, CTR, CPC, and ROAS dynamically." },
      { step: "3. Automate Drips", detail: "Trigger onboarding messages when leads qualify." },
      { step: "4. Export Reports", detail: "Download clean CSV or JSON executive summaries." },
    ],
    palette: PALETTES.ice,
    icon: "ads",
  },
  {
    id: "agencies",
    persona: "Marketing Agencies",
    tag: "ZERO LEAKAGE ISOLATION",
    headline: "Strict workspace isolation and encrypted provider vaults.",
    summary:
      "Operate cleanly with zero fabricated demo numbers, AES-256-GCM encrypted API secrets, audit logs, and exportable client performance reports.",
    splitSquad: ["Campaigns", "Viral Reels", "Paid Ads", "Leads CRM"],
    workflow: [
      { step: "1. Isolated Workspace", detail: "Every query enforces server-side userId ownership." },
      { step: "2. Vault Integrations", detail: "Encrypt WhatsApp, Meta, Google, and SMTP secrets." },
      { step: "3. Execute & Monitor", detail: "Schedule social reels, ads, and broadcasts together." },
      { step: "4. Client Reporting", detail: "Export formula-safe CSV performance sheets." },
    ],
    palette: PALETTES.lavender,
    icon: "automation",
  },
  {
    id: "local-smb",
    persona: "Founders & Creators",
    tag: "SOLO OPERATOR SUPERPOWER",
    headline: "One AI agent that runs your reels, ads, messaging, and leads.",
    summary:
      "Skip juggling six tools. Let Cielora schedule viral reels, answer customer WhatsApp messages, and nurture every lead from inquiry to repeat order.",
    splitSquad: ["Viral Reels", "Messaging AI", "Leads Magnet", "Promotion"],
    workflow: [
      { step: "1. Link WhatsApp", detail: "Connect securely via QR or Cloud API in minutes." },
      { step: "2. Schedule Reels", detail: "Queue weekly posts in Studio or Calendar mode." },
      { step: "3. Log Every Lead", detail: "Capture international E.164 contacts cleanly." },
      { step: "4. Stay the Boss", detail: "Approve blasts and ad budget shifts with one click." },
    ],
    palette: PALETTES.mint,
    icon: "reels",
  },
];

export interface PricingTier {
  id: string;
  name: string;
  badge: string;
  monthlyUsd: number;
  annualUsd: number;
  description: string;
  cta: string;
  highlighted?: boolean;
  palette: RolePalette;
  features: string[];
}

export const PRICING_TIERS: PricingTier[] = [
  {
    id: "starter",
    name: "Starter Jelly",
    badge: "SOLO FOUNDERS",
    monthlyUsd: 0,
    annualUsd: 0,
    description:
      "Launch an isolated workspace with clean zero-dummy telemetry, Campaigns, Viral Reels Calendar, and Leads CRM.",
    cta: "Start Free Workspace",
    palette: PALETTES.ice,
    features: [
      "Strictly isolated personal workspace",
      "Campaigns, Leads CRM & Social Reels Calendar",
      "Global currency & timezone localization",
      "Sanitized CSV & JSON exports",
    ],
  },
  {
    id: "growth-pro",
    name: "Growth Pro",
    badge: "MOST POPULAR",
    monthlyUsd: 49,
    annualUsd: 39,
    description:
      "Unlock the full multi-agent split squad: WhatsApp AI replies, Marketing Automation, Ads Run ROAS tracking, and Cielora AI Copilot.",
    cta: "Launch Growth Pro",
    highlighted: true,
    palette: PALETTES.rose,
    features: [
      "Everything in Starter, unlimited campaigns",
      "WhatsApp QR + Cloud API AI Auto-Replies",
      "Bulk WhatsApp, SMS & Email broadcasts",
      "Automation Flows & Viral Reels scheduling",
      "AES-256-GCM encrypted integration vault",
    ],
  },
  {
    id: "global-scale",
    name: "Global Scale",
    badge: "HIGH-VOLUME BRANDS",
    monthlyUsd: 149,
    annualUsd: 119,
    description:
      "For high-velocity global marketing teams running multi-region Meta/Google ads, high-throughput messaging, and executive reporting.",
    cta: "Scale Globally",
    palette: PALETTES.lavender,
    features: [
      "Priority AI strategy & high-throughput queues",
      "All 11 global currencies & multi-region analytics",
      "Full session & security audit log visibility",
      "Dedicated onboarding & custom webhook routing",
    ],
  },
];
