import { NextResponse, type NextRequest } from "next/server";

/** Lets the development-only Wrapped demo skip the participant form. */
export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set("x-agua-wrapped-demo", "1");
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: "/admin/wrapped/demo" };
