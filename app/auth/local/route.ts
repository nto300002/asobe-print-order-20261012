import { env } from "cloudflare:workers";
import { safeRelativeReturnPath } from "@/app/chatgpt-auth";
import { resolveAppOrigin } from "@/lib/google-oidc-core.mjs";
import { sessionCookie, startSession } from "@/lib/idle-session";

export const dynamic = "force-dynamic";

function isLocalDevAllowed(request: Request): boolean {
  if (!import.meta.env.DEV) return false;
  if (env.APP_ENV !== "local") return false;
  try {
    const { hostname } = new URL(request.url);
    return hostname === "localhost" || hostname === "127.0.0.1";
  } catch {
    return false;
  }
}

export async function GET(request: Request) {
  if (!isLocalDevAllowed(request)) {
    return new Response("Not Found", { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  const db = env.DB;
  if (!db) {
    return Response.json({ error: "D1 binding DB unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  const url = new URL(request.url);
  const returnTo = safeRelativeReturnPath(url.searchParams.get("return_to") ?? "/");
  const origin = resolveAppOrigin(request.url, env.APP_ORIGIN);
  const identity = {
    userId: "local_dev_admin",
    email: "dev@localhost",
    displayName: "ローカル管理者",
  };
  const nowIso = new Date().toISOString();
  await db.prepare(
    `INSERT OR IGNORE INTO staff_accounts (user_id, email, display_name, role, active, created_at, updated_at)
     VALUES (?, ?, ?, 'admin', 1, ?, ?)`,
  ).bind(identity.userId, identity.email, identity.displayName, nowIso, nowIso).run();

  const token = await startSession(identity);
  const response = new Response(null, {
    status: 303,
    headers: {
      Location: new URL(returnTo, origin).toString(),
      "Cache-Control": "no-store",
    },
  });
  response.headers.set("Set-Cookie", sessionCookie(token, false));
  return response;
}
