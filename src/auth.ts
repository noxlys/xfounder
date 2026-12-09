import NextAuth from "next-auth";
import GitHub from "next-auth/providers/github";

export const githubEnabled = Boolean(process.env.AUTH_GITHUB_ID && process.env.AUTH_GITHUB_SECRET && process.env.AUTH_SECRET);
export const { auth, handlers, signIn, signOut } = NextAuth({
  providers: githubEnabled ? [GitHub({ authorization: { params: { scope: "read:user" } } })] : [],
  session: { strategy: "jwt" },
  callbacks: {
    jwt({ token, account }) {
      if (account?.provider === "github") token.sub = account.providerAccountId;
      return token;
    },
    session({ session, token }) {
      return { ...session, user: { ...session.user, id: token.sub } };
    },
  },
});
