import type { SerializedWhatsAppLinkSession } from "@/lib/whatsapp-link";

export type AutomationTab = "overview" | "scheduler" | "whatsapp" | "workflows";
export type WhatsAppSubStep = "connect" | "chats" | "configure" | "train" | "logs";

export interface WorkflowItem {
  id: string;
  name: string;
  description: string | null;
  triggerType: string;
  actionChannel: string;
  actionTemplate: string;
  isActive: boolean;
  executionCount: number;
  lastExecutedAt: string | null;
  createdAt: string;
}

export type SocialPostType = "POST" | "REEL" | "CAROUSEL" | "STORY";

export interface SocialMetaOptions {
  hashtags?: string[];
  hashtagPlacement?: "CAPTION" | "FIRST_COMMENT";
  firstComment?: string;
  shareToFeed?: boolean;
  coverUrl?: string;
  altText?: string;
  locationName?: string;
  locationId?: string;
  linkUrl?: string;
  collaborators?: string[];
  audioName?: string;
  audioArtist?: string;
  audioUrl?: string;
  audioId?: string;
  audioVolume?: number;
  videoVolume?: number;
  audioStartSec?: number;
  carouselUrls?: string[];
  userTags?: string[];
}

export interface SocialPostItem {
  id: string;
  platform: string;
  postType?: SocialPostType | string;
  mediaType?: "NONE" | "IMAGE" | "VIDEO" | string;
  title: string;
  content: string;
  mediaUrl: string | null;
  metaOptionsJson?: string | null;
  status: string;
  externalPostId?: string | null;
  containerId?: string | null;
  lastError?: string | null;
  scheduledAt: string | null;
  publishedAt: string | null;
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  reachCount: number;
  createdAt: string;
}

export interface IntegrationBrief {
  provider: string;
  name?: string;
  status: string;
  displayName: string;
}

export interface AiReplySettings {
  enabled: boolean;
  mode: "REVIEW" | "AUTO";
  confidenceThreshold: number;
  businessDescription: string;
  tone: "FRIENDLY" | "PROFESSIONAL" | "CASUAL" | "CONCISE";
  instructions: string;
  handoffKeywords: string[];
  handoffMessage: string;
}

export type RuleMediaType = "NONE" | "IMAGE" | "LOCATION" | "VOICE";

export interface AiReplyChannelSummary {
  channelKey: string;
  channelType: "CLOUD_API" | "QR_DEVICE";
  id: string;
  label: string;
  phoneLabel: string | null;
  isDefault: boolean;
  useWorkspaceDefault: boolean;
  enabled: boolean;
  mode: string;
  ruleCount: number;
  exampleCount: number;
}

export interface AiReplyRule {
  id?: string;
  channelKey?: string | null;
  title: string;
  terms: string[];
  replyText: string;
  mediaType?: RuleMediaType;
  mediaUrl?: string | null;
  mediaMimeType?: string | null;
  locationLat?: number | null;
  locationLng?: number | null;
  locationName?: string | null;
  locationAddress?: string | null;
  priority: number;
  isActive: boolean;
}

export interface AiReplyExample {
  id?: string;
  channelKey?: string | null;
  customerMessage: string;
  approvedReply: string;
  isActive: boolean;
}

export interface AiReplyEvent {
  id: string;
  phoneNumberId?: string;
  channelKey?: string;
  channelLabel?: string;
  contactWaId: string;
  customerMessage: string;
  suggestedReply: string | null;
  sentReply: string | null;
  source: string;
  status: string;
  confidence: number | null;
  errorCode: string | null;
  createdAt: string;
}

export interface AiStudioState {
  selectedChannelKey?: string;
  useWorkspaceDefault?: boolean;
  channels?: AiReplyChannelSummary[];
  settings: AiReplySettings;
  workspaceDefaultSettings?: AiReplySettings;
  rules: AiReplyRule[];
  sharedRules?: AiReplyRule[];
  examples: AiReplyExample[];
  sharedExamples?: AiReplyExample[];
  events: AiReplyEvent[];
  connection: { displayName: string; providerAccountId: string | null } | null;
  linkSession: SerializedWhatsAppLinkSession | null;
  linkSessions?: SerializedWhatsAppLinkSession[];
  maxLinkedDevices?: number;
  capabilities: {
    webhookConfigured: boolean;
    aiServiceConfigured: boolean;
    bridgeConfigured?: boolean;
    qrSupported?: boolean;
  };
}

export const DEFAULT_AI_SETTINGS: AiReplySettings = {
  enabled: false,
  mode: "REVIEW",
  confidenceThreshold: 0.78,
  businessDescription: "",
  tone: "FRIENDLY",
  instructions: "",
  handoffKeywords: ["human", "agent", "complaint", "refund"],
  handoffMessage: "I’m bringing a team member into this conversation.",
};
