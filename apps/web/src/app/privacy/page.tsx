import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy | Automiq",
  description: "What the Automiq demo stores when you sign in and use it",
};

// Keep this page accurate to what the app stores. It is the privacy policy URL on the
// Google sign-in consent screen for the public demo.
export default function Privacy() {
  return (
    <main className="shell">
      <header className="topbar">
        <a className="brand brand-link" href="/"><span className="brand-mark" aria-hidden="true">A</span><span>automiq</span></a>
        <a className="phase-label" href="/studio">OPEN STUDIO <span aria-hidden="true">↗</span></a>
      </header>

      <article className="legal" aria-labelledby="privacy-title">
        <div className="eyebrow"><span className="eyebrow-dot" /> PRIVACY</div>
        <h1 id="privacy-title">Privacy notice</h1>
        <p className="legal-lead">Automiq is a portfolio demo of a workflow automation engine. This page explains what it stores when you use it.</p>

        <h2>What we store</h2>
        <ul>
          <li><strong>Your sign-in identity.</strong> When you sign in with Google, the demo stores your Google account ID and verified email address. It requests your basic profile, but does not store your name or photo.</li>
          <li><strong>What you create.</strong> Workspaces, workflows, run inputs and results, approvals, and audit records you create are stored so the demo can show them to you and to workspace members you invite.</li>
          <li><strong>A session cookie.</strong> A secure, HTTP-only cookie keeps you signed in. Your theme choice is saved in your browser&apos;s local storage.</li>
        </ul>

        <h2>What we do not do</h2>
        <ul>
          <li>No analytics, advertising, or third-party tracking scripts.</li>
          <li>No real GitHub, Slack, or AI model calls. They are simulated, so your workflow data is not sent to those services.</li>
          <li>Your data is not sold or shared.</li>
        </ul>

        <h2>Retention</h2>
        <p>The demo is configured to remove run details after 7 days and run summaries after 14 days. The operator may reset the demo at any time, which deletes all accounts and data. Do not enter real credentials or personal data in workflows.</p>

        <h2>Removal requests</h2>
        <p>To have your account removed, contact the demo operator at the developer email shown on Google&apos;s sign-in screen for this app.</p>
      </article>

      <footer><span>AN ENGINE FOR WHAT&apos;S NEXT.</span><a href="/">HOME</a></footer>
    </main>
  );
}
