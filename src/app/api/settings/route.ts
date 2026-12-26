import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import { isAiReplySchemaReady, prisma } from "@/lib/db";
import { GAMIFICATION_CAMPAIGN_TYPE } from "@/lib/gamification-shared";
import { getOtpSenderConfig } from "@/lib/loyalty";
import { apiOk } from "@/lib/security";
import { isBridgeConfigured, isQrLinkingSupported } from "@/lib/whatsapp-link";

export async function GET(request: NextRequest) {
  return withProtectedRoute(request, async ({ user, sessionId }) => {
    const aiReady = isAiReplySchemaReady();

    const [
      userMeta,
      campaignsCount,
      gamificationCount,
      leadsCount,
      socialPostsCount,
      broadcastsCount,
      loyaltyProgramsCount,
      loyaltyMembersCount,
      workflowsCount,
      activeWorkflowsCount,
      billingDocsCount,
      connectedIntegrationsCount,
      linkedDevicesCount,
      unreadNotificationsCount,
      walletAccount,
      activeSessionsCount,
      aiSettings,
      aiRulesCount,
      aiExamplesCount,
      whatsappCloudConn,
    ] = await Promise.all([
      prisma.user.findUnique({
        where: { id: user.id },
        select: {
          googleId: true,
          updatedAt: true,
        },
      }),
      prisma.campaign.count({ where: { userId: user.id } }),
      prisma.campaign.count({
        where: { userId: user.id, type: GAMIFICATION_CAMPAIGN_TYPE },
      }),
      prisma.lead.count({ where: { userId: user.id } }),
      prisma.socialPost.count({ where: { userId: user.id } }),
      prisma.bulkMessage.count({ where: { userId: user.id } }),
      prisma.loyaltyProgram.count({ where: { userId: user.id } }),
      prisma.customerLoyalty.count({ where: { userId: user.id } }),
      prisma.automationWorkflow.count({ where: { userId: user.id } }),
      prisma.automationWorkflow.count({ where: { userId: user.id, isActive: true } }),
      prisma.billingDocument.count({ where: { userId: user.id } }),
      prisma.integrationConnection.count({
        where: { userId: user.id, status: "CONNECTED" },
      }),
      prisma.whatsAppLinkSession.count({
        where: { userId: user.id, status: "CONNECTED", revokedAt: null },
      }),
      prisma.notification.count({ where: { userId: user.id, isRead: false } }),
      prisma.walletAccount.findUnique({
        where: { userId: user.id },
        select: {
          currency: true,
          balanceCents: true,
          reservedCents: true,
          totalToppedUpCents: true,
          totalSpentCents: true,
        },
      }),
      prisma.session.count({
        where: {
          userId: user.id,
          revokedAt: null,
          expiresAt: { gt: new Date() },
        },
      }),
      aiReady
        ? prisma.aiReplySettings.findUnique({
            where: { userId: user.id },
            select: {
              enabled: true,
              mode: true,
              tone: true,
              confidenceThreshold: true,
              updatedAt: true,
            },
          })
        : Promise.resolve(null),
      aiReady
        ? prisma.aiReplyRule.count({ where: { userId: user.id, isActive: true } })
        : Promise.resolve(0),
      aiReady
        ? prisma.aiReplyExample.count({ where: { userId: user.id, isActive: true } })
        : Promise.resolve(0),
      prisma.integrationConnection.findFirst({
        where: { userId: user.id, provider: "WHATSAPP_CLOUD", status: "CONNECTED" },
        select: { displayName: true, providerAccountId: true, lastSyncedAt: true },
      }),
    ]);

    const otpCfg = getOtpSenderConfig();

    return apiOk({
      user,
      currentSessionId: sessionId,
      accountMeta: {
        googleConnected: Boolean(userMeta?.googleId),
        updatedAt: userMeta?.updatedAt?.toISOString() ?? null,
      },
      usage: {
        campaigns: campaignsCount,
        gamificationGames: gamificationCount,
        leads: leadsCount,
        socialPosts: socialPostsCount,
        broadcasts: broadcastsCount,
        loyaltyPrograms: loyaltyProgramsCount,
        loyaltyMembers: loyaltyMembersCount,
        workflows: workflowsCount,
        activeWorkflows: activeWorkflowsCount,
        billingDocuments: billingDocsCount,
        connectedIntegrations: connectedIntegrationsCount,
        linkedWhatsAppDevices: linkedDevicesCount,
        activeSessions: activeSessionsCount,
        unreadNotifications: unreadNotificationsCount,
      },
      wallet: walletAccount ?? {
        currency: user.currency,
        balanceCents: 0,
        reservedCents: 0,
        totalToppedUpCents: 0,
        totalSpentCents: 0,
      },
      channels: {
        whatsappCloudConnected: Boolean(whatsappCloudConn),
        whatsappCloudDisplayName: whatsappCloudConn?.displayName ?? null,
        whatsappCloudPhoneId: whatsappCloudConn?.providerAccountId ?? null,
        linkedWhatsAppDevices: linkedDevicesCount,
        otpSender: {
          phoneNumberId: otpCfg.phoneNumberId,
          wabaId: otpCfg.wabaId,
          tokenConfigured: Boolean(otpCfg.accessToken),
          templateName: otpCfg.templateName,
          templateLanguage: otpCfg.templateLanguage,
        },
        aiReply: {
          ready: aiReady,
          enabled: aiSettings?.enabled ?? false,
          mode: aiSettings?.mode ?? "REVIEW",
          tone: aiSettings?.tone ?? "FRIENDLY",
          confidenceThreshold: aiSettings?.confidenceThreshold ?? 0.78,
          activeRules: aiRulesCount,
          activeExamples: aiExamplesCount,
          geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
          webhookConfigured: Boolean(
            process.env.META_APP_SECRET?.trim() &&
              process.env.META_WEBHOOK_VERIFY_TOKEN?.trim()
          ),
          bridgeConfigured: isBridgeConfigured(),
          qrSupported: isQrLinkingSupported(),
        },
      },
    });
  });
}
