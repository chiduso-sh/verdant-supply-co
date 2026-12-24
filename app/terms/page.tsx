import type { Metadata } from "next";
import Link from "next/link";
import { ContactLink, LegalPage, LegalSection } from "@/components/legal-page";

export const metadata: Metadata = {
  title: "Terms of service — Verdant Supply Co.",
  description:
    "Verdant Supply Co. is a demo shop. No payment is taken and nothing ships.",
};

export default function TermsPage() {
  return (
    <LegalPage title="Terms of service" updated="24 December 2026">
      <LegalSection heading="This is a demo">
        <p>
          Verdant Supply Co. is a demo shop run by an independent developer. The
          products are not for sale. Placing an order takes no payment, ships
          nothing, and creates no contract of sale. The confirmation email is
          part of the demo.
        </p>
      </LegalSection>

      <LegalSection heading="Using the shop">
        <p>By using the site or the phone app, you agree to:</p>
        <ul>
          <li>sign in only with a Google account that is yours;</li>
          <li>not enter other people&apos;s personal details;</li>
          <li>
            not try to break in, reach other people&apos;s data, or overload the
            service.
          </li>
        </ul>
        <p>We may block access for anyone who does.</p>
      </LegalSection>

      <LegalSection heading="Your data">
        <p>
          The{" "}
          <Link
            href="/privacy"
            className="text-leaf underline underline-offset-2 hover:text-leaf-dark"
          >
            privacy policy
          </Link>{" "}
          explains what we store and how to have it deleted.
        </p>
      </LegalSection>

      <LegalSection heading="No guarantees">
        <p>
          The shop is free and provided as it is. It may change, stop working or
          be taken down at any time, and orders and accounts may be removed. As
          far as the law allows, we are not liable for any loss that comes from
          using it.
        </p>
      </LegalSection>

      <LegalSection heading="Changes and contact">
        <p>
          If these terms change, the new version is published here with a new
          date. Questions go to <ContactLink />.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
