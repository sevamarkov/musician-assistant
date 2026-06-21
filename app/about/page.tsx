import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "About ReleaseBud",
  description: "Learn about ReleaseBud, an AI-powered music release planning and promotion assistant for independent artists.",
  alternates: {
    canonical: "https://releasebud.com/about",
  },
}

export default function AboutPage() {
  return (
    <main className="min-h-screen bg-[#070A12] px-5 py-24 text-slate-100 sm:px-8">
      <section className="mx-auto max-w-3xl rounded-[2rem] border border-white/10 bg-white/[0.04] p-8 shadow-[0_30px_90px_rgba(0,0,0,0.35)] sm:p-12">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-cyan-200">About</p>
        <h1 className="mt-4 text-4xl font-semibold tracking-tight text-white sm:text-5xl">Built for the release work around the music</h1>
        <p className="mt-5 text-lg leading-8 text-slate-300">
          ReleaseBud helps independent musicians, producers, composers, and artists plan releases, prepare Spotify assets, organize playlist pitching, shape artist branding, and build music marketing workflows without losing momentum.
        </p>
      </section>
    </main>
  )
}
