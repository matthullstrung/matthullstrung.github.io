import PageNav, { Arrow } from "../../components/PageNav";
import { linkedin } from "../../components/portfolio";

export const metadata = { title: "Contact | Matt Hullstrung" };

export default function ContactPage() {
  return (
    <main className="secondary personal">
      <PageNav active="contact" />
      <section className="story">
        <p className="eyebrow">Contact</p>
        <h1>Let’s talk<span>.</span></h1>
        <p className="summary">Have a project in mind? Send me a message on LinkedIn. I’d love to hear what you’re working on.</p>
        <div className="actions">
          <a className="primary" href={linkedin}>LinkedIn <Arrow /></a>
        </div>
      </section>
    </main>
  );
}
