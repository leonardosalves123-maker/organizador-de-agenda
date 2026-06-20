import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";

const PUBLIC_PATHS = new Set(["/login", "/registrar"]);

export default auth((req) => {
  const { pathname } = req.nextUrl;
  const isAuth = !!req.auth;
  const isPublic = PUBLIC_PATHS.has(pathname);

  if (!isAuth && !isPublic) {
    const url = new URL("/login", req.url);
    url.searchParams.set("from", pathname);
    return NextResponse.redirect(url);
  }
  if (isAuth && isPublic) {
    return NextResponse.redirect(new URL("/tarefas", req.url));
  }
  return NextResponse.next();
});

export const config = {
  // Excluir endpoint do NextAuth, assets e API de export (que já chama auth internamente)
  matcher: [
    "/((?!api/auth|_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml).*)",
  ],
};
