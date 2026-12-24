import type { Metadata } from "next";
import Link from "next/link";
import { ContactLink, LegalPage, LegalSection } from "@/components/legal-page";

export const metadata: Metadata = {
  title: "Privacy policy — Verdant Supply Co.",
  description:
    "What Verdant Supply Co. stores about you, why, and how to have it deleted.",
};

/**
 * Every claim here describes what the code does today. When you store
 * something new, send data to another service, or change how long something is
 * kept, change this page and its date in the same pull request.
 * tests/legal-pages.test.ts fails when a table is added without a decision
 * about whether it belongs here.
 */
export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy" updated="24 December 2026">
      <LegalSection heading="In short">
        <p>
          Verdant Supply Co. is a demo shop run by an independent developer. No
          payment is taken and nothing ships. We store what sign-in, your cart
          and your orders need to work. We don&apos;t sell it, show ads or use
          analytics.
        </p>
        <p>
          Because nothing ships, you don&apos;t have to give a real address or
          phone number at checkout.
        </p>
      </LegalSection>

      <LegalSection heading="What we get from Google">
        <p>
          When you sign in with Google, we receive and store your name, your
          email address, a link to your profile picture and your Google account
          ID. We also store the sign-in tokens Google issues with them.
        </p>
        <p>
          We use this only to sign you in, to fill in your name at checkout and
          to send your order confirmations. We never see your Google password,
          and we don&apos;t ask for access to your Gmail, contacts, files or
          anything else in your account.
        </p>
      </LegalSection>

      <LegalSection heading="What else we store">
        <ul>
          <li>
            <strong>Your cart.</strong> It is kept in your browser, and also in
            our database once you sign in, so that your devices show the same
            cart.
          </li>
          <li>
            <strong>Your orders.</strong> What you ordered, your email address,
            and the name, address and optional phone number you enter at
            checkout.
          </li>
          <li>
            <strong>Linked devices.</strong> If you link the phone app, we store
            the device&apos;s name and when it was linked and last used.
          </li>
          <li>
            <strong>Your network address.</strong> When a phone asks to be
            linked, we store its network address with a count of recent
            attempts, to stop abuse.
          </li>
        </ul>
        <p>We never ask for or store card details.</p>
      </LegalSection>

      <LegalSection heading="Cookies">
        <p>
          We only use the cookies that sign-in needs. The one that keeps you
          signed in lasts up to 30 days after your last visit. There are no
          advertising or tracking cookies.
        </p>
      </LegalSection>

      <LegalSection heading="Who else handles it">
        <p>These services process data for us so that the shop can run:</p>
        <ul>
          <li>
            <strong>Google</strong> signs you in.
          </li>
          <li>
            <strong>Vercel</strong> hosts the site. Like any web host, it handles
            each request, including your network address.
          </li>
          <li>
            <strong>Neon</strong> hosts the database.
          </li>
          <li>
            <strong>Brevo</strong> sends order confirmations. It receives your
            name, email address, order and delivery address.
          </li>
        </ul>
        <p>
          They may process data outside your country. We don&apos;t share your
          data with anyone else, unless the law requires it.
        </p>
      </LegalSection>

      <LegalSection heading="How long we keep it">
        <p>
          We keep your account, orders and linked devices until you delete your
          account. Signing a device out ends its access, but its record stays
          until then.
        </p>
        <p>
          Deleting your account removes all of these from our database straight
          away. Order confirmations we have already emailed are not recalled,
          and the services above may keep their own logs and backups for a
          while.
        </p>
        <p>
          The counts of linking attempts are stored by network address, not by
          account, and are not cleared automatically.
        </p>
      </LegalSection>

      <LegalSection heading="Your choices">
        <p>
          You can delete your account and everything in it yourself, on{" "}
          <Link
            href="/account"
            className="text-leaf underline underline-offset-2 hover:text-leaf-dark"
          >
            your account page
          </Link>
          .
        </p>
        <p>
          Email <ContactLink /> to see or correct what we hold about you, or if
          you can&apos;t sign in to delete it. Write from the address you sign in
          with, so we know the account is yours.
        </p>
        <p>
          You can also remove the shop&apos;s access to your Google account at
          any time in your{" "}
          <a
            href="https://myaccount.google.com/connections"
            className="text-leaf underline underline-offset-2 hover:text-leaf-dark"
          >
            Google Account settings
          </a>
          . That does not delete what we have already stored.
        </p>
      </LegalSection>

      <LegalSection heading="Changes">
        <p>
          If this policy changes, the new version is published here with a new
          date.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
