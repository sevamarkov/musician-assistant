import type { Metadata } from "next"
import Link from "next/link"
import { AudioLines, Brush, Heart, Sparkles } from "lucide-react"

export const metadata: Metadata = {
  title: "About ReleaseBud",
  description:
    "Learn how ReleaseBud helps musicians build their artist identity and manage music releases.",
  alternates: {
    canonical: "https://releasebud.com/about",
  },
  openGraph: {
    title: "About ReleaseBud",
    description:
      "ReleaseBud helps musicians build their artist identity and manage music releases.",
    url: "https://releasebud.com/about",
    type: "website",
  },
}

const acknowledgments = [
  {
    name: "Ideogram",
    detail: "for helping turn creative direction into visual possibilities.",
  },
  {
    name: "OpenAI",
    detail: "for technology that helps artists shape ideas, stories, and release materials.",
  },
  {
    name: "Kling",
    detail: "for bringing motion and another dimension to release visuals.",
  },
]

export default function AboutPage() {
  return (
    <main className="min-h-[calc(100vh-2.75rem)] overflow-hidden bg-[#070A12] text-slate-100">
      <section className="relative border-b border-white/10 bg-[radial-gradient(circle_at_18%_10%,rgba(0,245,255,0.18),transparent_28%),radial-gradient(circle_at_84%_20%,rgba(255,216,77,0.1),transparent_24%),linear-gradient(135deg,#07111F_0%,#0A0D17_55%,#100A18_100%)] px-5 py-20 sm:px-8 sm:py-28">
        <div className="mx-auto max-w-5xl">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-cyan-200">About ReleaseBud</p>
          <h1 className="mt-5 max-w-4xl text-4xl font-semibold leading-tight tracking-tight text-white sm:text-5xl lg:text-6xl">
            Your music deserves more of your energy than the admin around it.
          </h1>
          <p className="mt-7 max-w-3xl text-xl leading-9 text-slate-300 sm:text-2xl sm:leading-10">
            ReleaseBud helps musicians build their artist identity and manage music releases.
          </p>
        </div>
      </section>

      <section className="px-5 py-20 sm:px-8 sm:py-24" aria-labelledby="why-releasebud">
        <div className="mx-auto grid max-w-5xl gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-amber-200">Why we&apos;re building it</p>
            <h2 id="why-releasebud" className="mt-4 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
              Keep the creative thread intact.
            </h2>
          </div>
          <div className="space-y-5 text-lg leading-8 text-slate-300">
            <p>
              A release asks artists to switch constantly between making music and managing everything around it: identity, copy, visuals, pitches, promotion, and timing. That work matters, but it should not pull you away from the reason you started.
            </p>
            <p>
              ReleaseBud brings those pieces into one guided workflow. The goal is simple: help independent artists move from finished track to thoughtful release with more clarity, consistency, and room to create.
            </p>
          </div>
        </div>

        <div className="mx-auto mt-14 grid max-w-5xl gap-4 sm:grid-cols-3">
          {[
            { icon: Sparkles, title: "Artist-first", copy: "Your sound, story, and identity stay at the center." },
            { icon: AudioLines, title: "Music-informed", copy: "Track insights help strengthen release decisions." },
            { icon: Brush, title: "Made to connect", copy: "Each release asset can feel like part of one idea." },
          ].map(({ icon: Icon, title, copy }) => (
            <article key={title} className="rounded-3xl border border-white/10 bg-white/[0.035] p-6">
              <Icon className="h-6 w-6 text-cyan-200" aria-hidden="true" />
              <h3 className="mt-5 text-lg font-semibold text-white">{title}</h3>
              <p className="mt-2 leading-7 text-slate-400">{copy}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="border-y border-white/10 bg-[#090D18] px-5 py-20 sm:px-8 sm:py-24" aria-labelledby="acknowledgments">
        <div className="mx-auto max-w-5xl">
          <Heart className="h-7 w-7 text-rose-200" aria-hidden="true" />
          <p className="mt-5 text-sm font-semibold uppercase tracking-[0.18em] text-rose-200">With appreciation</p>
          <h2 id="acknowledgments" className="mt-4 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            The technology helping ReleaseBud grow
          </h2>
          <p className="mt-5 max-w-3xl text-lg leading-8 text-slate-300">
            We&apos;re grateful to the teams building tools that make ReleaseBud&apos;s creative workflow possible.
          </p>

          <div className="mt-10 grid gap-4 sm:grid-cols-3">
            {acknowledgments.map((provider) => (
              <article key={provider.name} className="rounded-2xl border border-white/10 bg-white/[0.035] p-5">
                <h3 className="font-semibold text-white">{provider.name}</h3>
                <p className="mt-2 leading-7 text-slate-400">{provider.detail}</p>
              </article>
            ))}
          </div>

          <article className="mt-4 rounded-3xl border border-cyan-200/20 bg-[linear-gradient(135deg,rgba(34,211,238,0.1),rgba(255,255,255,0.025))] p-6 sm:p-8">
            <h3 className="text-xl font-semibold text-white">A special thank-you to Cyanite</h3>
            <p className="mt-3 max-w-3xl text-lg leading-8 text-slate-300">
              Cyanite&apos;s music intelligence technology supports ReleaseBud&apos;s audio analysis and has been especially valuable during our early development. We deeply appreciate the foundation it gives us for building more useful, music-aware tools for artists.
            </p>
          </article>
        </div>
      </section>

      <section className="px-5 py-20 text-center sm:px-8 sm:py-24">
        <div className="mx-auto max-w-3xl">
          <h2 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">Want to say hello?</h2>
          <p className="mx-auto mt-4 max-w-2xl text-lg leading-8 text-slate-300">
            We&apos;d love to hear what you&apos;re creating and how ReleaseBud could help.
          </p>
          <Link href="/contact" className="mt-8 inline-flex rounded-full bg-cyan-200 px-7 py-3 text-sm font-bold text-slate-950 shadow-[0_18px_45px_rgba(0,245,255,0.2)] transition hover:scale-[1.02] hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-200">
            Contact ReleaseBud
          </Link>
        </div>
      </section>
    </main>
  )
}
