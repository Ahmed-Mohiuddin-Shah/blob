import Link from "next/link";

type Props = {
  title: string;
  href?: string;
  link?: string;
  className?: string;
};

export function SectionHeading({ title, href, link, className = "" }: Props) {
  return (
    <div className={`mb-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-2 ${className}`}>
      <h2 className="section-title">{title}</h2>
      {href && link ? (
        <Link href={href} className="btn btn-quiet">
          {link}
        </Link>
      ) : null}
    </div>
  );
}
