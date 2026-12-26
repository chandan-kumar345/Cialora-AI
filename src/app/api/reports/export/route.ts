import { NextRequest, NextResponse } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import { getWorkspaceReport } from "@/lib/analytics";
import { fromMinorUnits } from "@/lib/format";
import { sanitizeCsvCell } from "@/lib/security";

function csvRow(cells: Array<string | number | null | undefined>): string {
  return cells.map(sanitizeCsvCell).join(",");
}

export async function GET(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const range = request.nextUrl.searchParams.get("range");
    const format = request.nextUrl.searchParams.get("format") ?? "csv";
    const section = (request.nextUrl.searchParams.get("section") ?? "all").toLowerCase();
    const report = await getWorkspaceReport(user.id, range);

    if (format === "json") {
      return new NextResponse(
        JSON.stringify(
          {
            workspace: user.workspaceName,
            currency: user.currency,
            locale: user.locale,
            timezone: user.timezone,
            section,
            exportedAtUtc: new Date().toISOString(),
            report,
          },
          null,
          2
        ),
        {
          status: 200,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Content-Disposition": `attachment; filename="cielora-report-${section}-${report.performance.range}.json"`,
            "Cache-Control": "no-store",
          },
        }
      );
    }

    const lines: string[] = [];
    const cur = user.currency;

    if (section === "campaigns") {
      lines.push(
        csvRow([
          "Campaign",
          "Channel",
          "Type",
          "Status",
          "Sent",
          "Delivered",
          "Delivery %",
          "Clicks",
          "Leads",
          `Revenue (${cur})`,
          "Created At",
        ])
      );
      for (const c of report.campaignsDetail) {
        lines.push(
          csvRow([
            c.name,
            c.channel,
            c.type,
            c.status,
            c.sent,
            c.delivered,
            c.deliveryRate,
            c.clicks,
            c.leads,
            fromMinorUnits(c.revenueCents, cur),
            c.createdAt,
          ])
        );
      }
    } else if (section === "ads") {
      lines.push(
        csvRow([
          "Ad Campaign",
          "Platform",
          "Objective",
          "Status",
          `Spend (${cur})`,
          "Impressions",
          "Clicks",
          "CTR %",
          "Conversions",
          `Revenue (${cur})`,
          "ROAS x",
        ])
      );
      for (const a of report.adsDetail) {
        lines.push(
          csvRow([
            a.name,
            a.platform,
            a.objective,
            a.status,
            fromMinorUnits(a.spendCents, cur),
            a.impressions,
            a.clicks,
            a.ctr,
            a.conversions,
            fromMinorUnits(a.revenueCents, cur),
            a.roas,
          ])
        );
      }
    } else if (section === "social") {
      lines.push(
        csvRow(["Post Title", "Platform", "Type", "Status", "Reach", "Likes", "Comments", "Shares", "Published At"])
      );
      for (const p of report.socialDetail) {
        lines.push(
          csvRow([
            p.title,
            p.platform,
            p.postType,
            p.status,
            p.reach,
            p.likes,
            p.comments,
            p.shares,
            p.publishedAt || "",
          ])
        );
      }
    } else if (section === "messaging") {
      lines.push(
        csvRow(["Broadcast", "Channel", "Status", "Recipients", "Delivered", "Failed", "Sent At"])
      );
      for (const m of report.messagingDetail) {
        lines.push(
          csvRow([m.title, m.channel, m.status, m.recipients, m.delivered, m.failed, m.sentAt || ""])
        );
      }
    } else if (section === "gamification") {
      lines.push(
        csvRow(["Game", "Slug", "Type", "Status", "Plays", "Rewards Won", "Redeemed", "Redemption %", "WA Sent", "WA Failed"])
      );
      for (const g of report.gamificationGames) {
        lines.push(
          csvRow([
            g.name,
            g.slug,
            g.gameType,
            g.status,
            g.plays,
            g.won,
            g.redeemed,
            g.redemptionRate,
            g.waSent,
            g.waFailed,
          ])
        );
      }
    } else if (section === "loyalty") {
      lines.push(
        csvRow(["Customer", "Phone", "Program", "Order Ref", "Order Type", "Type", `Cashback (${cur})`, `Order Amount (${cur})`, "Balance After", "WhatsApp", "Date"])
      );
      for (const t of report.loyaltyTransactionsDetail) {
        lines.push(
          csvRow([
            t.customerName,
            t.customerPhone,
            t.programName,
            t.orderRef,
            t.orderType,
            t.type,
            t.amount,
            t.orderAmount,
            t.balanceAfter,
            t.whatsappStatus,
            t.createdAt,
          ])
        );
      }
    } else if (section === "leads") {
      lines.push(
        csvRow(["Full Name", "Phone", "Email", "Source", "Stage", `Estimated Value (${cur})`, "Tags", "Created At"])
      );
      for (const l of report.leadsDetail) {
        lines.push(
          csvRow([
            l.fullName,
            l.phone,
            l.email || "",
            l.sourceChannel,
            l.stage,
            fromMinorUnits(l.estimatedValueCents, cur),
            l.tags || "",
            l.createdAt,
          ])
        );
      }
    } else if (section === "billing") {
      lines.push(
        csvRow(["Doc Number", "Type", "Status", "Client", `Total (${cur})`, `Paid (${cur})`, `Pending (${cur})`, "Loyalty Discount", "Issue Date"])
      );
      for (const d of report.billingDocumentsDetail) {
        lines.push(
          csvRow([
            d.docNumber,
            d.docType,
            d.status,
            d.clientName,
            fromMinorUnits(d.totalCents, cur),
            fromMinorUnits(d.amountPaidCents, cur),
            fromMinorUnits(d.pendingCents, cur),
            d.loyaltyDiscountAmount,
            d.issueDate,
          ])
        );
      }
    } else if (section === "wallet") {
      lines.push(
        csvRow(["Type", "Status", `Amount (${report.walletSummary.currency})`, "Balance After", "Provider", "Description", "Date"])
      );
      for (const w of report.walletTransactions) {
        lines.push(
          csvRow([
            w.type,
            w.status,
            fromMinorUnits(w.amountCents, report.walletSummary.currency),
            fromMinorUnits(w.balanceAfterCents, report.walletSummary.currency),
            w.provider,
            w.description,
            w.createdAt,
          ])
        );
      }
    } else if (section === "automation") {
      lines.push(
        csvRow(["Workflow", "Trigger", "Action Channel", "Active", "Executions", "Last Executed"])
      );
      for (const w of report.automationWorkflows) {
        lines.push(
          csvRow([w.name, w.triggerType, w.actionChannel, w.isActive ? "Yes" : "No", w.executionCount, w.lastExecutedAt || ""])
        );
      }
    } else {
      // Full Executive Multi-Section CSV
      lines.push(csvRow(["CIELORA AI WORKSPACE REPORT", user.workspaceName, `Range: ${report.performance.range}`, `Generated: ${new Date().toISOString()}`]));
      lines.push("");
      lines.push(csvRow(["EXECUTIVE SUMMARY", "Value"]));
      lines.push(csvRow([`Campaign Revenue (${cur})`, fromMinorUnits(report.performance.totals.revenueCents, cur)]));
      lines.push(csvRow(["Messages Sent", report.performance.totals.sent]));
      lines.push(csvRow(["Messages Delivered", report.performance.totals.delivered]));
      lines.push(csvRow(["Delivery Rate %", report.performance.totals.deliveryRate]));
      lines.push(csvRow([`Paid Ads Spend (${cur})`, fromMinorUnits(report.adsSummary.spendCents, cur)]));
      lines.push(csvRow(["Paid Ads ROAS", report.adsSummary.roas]));
      lines.push(csvRow(["Total CRM Leads", report.totalLeads]));
      lines.push(csvRow([`CRM Pipeline Value (${cur})`, fromMinorUnits(report.pipelineValueCents, cur)]));
      lines.push(csvRow(["Social Published Posts", report.socialSummary.publishedPosts]));
      lines.push(csvRow(["Social Total Reach", report.socialSummary.totalReach]));
      lines.push(csvRow(["Bulk Broadcasts Sent", report.messagingSummary.sentBroadcasts]));
      lines.push(csvRow(["Gamification Plays", report.gamificationSummary.totalPlays]));
      lines.push(csvRow(["Gamification Rewards Won", report.gamificationSummary.rewardsWon]));
      lines.push(csvRow(["Gamification Redeemed", report.gamificationSummary.redeemedCount]));
      lines.push(csvRow(["Loyalty Members", report.loyaltySummary.members]));
      lines.push(csvRow([`Loyalty Cashback Issued (${cur})`, report.loyaltySummary.totalCashbackIssued]));
      lines.push(csvRow([`Loyalty Cashback Redeemed (${cur})`, report.loyaltySummary.totalCashbackRedeemed]));
      lines.push(csvRow([`Invoices & Quotes Billed (${cur})`, fromMinorUnits(report.billingSummary.totalBilledCents, cur)]));
      lines.push(csvRow([`Invoices Paid (${cur})`, fromMinorUnits(report.billingSummary.totalPaidCents, cur)]));
      lines.push(csvRow([`Ads Wallet Balance (${report.walletSummary.currency})`, fromMinorUnits(report.walletSummary.balanceCents, report.walletSummary.currency)]));
      lines.push(csvRow(["Active Automations", report.automationSummary.activeWorkflows]));
      lines.push(csvRow(["Automation Executions", report.automationSummary.totalExecutions]));
      lines.push("");

      lines.push(csvRow(["CHANNEL ATTRIBUTION", "Campaigns", "Sent", "Delivered", "Clicks", "Leads", `Revenue (${cur})`]));
      for (const ch of report.channelBreakdown) {
        lines.push(
          csvRow([
            ch.channel,
            ch.campaigns,
            ch.sent,
            ch.delivered,
            ch.clicks,
            ch.leads,
            fromMinorUnits(ch.revenueCents, cur),
          ])
        );
      }
      lines.push("");

      lines.push(csvRow(["CRM PIPELINE", "Count", `Value (${cur})`]));
      for (const st of report.leadsPipeline) {
        lines.push(csvRow([st.stage, st.count, fromMinorUnits(st.valueCents, cur)]));
      }
      lines.push("");

      lines.push(csvRow(["GAMIFICATION GAMES", "Type", "Status", "Plays", "Won", "Redeemed", "Redemption %"]));
      for (const g of report.gamificationGames) {
        lines.push(csvRow([g.name, g.gameType, g.status, g.plays, g.won, g.redeemed, g.redemptionRate]));
      }
      lines.push("");

      lines.push(csvRow(["LOYALTY PROGRAMS", "Active", "Members", "Issued", "Redeemed", "Revenue"]));
      for (const p of report.loyaltyProgramsDetail) {
        lines.push(csvRow([p.name, p.isActive ? "Yes" : "No", p.members, p.issued, p.redeemed, p.revenue]));
      }
    }

    const csv = lines.join("\r\n");
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="cielora-report-${section}-${report.performance.range}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  });
}
