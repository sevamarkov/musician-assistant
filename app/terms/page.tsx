import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Terms | ReleaseBud",
  description: "ReleaseBud terms information for early access and music release planning users.",
  alternates: {
    canonical: "https://releasebud.com/terms",
  },
}

export default function TermsPage() {
  return (
    <main className="min-h-screen bg-[#070A12] px-5 py-24 text-slate-100 sm:px-8">
      <article className="mx-auto max-w-3xl rounded-[2rem] border border-white/10 bg-white/[0.04] p-8 shadow-[0_30px_90px_rgba(0,0,0,0.35)] sm:p-12">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-cyan-200">Terms</p>
        <h1 className="mt-4 text-4xl font-semibold tracking-tight text-white sm:text-5xl">Terms of Use</h1>
        <div className="mt-6 space-y-5 leading-8 text-slate-300">
          <p>
            ReleaseBud is currently preparing for early access. Public launch features, availability, and supported music release workflows may change as the product develops.
          </p>
          <p>
            Early access users should use ReleaseBud as a creative assistant for release planning, artist branding, Spotify release preparation, playlist pitching, and music promotion support.
          </p>
          <p>
            Questions about ReleaseBud terms can be sent to{" "}
            <a className="font-semibold text-cyan-100 underline decoration-cyan-200/40 underline-offset-4" href="mailto:hello@releasebud.com">
              hello@releasebud.com
            </a>
            .
          </p>
        </div>
      </article>
    </main>
  )
}
