import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "How it works | Automiq",
  description: "Architecture and run lifecycle of the Automiq workflow automation engine",
};

// Keep every statement here true to the code and architecture.md. This page is public.
const tiers = [
  {
    label: "Edge",
    arrow: "HTTPS",
    parts: [{ name: "Caddy", detail: "Automatic TLS certificates, security headers, and closed internal paths. The only public service." }],
  },
  {
    label: "Experience",
    arrow: "/api/v1 and /auth over the private network",
    parts: [{ name: "Next.js studio", detail: "React Flow canvas, inspector, approvals, and run timeline. Proxies API calls so the API is never exposed." }],
  },
  {
    label: "Control plane",
    arrow: "Start runs · signal approvals · read and write state",
    parts: [{ name: "FastAPI", detail: "OIDC sessions, workspace roles, graph validation, immutable publishing, signed webhooks, and approval decisions." }],
  },
  {
    label: "State",
    arrow: "Tasks and activities",
    parts: [
      { name: "PostgreSQL", detail: "Workflows, versions, runs, step events, audit log, and encrypted credentials." },
      { name: "Redis", detail: "Request rate limits and per-workspace active-run caps." },
      { name: "Temporal", detail: "Durable orchestration state, timers, retries, and signals." },
    ],
  },
  {
    label: "Execution plane",
    arrow: "",
    parts: [{ name: "Worker", detail: "Deterministic workflow code. Every side effect runs as an activity: connector actions, the LangGraph agent, approvals, and state projection." }],
  },
];

const lifecycle = [
  ["Draft", "Build the graph on the canvas. Saves use a revision check, so two editors cannot silently overwrite each other."],
  ["Publish", "The API validates the graph and stores an immutable version. Every run stays pinned to the version it started on, even after you publish again."],
  ["Trigger", "A manual run, signed webhook, schedule, or app event creates the run and an outbox record in one database transaction. A repeated delivery maps to the same run."],
  ["Start", "A dispatcher starts the Temporal workflow with an ID derived from the run. If it crashes and retries, Temporal rejects the duplicate and the start is reconciled."],
  ["Orchestrate", "The worker walks the graph. Workflow code stays deterministic; network, database, and model calls happen in activities with their own timeouts and retry policies."],
  ["AI agent", "LangGraph runs inside one activity with an allowlisted tool set, token, time, tool-call, and cost budgets, and a schema-checked output. Incident text is treated as data, never as instructions."],
  ["Approval", "The run waits on a durable timer for an authorized person. Rejection or timeout fails the run closed, and the model cannot approve its own action."],
  ["Action", "Connector actions retry up to three times. A per-step effect record lets a retry reuse a completed result instead of repeating it."],
  ["Inspect", "Each transition is written to PostgreSQL as an event. The studio streams events as they happen, resumes from its last cursor after a disconnect, and falls back to polling."],
];

const stack = [
  ["Interface", "Next.js 16, React 19, React Flow, TypeScript"],
  ["API", "FastAPI, SQLAlchemy (async), Alembic migrations, Pydantic"],
  ["Orchestration", "Temporal 1.27 with a Python worker"],
  ["AI agent", "LangGraph, bounded and provider-agnostic"],
  ["Data", "PostgreSQL 16, Redis 7"],
  ["Delivery", "Docker Compose, Caddy, OpenTelemetry, Playwright end-to-end tests"],
];

