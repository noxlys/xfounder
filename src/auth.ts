import NextAuth from "next-auth";
import GitHub from "next-auth/providers/github";

export const githubEnabled = Boolean(process.env.AUTH_GITHUB_ID && process.env.AUTH_GITHUB_SECRET && process.env.AUTH_SECRET);
export const { auth, handlers, signIn, signOut } = NextAuth({
  providers: githubEnabled ? [GitHub({ authorization: { params: { scope: "read:user" } } })] : [],
  session: { strategy: "jwt" },
  callbacks: {
    jwt({ token, account, profile }) {
      if (account?.provider === "github") token.sub = account.providerAccountId;
      if (account?.provider === "github" && profile && typeof profile.login === "string") token.githubLogin = profile.login;
      return token;
    },
    session({ session, token }) {
      return { ...session, user: { ...session.user, id: token.sub, login: typeof token.githubLogin === "string" ? token.githubLogin : null } };
    },
  },
});
