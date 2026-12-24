import { CONTACT_EMAIL } from "@/lib/contact";

/** The shared frame for /privacy and /terms: a title, a date and a text column. */
export function LegalPage({
  title,
  updated,
  children,
}: {
  title: string;
  /** Written out by hand, so it moves when the text does, not on each deploy. */
  updated: string;
  children: React.ReactNode;
}) {
  return (
    <article className="mx-auto max-w-2xl pt-12">
      <h1 className="font-serif text-3xl text-ink">{title}</h1>
      <p className="mt-2 text-sm text-ink-soft">Last updated {updated}</p>
      <div className="mt-8 space-y-10 leading-relaxed text-ink-soft">
        {children}
      </div>
    </article>
  );
}

export function LegalSection({
  heading,
  children,
}: {
  heading: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h2 className="font-serif text-xl text-ink">{heading}</h2>
      <div className="mt-3 space-y-3 [&_li]:mt-2 [&_strong]:font-medium [&_strong]:text-ink [&_ul]:list-disc [&_ul]:pl-5">
        {children}
      </div>
    </section>
  );
}

export function ContactLink() {
  return (
    <a
      href={`mailto:${CONTACT_EMAIL}`}
      className="break-words text-leaf underline underline-offset-2 hover:text-leaf-dark"
    >
      {CONTACT_EMAIL}
    </a>
  );
}
