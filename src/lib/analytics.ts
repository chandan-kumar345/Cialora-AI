import { prisma } from "@/lib/db";
import {
  GAMIFICATION_CAMPAIGN_TYPE,
  GAMIFICATION_SPIN_ACTION,
  decodeSpinConfig,
  type SpinEntryRecord,
} from "@/lib/gamification-shared";
import { roundCashback } from "@/lib/loyalty-shared";

export type AnalyticsRange = "7d" | "30d" | "90d" | "1y";

export function parseRangeDays(raw: string | null | undefined): {
  range: AnalyticsRange;
  days: number;
} {
  switch (raw) {
    case "7d":
      return { range: "7d", days: 7 };
    case "90d":
      return { range: "90d", days: 90 };
    case "1y":
      return { range: "1y", days: 365 };
    case "30d":
    default:
      return { range: "30d", days: 30 };
  }
}

export function utcMidnight(date = new Date()): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  );
}

function addUtcDays(date: Date, days: number): Date {
  const d = new Date(date.getTime());
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

function toIsoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function calcGrowthPct(current: number, previous: number): number | null {
  if (previous <= 0) {
    return current > 0 ? 100 : null;
  }
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

export async function getPerformanceAnalytics(
  userId: string,
  rawRange?: string | null
) {
  const { range, days } = parseRangeDays(rawRange);
  const todayUtc = utcMidnight(new Date());
  const currentStart = addUtcDays(todayUtc, -(days - 1));
  const previousStart = addUtcDays(currentStart, -days);

  const rows = await prisma.campaignMetricDaily.findMany({
    where: {
      userId,
      date: {
        gte: previousStart,
        lte: todayUtc,
      },
    },
    orderBy: { date: "asc" },
  });

  const currentByDay = new Map<
    string,
    { sent: number; delivered: number; clicks: number; leads: number; revenueCents: number }
  >();

  let curSent = 0;
  let curDelivered = 0;
  let curClicks = 0;
  let curLeads = 0;
  let curRevenueCents = 0;

  let prevSent = 0;
  let prevClicks = 0;
  let prevLeads = 0;
  let prevRevenueCents = 0;

  for (const row of rows) {
    if (row.date >= currentStart) {
      curSent += row.sentCount;
      curDelivered += row.deliveredCount;
      curClicks += row.clickCount;
      curLeads += row.leadCount;
      curRevenueCents += row.revenueCents;

      const key = toIsoDay(row.date);
      const prev = currentByDay.get(key) ?? {
        sent: 0,
        delivered: 0,
        clicks: 0,
        leads: 0,
        revenueCents: 0,
      };
      prev.sent += row.sentCount;
      prev.delivered += row.deliveredCount;
      prev.clicks += row.clickCount;
      prev.leads += row.leadCount;
      prev.revenueCents += row.revenueCents;
      currentByDay.set(key, prev);
    } else {
      prevSent += row.sentCount;
      prevClicks += row.clickCount;
      prevLeads += row.leadCount;
      prevRevenueCents += row.revenueCents;
    }
  }

  const series: Array<{
    date: string;
    sent: number;
    delivered: number;
    clicks: number;
    leads: number;
    revenueCents: number;
  }> = [];

  for (let i = 0; i < days; i++) {
    const day = addUtcDays(currentStart, i);
    const key = toIsoDay(day);
    const bucket = currentByDay.get(key);
    series.push({
      date: key,
      sent: bucket?.sent ?? 0,
      delivered: bucket?.delivered ?? 0,
      clicks: bucket?.clicks ?? 0,
      leads: bucket?.leads ?? 0,
      revenueCents: bucket?.revenueCents ?? 0,
    });
  }

  const deliveryRate =
    curSent > 0 ? Math.round((curDelivered / curSent) * 1000) / 10 : 0;

  return {
    range,
    days,
    hasData:
      curSent > 0 || curDelivered > 0 || curClicks > 0 || curLeads > 0 || curRevenueCents > 0,
    totals: {
      sent: curSent,
      delivered: curDelivered,
      deliveryRate,
      clicks: curClicks,
      leads: curLeads,
      revenueCents: curRevenueCents,
    },
    deltas: {
      sentPct: calcGrowthPct(curSent, prevSent),
      clicksPct: calcGrowthPct(curClicks, prevClicks),
      leadsPct: calcGrowthPct(curLeads, prevLeads),
      revenuePct: calcGrowthPct(curRevenueCents, prevRevenueCents),
    },
    series,
  };
}

export async function getCampaignOverview(userId: string) {
  const grouped = await prisma.campaign.groupBy({
    by: ["status"],
    where: { userId },
    _count: { _all: true },
  });

  const counts = {
    total: 0,
    active: 0,
    scheduled: 0,
    completed: 0,
    drafts: 0,
    paused: 0,
  };

  for (const item of grouped) {
    const c = item._count._all;
    counts.total += c;
    switch (item.status) {
      case "ACTIVE":
        counts.active += c;
        break;
      case "SCHEDULED":
        counts.scheduled += c;
        break;
      case "COMPLETED":
        counts.completed += c;
        break;
      case "PAUSED":
        counts.paused += c;
        break;
      case "DRAFT":
      default:
        counts.drafts += c;
        break;
    }
  }

  return counts;
}

export async function getWorkspaceReport(
  userId: string,
  rawRange?: string | null
) {
  const { days } = parseRangeDays(rawRange);
  const sinceDate = addUtcDays(utcMidnight(new Date()), -(days - 1));

  const [
    performance,
    overview,
    campaigns,
    adCampaigns,
    leads,
    socialPosts,
    bulkMessages,
    spinLogs,
    loyaltyPrograms,
    loyaltyCustomers,
    loyaltyTxs,
    billingDocs,
    walletAccount,
    walletTxs,
    workflows,
    aiReplyEvents,
  ] = await Promise.all([
    getPerformanceAnalytics(userId, rawRange),
    getCampaignOverview(userId),
    prisma.campaign.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
    }),
    prisma.adCampaign.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
    }),
    prisma.lead.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 500,
    }),
    prisma.socialPost.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 250,
    }),
    prisma.bulkMessage.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 250,
    }),
    prisma.auditLog.findMany({
      where: { userId, action: GAMIFICATION_SPIN_ACTION },
      orderBy: { createdAt: "desc" },
      take: 2000,
      select: { id: true, entityId: true, metadataJson: true, createdAt: true },
    }),
    prisma.loyaltyProgram.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
    }),
    prisma.customerLoyalty.findMany({
      where: { userId },
      select: {
        id: true,
        cashbackBalance: true,
        totalCashbackEarned: true,
        totalCashbackRedeemed: true,
        totalVisits: true,
      },
    }),
    prisma.loyaltyTransaction.findMany({
      where: { userId },
      include: {
        program: { select: { name: true } },
        customerLoyalty: { select: { customerPhone: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 250,
    }),
    prisma.billingDocument.findMany({
      where: { userId },
      orderBy: { issueDate: "desc" },
      take: 250,
      select: {
        id: true,
        docType: true,
        docNumber: true,
        status: true,
        currency: true,
        issueDate: true,
        clientName: true,
        totalCents: true,
        amountPaidCents: true,
        loyaltyDiscountAmount: true,
      },
    }),
    prisma.walletAccount.findUnique({
      where: { userId },
    }),
    prisma.walletTransaction.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 150,
    }),
    prisma.automationWorkflow.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.aiReplyEvent.findMany({
      where: { userId, createdAt: { gte: sinceDate } },
      select: { status: true },
      take: 1000,
    }),
  ]);

  // Channels & Campaigns
  const byChannelMap = new Map<
    string,
    {
      channel: string;
      campaigns: number;
      sent: number;
      delivered: number;
      clicks: number;
      leads: number;
      revenueCents: number;
    }
  >();

  for (const c of campaigns) {
    const entry = byChannelMap.get(c.channel) ?? {
      channel: c.channel,
      campaigns: 0,
      sent: 0,
      delivered: 0,
      clicks: 0,
      leads: 0,
      revenueCents: 0,
    };
    entry.campaigns += 1;
    entry.sent += c.sentCount;
    entry.delivered += c.deliveredCount;
    entry.clicks += c.clickCount;
    entry.leads += c.leadCount;
    entry.revenueCents += c.revenueCents;
    byChannelMap.set(c.channel, entry);
  }

  const campaignsDetail = campaigns.map((c) => ({
    id: c.id,
    name: c.name,
    channel: c.channel,
    type: c.type,
    status: c.status,
    sent: c.sentCount,
    delivered: c.deliveredCount,
    deliveryRate:
      c.sentCount > 0 ? Math.round((c.deliveredCount / c.sentCount) * 1000) / 10 : 0,
    clicks: c.clickCount,
    leads: c.leadCount,
    revenueCents: c.revenueCents,
    createdAt: c.createdAt.toISOString(),
  }));

  // Paid Ads
  const adsTotals = adCampaigns.reduce(
    (acc, a) => {
      acc.spendCents += a.spendCents;
      acc.impressions += a.impressionsCount;
      acc.clicks += a.clicksCount;
      acc.conversions += a.conversionsCount;
      acc.revenueCents += a.revenueCents;
      return acc;
    },
    { spendCents: 0, impressions: 0, clicks: 0, conversions: 0, revenueCents: 0 }
  );

  const adsDetail = adCampaigns.map((a) => ({
    id: a.id,
    name: a.name,
    platform: a.platform,
    objective: a.objective,
    status: a.status,
    dailyBudgetCents: a.dailyBudgetCents,
    spendCents: a.spendCents,
    impressions: a.impressionsCount,
    clicks: a.clicksCount,
    conversions: a.conversionsCount,
    revenueCents: a.revenueCents,
    ctr:
      a.impressionsCount > 0
        ? Math.round((a.clicksCount / a.impressionsCount) * 10000) / 100
        : 0,
    roas:
      a.spendCents > 0
        ? Math.round((a.revenueCents / a.spendCents) * 100) / 100
        : 0,
  }));

  // CRM Leads Pipeline & Source Breakdown
  const leadsPipelineMap = new Map<
    string,
    { stage: string; count: number; valueCents: number }
  >();
  for (const stage of ["NEW", "CONTACTED", "QUALIFIED", "PROPOSAL", "WON", "LOST"]) {
    leadsPipelineMap.set(stage, { stage, count: 0, valueCents: 0 });
  }
  const leadsBySourceMap = new Map<string, number>();
  for (const l of leads) {
    const bucket = leadsPipelineMap.get(l.stage) ?? {
      stage: l.stage,
      count: 0,
      valueCents: 0,
    };
    bucket.count += 1;
    bucket.valueCents += l.estimatedValueCents;
    leadsPipelineMap.set(l.stage, bucket);
    leadsBySourceMap.set(
      l.sourceChannel || "DIRECT",
      (leadsBySourceMap.get(l.sourceChannel || "DIRECT") || 0) + 1
    );
  }
  const leadsDetail = leads.slice(0, 100).map((l) => ({
    id: l.id,
    fullName: l.fullName,
    phone: l.phone,
    email: l.email,
    sourceChannel: l.sourceChannel,
    stage: l.stage,
    estimatedValueCents: l.estimatedValueCents,
    tags: l.tags,
    createdAt: l.createdAt.toISOString(),
  }));

  // Social
  const socialReach = socialPosts.reduce((s, p) => s + p.reachCount, 0);
  const socialEngagements = socialPosts.reduce(
    (s, p) => s + p.likesCount + p.commentsCount + p.sharesCount,
    0
  );
  const socialByPlatformMap = new Map<
    string,
    { platform: string; posts: number; published: number; reach: number; engagements: number }
  >();
  for (const p of socialPosts) {
    const row = socialByPlatformMap.get(p.platform) ?? {
      platform: p.platform,
      posts: 0,
      published: 0,
      reach: 0,
      engagements: 0,
    };
    row.posts += 1;
    if (p.status === "PUBLISHED") row.published += 1;
    row.reach += p.reachCount;
    row.engagements += p.likesCount + p.commentsCount + p.sharesCount;
    socialByPlatformMap.set(p.platform, row);
  }
  const socialDetail = socialPosts.slice(0, 100).map((p) => ({
    id: p.id,
    title: p.title,
    platform: p.platform,
    postType: p.postType,
    status: p.status,
    reach: p.reachCount,
    likes: p.likesCount,
    comments: p.commentsCount,
    shares: p.sharesCount,
    publishedAt: p.publishedAt ? p.publishedAt.toISOString() : null,
    createdAt: p.createdAt.toISOString(),
  }));

  // Bulk Messaging
  const messagingDetail = bulkMessages.slice(0, 100).map((m) => ({
    id: m.id,
    title: m.title,
    channel: m.channel,
    status: m.status,
    recipients: m.recipientCount,
    delivered: m.deliveredCount,
    failed: m.failedCount,
    sentAt: m.sentAt ? m.sentAt.toISOString() : null,
    createdAt: m.createdAt.toISOString(),
  }));

  // Gamification (Spin & Win / Jelly Pop Rush)
  const gameCampaigns = campaigns.filter((c) => c.type === GAMIFICATION_CAMPAIGN_TYPE);
  const gameStatsMap = new Map<
    string,
    { plays: number; won: number; redeemed: number; waSent: number; waFailed: number }
  >();
  let totalPlays = 0;
  let totalRewardsWon = 0;
  let totalRedeemed = 0;
  let totalWaSent = 0;
  let totalWaFailed = 0;

  for (const row of spinLogs) {
    if (!row.metadataJson) continue;
    try {
      const e = JSON.parse(row.metadataJson) as Partial<SpinEntryRecord>;
      totalPlays += 1;
      const isWin = !e.isNoPrize && e.couponCode !== "TRY-AGAIN";
      if (isWin) totalRewardsWon += 1;
      if (e.redeemed) totalRedeemed += 1;
      if (e.waStatus === "SENT") totalWaSent += 1;
      if (e.waStatus === "FAILED") totalWaFailed += 1;

      if (row.entityId) {
        const b = gameStatsMap.get(row.entityId) ?? {
          plays: 0,
          won: 0,
          redeemed: 0,
          waSent: 0,
          waFailed: 0,
        };
        b.plays += 1;
        if (isWin) b.won += 1;
        if (e.redeemed) b.redeemed += 1;
        if (e.waStatus === "SENT") b.waSent += 1;
        if (e.waStatus === "FAILED") b.waFailed += 1;
        gameStatsMap.set(row.entityId, b);
      }
    } catch {
      continue;
    }
  }

  const gamificationGames = gameCampaigns.map((c) => {
    const cfg = decodeSpinConfig(c.actionsJson, c.footerText || "spin");
    const st = gameStatsMap.get(c.id) ?? {
      plays: 0,
      won: 0,
      redeemed: 0,
      waSent: 0,
      waFailed: 0,
    };
    return {
      id: c.id,
      name: c.name,
      slug: cfg.slug,
      gameType: cfg.gameType,
      status: c.status,
      plays: st.plays,
      won: st.won,
      redeemed: st.redeemed,
      redemptionRate: st.won > 0 ? Math.round((st.redeemed / st.won) * 100) : 0,
      waSent: st.waSent,
      waFailed: st.waFailed,
    };
  });

  // Loyalty & Cashback
  const loyaltyProgStats = new Map<
    string,
    { members: Set<string>; earned: number; redeemed: number; redemptions: number; revenue: number }
  >();
  let totalCashbackIssued = 0;
  let totalCashbackRedeemed = 0;
  let loyaltyRedemptionsCount = 0;
  let loyaltyRevenue = 0;
  for (const tx of loyaltyTxs) {
    if (tx.type === "EARN") {
      totalCashbackIssued += tx.amount;
      loyaltyRevenue += tx.orderAmount;
    } else if (tx.type === "REDEEM") {
      totalCashbackRedeemed += tx.amount;
      loyaltyRedemptionsCount += 1;
    }
    if (tx.programId) {
      const b = loyaltyProgStats.get(tx.programId) ?? {
        members: new Set<string>(),
        earned: 0,
        redeemed: 0,
        redemptions: 0,
        revenue: 0,
      };
      b.members.add(tx.customerLoyaltyId);
      if (tx.type === "EARN") {
        b.earned += tx.amount;
        b.revenue += tx.orderAmount;
      } else if (tx.type === "REDEEM") {
        b.redeemed += tx.amount;
        b.redemptions += 1;
      }
      loyaltyProgStats.set(tx.programId, b);
    }
  }

  const loyaltyProgramsDetail = loyaltyPrograms.map((p) => {
    const b = loyaltyProgStats.get(p.id);
    return {
      id: p.id,
      name: p.name,
      isActive: p.isActive,
      rewardType: p.rewardType,
      cashbackValue: roundCashback(p.cashbackValue),
      members: b?.members.size ?? 0,
      issued: roundCashback(b?.earned ?? 0),
      redeemed: roundCashback(b?.redeemed ?? 0),
      redemptionsCount: b?.redemptions ?? 0,
      revenue: roundCashback(b?.revenue ?? 0),
    };
  });

  const loyaltyTransactionsDetail = loyaltyTxs.slice(0, 100).map((t) => ({
    id: t.id,
    customerName: t.customerName || "Customer",
    customerPhone: t.customerLoyalty?.customerPhone || t.normalizedPhone,
    programName: t.program?.name || "Loyalty",
    orderRef: t.orderRef || "-",
    orderType: t.orderType || "-",
    type: t.type,
    amount: roundCashback(t.amount),
    orderAmount: roundCashback(t.orderAmount),
    balanceAfter: roundCashback(t.balanceAfter),
    whatsappStatus: t.whatsappStatus,
    createdAt: t.createdAt.toISOString(),
  }));

  // Billing (Quotes & Invoices)
  let totalBilledCents = 0;
  let totalPaidCents = 0;
  let totalLoyaltyDiscount = 0;
  let totalQuotes = 0;
  let totalInvoices = 0;
  for (const doc of billingDocs) {
    if (doc.docType === "INVOICE") totalInvoices += 1;
    else totalQuotes += 1;
    totalBilledCents += doc.totalCents;
    totalPaidCents += doc.amountPaidCents;
    totalLoyaltyDiscount += doc.loyaltyDiscountAmount;
  }

  const billingDocumentsDetail = billingDocs.slice(0, 100).map((d) => ({
    id: d.id,
    docType: d.docType,
    docNumber: d.docNumber,
    status: d.status,
    clientName: d.clientName,
    totalCents: d.totalCents,
    amountPaidCents: d.amountPaidCents,
    pendingCents: Math.max(0, d.totalCents - d.amountPaidCents),
    loyaltyDiscountAmount: d.loyaltyDiscountAmount,
    issueDate: d.issueDate.toISOString(),
  }));

  // Automation & AI Replies
  const aiSent = aiReplyEvents.filter((e) => e.status === "SENT").length;
  const aiPending = aiReplyEvents.filter((e) => e.status === "PENDING_REVIEW").length;

  return {
    performance,
    overview,
    channelBreakdown: Array.from(byChannelMap.values()),
    campaignsDetail,
    adsSummary: {
      ...adsTotals,
      roas:
        adsTotals.spendCents > 0
          ? Math.round((adsTotals.revenueCents / adsTotals.spendCents) * 100) / 100
          : 0,
      ctr:
        adsTotals.impressions > 0
          ? Math.round((adsTotals.clicks / adsTotals.impressions) * 10000) / 100
          : 0,
    },
    adsDetail,
    leadsPipeline: Array.from(leadsPipelineMap.values()),
    leadsBySource: Array.from(leadsBySourceMap.entries()).map(([source, count]) => ({
      source,
      count,
    })),
    leadsDetail,
    totalLeads: leads.length,
    pipelineValueCents: leads.reduce((s, l) => s + l.estimatedValueCents, 0),
    socialSummary: {
      totalPosts: socialPosts.length,
      publishedPosts: socialPosts.filter((p) => p.status === "PUBLISHED").length,
      totalReach: socialReach,
      totalEngagements: socialEngagements,
    },
    socialByPlatform: Array.from(socialByPlatformMap.values()),
    socialDetail,
    messagingSummary: {
      totalBroadcasts: bulkMessages.length,
      sentBroadcasts: bulkMessages.filter((m) => m.status === "SENT").length,
      totalRecipients: bulkMessages.reduce((s, m) => s + m.recipientCount, 0),
      totalDelivered: bulkMessages.reduce((s, m) => s + m.deliveredCount, 0),
      totalFailed: bulkMessages.reduce((s, m) => s + m.failedCount, 0),
    },
    messagingDetail,
    gamificationSummary: {
      totalGames: gameCampaigns.length,
      activeGames: gameCampaigns.filter((c) => c.status === "ACTIVE").length,
      totalPlays,
      rewardsWon: totalRewardsWon,
      redeemedCount: totalRedeemed,
      redemptionRate:
        totalRewardsWon > 0 ? Math.round((totalRedeemed / totalRewardsWon) * 100) : 0,
      waSent: totalWaSent,
      waFailed: totalWaFailed,
    },
    gamificationGames,
    loyaltySummary: {
      totalPrograms: loyaltyPrograms.length,
      activePrograms: loyaltyPrograms.filter((p) => p.isActive).length,
      members: loyaltyCustomers.length,
      outstandingBalance: roundCashback(
        loyaltyCustomers.reduce((s, c) => s + c.cashbackBalance, 0)
      ),
      totalCashbackIssued: roundCashback(totalCashbackIssued),
      totalCashbackRedeemed: roundCashback(totalCashbackRedeemed),
      redemptionsCount: loyaltyRedemptionsCount,
      revenueTracked: roundCashback(loyaltyRevenue),
    },
    loyaltyProgramsDetail,
    loyaltyTransactionsDetail,
    billingSummary: {
      totalDocuments: billingDocs.length,
      totalQuotes,
      totalInvoices,
      totalBilledCents,
      totalPaidCents,
      totalPendingCents: Math.max(0, totalBilledCents - totalPaidCents),
      totalLoyaltyDiscount: roundCashback(totalLoyaltyDiscount),
    },
    billingDocumentsDetail,
    walletSummary: {
      currency: walletAccount?.currency ?? "INR",
      balanceCents: walletAccount?.balanceCents ?? 0,
      reservedCents: walletAccount?.reservedCents ?? 0,
      totalToppedUpCents: walletAccount?.totalToppedUpCents ?? 0,
      totalSpentCents: walletAccount?.totalSpentCents ?? 0,
    },
    walletTransactions: walletTxs.map((t) => ({
      id: t.id,
      type: t.type,
      status: t.status,
      amountCents: t.amountCents,
      balanceAfterCents: t.balanceAfterCents,
      provider: t.provider || "-",
      description: t.description,
      createdAt: t.createdAt.toISOString(),
    })),
    automationSummary: {
      totalWorkflows: workflows.length,
      activeWorkflows: workflows.filter((w) => w.isActive).length,
      totalExecutions: workflows.reduce((s, w) => s + w.executionCount, 0),
      aiRepliesTotal: aiReplyEvents.length,
      aiRepliesSent: aiSent,
      aiRepliesPending: aiPending,
    },
    automationWorkflows: workflows.map((w) => ({
      id: w.id,
      name: w.name,
      triggerType: w.triggerType,
      actionChannel: w.actionChannel,
      isActive: w.isActive,
      executionCount: w.executionCount,
      lastExecutedAt: w.lastExecutedAt ? w.lastExecutedAt.toISOString() : null,
    })),
  };
}
