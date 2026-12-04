import handler from "vinext/server/fetch-handler";
import { runWithConnectorBinding } from "../lib/connector-context";
import type { ConnectorBinding } from "../lib/connector-contract.mjs";

function stripLegacySitesAuthHeaders(request: Request): Request {
  let hasLegacyHeader = false;
  request.headers.forEach((_value, key) => {
    if (key.toLowerCase().startsWith("oai-authenticated-user-")) {
      hasLegacyHeader = true;
    }
  });
  if (!hasLegacyHeader) return request;
  const sanitizedHeaders = new Headers(request.headers);
  for (const key of Array.from(sanitizedHeaders.keys())) {
    if (key.toLowerCase().startsWith("oai-authenticated-user-")) {
      sanitizedHeaders.delete(key);
    }
  }
  return new Request(request, { headers: sanitizedHeaders });
}

function withSecurityHeaders(response: Response, request: Request): Response {
  const headers = new Headers(response.headers);
  if (!headers.has("X-Frame-Options")) headers.set("X-Frame-Options", "DENY");
  if (!headers.has("X-Content-Type-Options")) headers.set("X-Content-Type-Options", "nosniff");
  if (!headers.has("Referrer-Policy")) headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  if (!headers.has("Permissions-Policy")) headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  if (!headers.has("Content-Security-Policy")) {
    headers.set("Content-Security-Policy", "frame-ancestors 'none'; object-src 'none'; base-uri 'self'");
  }
  try {
    if (new URL(request.url).protocol === "https:" && !headers.has("Strict-Transport-Security")) {
      headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
  } catch {
    // Ignore malformed URLs.
  }
  const contentType = headers.get("Content-Type") || "";
  if (contentType.includes("text/html") && !headers.has("Cache-Control")) {
    headers.set("Cache-Control", "no-store");
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext<{ CONNECTORS?: ConnectorBinding }>) {
    const sanitizedRequest = stripLegacySitesAuthHeaders(request);
    let binding = ctx.props?.CONNECTORS;
    // Local preview emulates the same request-scoped capability. This branch and
    // the auxiliary service binding are absent from production builds.
    if (import.meta.env.DEV && !binding && env.CONNECTORS) {
      const preview = env.CONNECTORS;
      const expiresAt = Date.now() + 60_000;
      binding = {
        async getContext() {
          if (Date.now() >= expiresAt) return { status: "request_context_expired" };
          return preview.getContext?.() ?? { status: "binding_unavailable" };
        },
        async invoke(connectorId, actionName, args) {
          if (Date.now() >= expiresAt) {
            return { status: "request_context_expired", message: "This request has expired. Please try again." };
          }
          return preview.invoke(connectorId, actionName, args);
        },
      };
    }
    const response = await runWithConnectorBinding(binding, () => handler.fetch(sanitizedRequest, env, ctx));
    return withSecurityHeaders(response, sanitizedRequest);
  },
};
