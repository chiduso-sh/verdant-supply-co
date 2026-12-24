import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { ForgetSavedCarts } from "@/components/forget-saved-carts";

export const metadata: Metadata = {
  title: "Account deleted — Verdant Supply Co.",
  robots: { index: false },
};

/** Where deleteMyAccount lands, once the account is gone. */
export default async function AccountDeletedPage() {
  // Anyone can type this address. Don't tell someone who still has an account
  // that it has been deleted.
  const session = await auth();
  if (session?.user) redirect("/account");

  return (
    <div className="mx-auto max-w-md pt-24 text-center">
      <ForgetSavedCarts />
      <h1 className="font-serif text-3xl text-ink">Your account is deleted</h1>
      <p className="mt-3 leading-relaxed text-ink-soft">
        Your profile, cart and orders are gone, and you are signed out
        everywhere. Signing in again starts a new, empty account.
      </p>
      <p className="mt-3 leading-relaxed text-ink-soft">
        Google may still list the shop as connected. You can remove it in your{" "}
        <a
          href="https://myaccount.google.com/connections"
          className="text-leaf underline underline-offset-2 hover:text-leaf-dark"
        >
          Google Account settings
        </a>
        .
      </p>
      <Link
        href="/"
        className="mt-8 inline-block text-sm text-leaf underline underline-offset-4 hover:text-leaf-dark"
      >
        Back to shop
      </Link>
    </div>
  );
}

export const dynamic = "force-dynamic";
