import NextAuth, { CredentialsSignin, type DefaultSession } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { connectDb } from "@/server/db";
import { authenticate, LoginError } from "@/server/services/accounts";

declare module "next-auth" {
  interface User {
    role?: string;
    sv?: number;
  }
  interface Session {
    user: { id: string; role: string; sv: number } & DefaultSession["user"];
  }
}

declare module "@auth/core/jwt" {
  interface JWT {
    uid?: string;
    role?: string;
    sv?: number;
  }
}

class InvalidLogin extends CredentialsSignin {
  code = "invalid";
}
class LockedLogin extends CredentialsSignin {
  code = "locked";
}
class RateLimitedLogin extends CredentialsSignin {
  code = "rate_limited";
}

function clientIp(request: Request): string {
  const xff = request.headers.get("x-forwarded-for");
  return (xff?.split(",")[0] ?? request.headers.get("x-real-ip") ?? "unknown").trim().slice(0, 64);
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  secret: process.env.AUTH_SECRET,
  session: { strategy: "jwt", maxAge: 8 * 60 * 60, updateAge: 30 * 60 },
  pages: { signIn: "/login", error: "/login" },
  providers: [
    Credentials({
      credentials: { email: { label: "Email", type: "email" }, password: { label: "Password", type: "password" } },
      async authorize(credentials, request) {
        await connectDb();
        try {
          const u = await authenticate(String(credentials?.email ?? ""), String(credentials?.password ?? ""), clientIp(request));
          return { id: u.id, email: u.email, name: u.name, role: u.role, sv: u.sv };
        } catch (e) {
          if (e instanceof LoginError) {
            if (e.reason === "locked") throw new LockedLogin();
            if (e.reason === "rate_limited") throw new RateLimitedLogin();
            throw new InvalidLogin();
          }
          throw e;
        }
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.uid = user.id;
        token.role = user.role;
        token.sv = user.sv;
      }
      return token;
    },
    session({ session, token }) {
      session.user.id = token.uid ?? "";
      session.user.role = token.role ?? "";
      session.user.sv = token.sv ?? 0;
      return session;
    },
  },
});
