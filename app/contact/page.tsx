import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Contact ReleaseBud",
  description: "Contact ReleaseBud about early access, music release planning, and independent artist marketing workflows.",
  alternates: {
    canonical: "https://releasebud.com/contact",
  },
}

export default function ContactPage() {
  return (
    <main className="min-h-screen bg-[#070A12] px-5 py-24 text-slate-100 sm:px-8">
      <section className="mx-auto max-w-3xl rounded-[2rem] border border-white/10 bg-white/[0.04] p-8 shadow-[0_30px_90px_rgba(0,0,0,0.35)] sm:p-12">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-cyan-200">Contact</p>
        <h1 className="mt-4 text-4xl font-semibold tracking-tight text-white sm:text-5xl">Talk to ReleaseBud</h1>
        <p className="mt-5 text-lg leading-8 text-slate-300">
          Have a question about early access, music release planning, Spotify release assets, playlist pitching, or independent artist marketing? Reach us at{" "}
          <a className="font-semibold text-cyan-100 underline decoration-cyan-200/40 underline-offset-4" href="mailto:hello@releasebud.com">
            hello@releasebud.com
          </a>
          .
        </p>
      </section>
    </main>
  )
}
