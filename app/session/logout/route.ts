import { POST as logoutPost } from "@/app/auth/logout/route";

export async function GET(request: Request) {
  return Response.redirect(new URL("/session", request.url), 303);
}

export async function POST(request: Request) {
  return logoutPost(request);
}
