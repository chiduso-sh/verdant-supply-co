import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@/auth";
import { SignInButton } from "@/components/auth-buttons";
import { DeleteAccountForm } from "@/components/delete-account-form";

export const metadata: Metadata = {
  title: "Your account — Verdant Supply Co.",
};

export default async function AccountPage() {
  const session = await auth();

  if (!session?.user?.id) {
    return (
      <div className="mx-auto max-w-md pt-24 text-center">
        <h1 className="font-serif text-3xl text-ink">Your account</h1>
        <p className="mt-3 text-ink-soft">
          Sign in to see your account or delete it.
        </p>
        <div className="mt-8 flex justify-center">
          <SignInButton redirectTo="/account" />
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md pt-12">
      <h1 className="animate-[var(--animate-fade-up)] font-serif text-3xl text-ink">
        Your account
      </h1>
      <p className="mt-2 break-words text-sm leading-relaxed text-ink-soft">
        Signed in as{" "}
        <strong className="font-medium text-ink">
          {session.user.email ?? session.user.name}
        </strong>
        . See{" "}
        <Link
          href="/orders"
          className="text-leaf underline underline-offset-2 hover:text-leaf-dark"
        >
          your orders
        </Link>{" "}
        or{" "}
        <Link
          href="/link"
          className="text-leaf underline underline-offset-2 hover:text-leaf-dark"
        >
          linked devices
        </Link>
        .
      </p>

      <section className="mt-10 rounded-2xl border border-line bg-card p-6">
        <h2 className="font-serif text-xl text-ink">Delete my account</h2>
        <p className="mt-3 text-sm leading-relaxed text-ink-soft">
          This deletes your profile, your cart and all your orders, and signs
          you out on every device, including the phone app. It happens straight
          away and cannot be undone.
        </p>
        <DeleteAccountForm />
      </section>
    </div>
  );
}

export const dynamic = "force-dynamic";