export default function HowItWorks() {
  return (
    <main className="shell">
      <header className="topbar">
        <a className="brand brand-link" href="/"><span className="brand-mark" aria-hidden="true">A</span><span>automiq</span></a>
        <a className="phase-label" href="/studio">OPEN STUDIO <span aria-hidden="true">↗</span></a>
      </header>

      <article className="doc" aria-labelledby="doc-title">
        <div className="eyebrow"><span className="eyebrow-dot" /> HOW IT WORKS</div>
        <h1 id="doc-title">Durable workflows, bounded agents.</h1>
        <p className="doc-lead">Automiq is a workflow automation engine. You draw a workflow, publish an immutable version, and every run executes durably on Temporal, with AI agents and human approvals as ordinary steps in the graph.</p>

        <nav className="doc-toc" aria-label="On this page">
          <a href="#architecture">Architecture</a><a href="#lifecycle">Life of a run</a><a href="#reliability">Reliability</a><a href="#security">Security</a><a href="#demo">This demo</a><a href="#stack">Stack</a>
        </nav>

        <section id="architecture" aria-labelledby="architecture-title">
          <h2 id="architecture-title">Architecture</h2>
          <p>The control plane decides what should run and who may run it. The execution plane runs it durably. Only the edge is reachable from the internet.</p>
          <ol className="tiers">
            {tiers.map((tier) => (
              <li key={tier.label} className="tier">
                <div className="tier-label">{tier.label}</div>
                <div className="tier-parts">
                  {tier.parts.map((part) => <div className="tier-part" key={part.name}><strong>{part.name}</strong><span>{part.detail}</span></div>)}
                </div>
                {tier.arrow && <div className="tier-arrow"><span aria-hidden="true">↓</span>{tier.arrow}</div>}
              </li>
            ))}
          </ol>
        </section>

        <section id="lifecycle" aria-labelledby="lifecycle-title">
          <h2 id="lifecycle-title">Life of a run</h2>
          <p>Follow the Incident triage starter: an agent classifies an incident, a condition routes it, and a critical incident waits for a person before the paging action runs.</p>
          <ol className="lifecycle">
            {lifecycle.map(([title, text], index) => (
              <li key={title}><span className="lifecycle-index" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span><div><h3>{title}</h3><p>{text}</p></div></li>
            ))}
          </ol>
        </section>

        <section id="reliability" aria-labelledby="reliability-title">
          <h2 id="reliability-title">Reliability</h2>
          <ul className="doc-list">
            <li><strong>Survives restarts.</strong> If the worker stops mid-run, Temporal replays the workflow and the run resumes where it left off. The end-to-end suite restarts the worker during a run to prove it.</li>
            <li><strong>Honest delivery semantics.</strong> Activities are at least once. Side effects use stable keys or reconciliation; Automiq does not claim exactly-once delivery to external services.</li>
            <li><strong>No duplicate runs from duplicate events.</strong> Webhooks are verified against the raw request bytes and deduplicated by delivery ID.</li>
            <li><strong>Pinned versions.</strong> Publishing never changes a run already in flight.</li>
          </ul>
        </section>

        <section id="security" aria-labelledby="security-title">
          <h2 id="security-title">Security</h2>
          <ul className="doc-list">
            <li><strong>Server-side authorization.</strong> Owner, editor, and viewer roles are checked on every request, scoped to the workspace. The UI is never the security boundary.</li>
            <li><strong>Sessions.</strong> OpenID Connect sign-in with a Secure, HTTP-only cookie and CSRF protection on every write.</li>
            <li><strong>Credentials.</strong> Integration secrets are encrypted with AES-GCM, resolved only inside the worker, and never sent to a model.</li>
            <li><strong>Private by default.</strong> The API, database, Redis, and Temporal live on a private network. Public mode refuses to start with unsafe settings.</li>
          </ul>
        </section>

        <section id="demo" aria-labelledby="demo-title">
          <h2 id="demo-title">In this demo</h2>
          <ul className="doc-list">
            <li><strong>Everything external is simulated.</strong> GitHub, Slack, and the AI model are stand-ins, so nothing you do reaches a real service or costs money.</li>
            <li><strong>Try both paths.</strong> The simulated model marks an incident critical when its title mentions an outage. Anything else is normal and skips the approval.</li>
            <li><strong>Shared and small.</strong> Runs are rate limited, each workspace has an active-run cap, and old run data is removed. See the <a href="/privacy">privacy notice</a>.</li>
          </ul>
        </section>

        <section id="stack" aria-labelledby="stack-title">
          <h2 id="stack-title">Stack</h2>
          <dl className="stack">
            {stack.map(([area, tools]) => <div key={area}><dt>{area}</dt><dd>{tools}</dd></div>)}
          </dl>
        </section>

        <div className="doc-cta">
          <a className="primary-link" href="/studio">Try it in the studio <span aria-hidden="true">↗</span></a>
          <a className="phase-label" href="https://github.com/vinaymoger1836/Automiq" rel="noopener noreferrer">SOURCE ON GITHUB <span aria-hidden="true">↗</span></a>
        </div>
      </article>

      <footer><span>AN ENGINE FOR WHAT&apos;S NEXT.</span><span><a href="/">HOME</a> · <a href="/privacy">PRIVACY</a></span></footer>
    </main>
  );
}
