import Link from "next/link";

export function Arrow({ direction = "up-right" }: { direction?: "right" | "up-right" | "down" | "up" }) {
  return (
    <svg className={"arrow " + direction} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 12h17m-7-7 7 7-7 7" />
    </svg>
  );
}

export default function PageNav({ active }: { active?: string }) {
  return (
    <header className="masthead">
      <Link className="mark" href="/" aria-label="Matt Hullstrung home">
        <svg viewBox="0 0 66 38" fill="currentColor" aria-hidden="true">
          <path d="M1 33 8 6h6l5 16L32 6h6l-7 27h-6l4-16-12 14-5-14-5 16zm34 0 7-27h6l-2.7 10H56l2.7-10h6l-7 27h-6l2.9-11H44l-3 11z" />
        </svg>
      </Link>
      <nav aria-label="Portfolio">
        <Link href="/experience/" aria-current={active === "about" ? "page" : undefined}>About</Link>
        <Link href="/contact/" className="contact-link" aria-current={active === "contact" ? "page" : undefined}>Contact <Arrow /></Link>
      </nav>
    </header>
  );
}
