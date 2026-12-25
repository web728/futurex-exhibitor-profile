import NextAuth, {
  CredentialsSignin,
  type DefaultSession,
} from "next-auth";

import Credentials from "next-auth/providers/credentials";

import { connectDb } from "@/server/db";

import {
  authenticate,
  LoginError,
} from "@/server/services/accounts";

// ==============================================
// AUTH TYPES
// ==============================================

declare module "next-auth" {
  interface User {
    role?: string;
    sv?: number;
  }

  interface Session {
    user: {
      id: string;
      role: string;
      sv: number;
    } & DefaultSession["user"];
  }
}

declare module "@auth/core/jwt" {
  interface JWT {
    uid?: string;
    role?: string;
    sv?: number;
  }
}

// ==============================================
// LOGIN ERRORS
// ==============================================

class InvalidLogin extends CredentialsSignin {
  code = "invalid";
}

class AccountSetupLogin extends CredentialsSignin {
  code = "account_setup";
}

class LockedLogin extends CredentialsSignin {
  code = "locked";
}

class RateLimitedLogin extends CredentialsSignin {
  code = "rate_limited";
}

// ==============================================
// CLIENT IP
// ==============================================

function clientIp(request: Request): string {
  const forwarded =
    request.headers.get("x-forwarded-for");

  return (
    forwarded?.split(",")[0] ??
    request.headers.get("x-real-ip") ??
    "unknown"
  )
    .trim()
    .slice(0, 64);
}

// ==============================================
// SAFE SERVER ERROR LOGGING
// ==============================================

function errorName(error: unknown): string {
  return error instanceof Error
    ? error.name
    : "UnknownError";
}

// ==============================================
// AUTH.JS CONFIGURATION
// ==============================================

export const {
  handlers,
  auth,
  signIn,
  signOut,
} = NextAuth({
  trustHost: true,

  secret: process.env.AUTH_SECRET,
  useSecureCookies: (process.env.AUTH_URL || process.env.APP_URL)?.startsWith("https://") || undefined,

  session: {
    strategy: "jwt",

    maxAge: 8 * 60 * 60,

    updateAge: 30 * 60,
  },

  pages: {
    signIn: "/login",

    error: "/login",
  },

  providers: [
    Credentials({
      credentials: {
        email: {
          label: "Email",
          type: "email",
        },

        password: {
          label: "Password",
          type: "password",
        },
      },

      async authorize(credentials, request) {
        const email = String(
          credentials?.email ?? "",
        )
          .trim()
          .toLowerCase();

        // Never trim or modify the password.
        const password = String(
          credentials?.password ?? "",
        );

        if (
          !email ||
          !password ||
          password.length > 256
        ) {
          console.warn(
            "[auth] Invalid credential input",
          );

          throw new InvalidLogin();
        }

        // --------------------------------------
        // Database connectivity
        // --------------------------------------

        try {
          console.info("[auth] authorize:db:start");
          await connectDb();
          console.info("[auth] authorize:db:ok");
        } catch (error) {
          console.error(
            "[auth] Database connection failed",
            {
              errorType: errorName(error),
            },
          );

          throw error;
        }

        // --------------------------------------
        // Credentials verification
        // --------------------------------------

        try {
          console.info("[auth] authenticate:start");
          const user = await authenticate(
            email,
            password,
            clientIp(request),
          );

          console.info("[auth] authenticate:ok");
          return {
            id: user.id,
            email: user.email,
            name: user.name,
            role: user.role,
            sv: user.sv,
          };
        } catch (error) {
          if (error instanceof LoginError) {
            console.warn(
              "[auth] Authentication rejected",
              {
                reason: error.reason,
              },
            );

            if (error.reason === "account_setup") throw new AccountSetupLogin();
            if (error.reason === "locked") {
              throw new LockedLogin();
            }

            if (
              error.reason === "rate_limited"
            ) {
              throw new RateLimitedLogin();
            }

            throw new InvalidLogin();
          }

          console.error(
            "[auth] Authentication service failed",
            {
              errorType: errorName(error),
            },
          );

          // Unexpected infrastructure errors
          // must not be treated as wrong passwords.
          throw error;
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
