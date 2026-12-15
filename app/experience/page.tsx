import PageNav, { Arrow } from "../../components/PageNav";
import { approach, linkedin } from "../../components/portfolio";

export const metadata = { title: "About | Matt Hullstrung" };

export default function ExperiencePage() {
  return (
    <main className="secondary">
      <PageNav active="about" />
      <section className="catalog">
        <p className="eyebrow">Product-minded AI engineer</p>
        <h1>Hi, I’m Matt<span>.</span></h1>
        <p className="summary">I like working on both sides of a product decision. What’s worth building? And once it’s in people’s hands, how do we know it helped?</p>
        {approach.map(({ label, title, summary }, index) => (
          <article className="detail" key={label}>
            <div className="index">0{index + 1} &nbsp; / &nbsp; {label}</div>
            <div>
              <h2>{title}.</h2>
              <p>{summary}</p>
            </div>
          </article>
        ))}
        <div className="actions">
          <a className="primary" href={linkedin}>Connect on LinkedIn <Arrow /></a>
        </div>
      </section>
    </main>
  );
}
