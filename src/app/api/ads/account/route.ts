import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import {
  fetchMetaAdAccountDetails,
  getCustomerAdConnection,
} from "@/lib/meta-ads";
import { apiOk } from "@/lib/security";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const conn = await getCustomerAdConnection(user.id);
    if (!conn) {
      return apiOk({ connected: false, account: null });
    }

    try {
      const account = await fetchMetaAdAccountDetails(conn);
      return apiOk({
        connected: true,
        account,
        pageId: conn.pageId,
        instagramActorId: conn.instagramActorId,
      });
    } catch (err) {
      return apiOk({
        connected: true,
        account: null,
        error:
          err instanceof Error
            ? err.message
            : "Could not load live Meta Ad Account health.",
      });
    }
  });
}
