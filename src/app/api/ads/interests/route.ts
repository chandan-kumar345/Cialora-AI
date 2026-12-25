import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import {
  getCustomerAdConnection,
  getMasterAdConnection,
  searchMetaAdInterests,
} from "@/lib/meta-ads";
import { apiOk } from "@/lib/security";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const q = request.nextUrl.searchParams.get("q")?.trim() || "";
    if (q.length < 2) {
      return apiOk({ interests: [] });
    }

    const conn =
      (await getCustomerAdConnection(user.id)) || getMasterAdConnection();
    if (!conn) {
      return apiOk({
        interests: [],
        error: "Connect a Meta Ad Account to search live interests.",
      });
    }

    const interests = await searchMetaAdInterests(conn, q);
    return apiOk({ interests });
  });
}
