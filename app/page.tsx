import type { Metadata } from "next"
import EarlyAccessForm from "@/components/home/EarlyAccessForm"
import {
  AudioLines,
  BadgeCheck,
  Brush,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  PartyPopper,
  FileText,
  Headphones,
  Image as ImageIcon,
  Megaphone,
  PenLine,
  Play,
  Radio,
  Sparkles,
  Video,
  Wand2,
} from "lucide-react"

const releaseTasks = [
  { label: "Audio analysis", state: "Done", icon: AudioLines },
  { label: "Song description", state: "Ready", icon: FileText },
  { label: "Album artwork", state: "In progress", icon: ImageIcon },
  { label: "Playlist pitch", state: "Next", icon: Radio },
]

const problemItems = [
  "writing bios and song descriptions",
  "preparing artwork, banners, and Spotify assets",
  "planning social posts and campaign moments",
  "pitching playlists without sounding generic",
  "staying on schedule while everything keeps moving",
  "making the release look professional everywhere",
]

const solutionCards = [
  {
    title: "Artist branding",
    copy: "Shape bios, identity, palette, and release language around the artist behind the music.",
    icon: BadgeCheck,
  },
  {
    title: "Audio analysis",
    copy: "Use track data to guide descriptions, moods, playlist fit, and creative decisions.",
    icon: AudioLines,
  },
  {
    title: "Song description",
    copy: "Turn track story, mood, and analysis into polished copy for streaming and promo.",
    icon: PenLine,
  },
  {
    title: "Album art & banners",
    copy: "Generate release visuals that feel connected to the artist’s brand and campaign.",
    icon: Brush,
  },
  {
    title: "Spotify Canvas",
    copy: "Prepare motion ideas and Canvas-ready source assets for short visual loops.",
    icon: Video,
  },
  {
    title: "Playlist pitching",
    copy: "Build Spotify editorial pitch recommendations and review independent playlist matches.",
    icon: Headphones,
  },
  {
    title: "Social content ideas",
    copy: "Create angles for posts, stories, captions, and rollout moments without staring at a blank page.",
    icon: Megaphone,
  },
  {
    title: "Release timeline",
    copy: "Follow a guided launch plan with tasks that unlock as the release package comes together.",
    icon: CalendarClock,
  },
]

const workflow = [
  {
    step: "01",
    title: "Set up your artist profile",
    copy: "Give ReleaseBud the context it needs: your sound, story, branding, goals, and location.",
  },
  {
    step: "02",
    title: "Upload your track",
    copy: "Start a release project, add the audio, and let analysis turn the song into useful release data.",
  },
  {
    step: "03",
    title: "Build the release package",
    copy: "Move through descriptions, visuals, playlist pitching, Canvas prep, social ideas, and launch tasks.",
  },
]

const highlights = [
  "AI-generated artist bios and branding direction",
  "Cyanite-powered audio analysis already integrated",
  "Song descriptions based on track story and audio data",
  "Release timeline with locked and unlocked task flow",
  "Artwork and banner generation for release visuals",
  "Spotify Canvas preparation and future generation support",
  "Playlist pitching and release campaign support",
]

const faqItems = [
  {
    question: "What is ReleaseBud?",
    answer:
      "ReleaseBud is an AI-powered music release planner and promotion assistant for independent artists. It helps musicians organize release timelines, artist branding, Spotify assets, playlist pitching materials, social content ideas, and music marketing tasks in one guided workflow.",
  },
  {
    question: "How does ReleaseBud help musicians?",
    answer:
      "ReleaseBud helps musicians save time on release prep by turning a song into a structured launch package. Artists can upload a track, review audio analysis, create release copy, plan promotion tasks, prepare visuals, and keep music marketing work organized before launch day.",
  },
  {
    question: "Can ReleaseBud help with Spotify releases?",
    answer:
      "Yes. ReleaseBud is built to support Spotify release preparation, including Spotify editorial pitch recommendations, playlist pitching research, Spotify Canvas planning, song descriptions, artwork, banners, and release promotion tasks.",
  },
  {
    question: "Who is ReleaseBud for?",
    answer:
      "ReleaseBud is for independent musicians, producers, composers, sync creators, bands, and artists who want a clearer release strategy without spending all their creative time managing promotion details.",
  },
  {
    question: "What does Early Access include?",
    answer:
      "Early Access gives first users a chance to try ReleaseBud before the public launch, help shape the product, and provide feedback on music release planning, artist branding, Spotify assets, playlist pitching, and promotion workflows.",
  },
]

const siteUrl = "https://releasebud.com"
const pageDescription =
  "ReleaseBud helps independent musicians plan releases, create branding assets, prepare Spotify materials, pitch playlists, and organize music marketing campaigns and release promotions."

export const metadata: Metadata = {
  title: "ReleaseBud | AI Music Release & Promotion Assistant",
  description: pageDescription,
  alternates: {
    canonical: siteUrl,
  },
  openGraph: {
    title: "ReleaseBud | AI Music Release & Promotion Assistant",
    description: pageDescription,
    url: siteUrl,
    siteName: "ReleaseBud",
    type: "website",
    images: [
      {
        url: "/opengraph-image",
        width: 1200,
        height: 630,
        alt: "ReleaseBud music release planning and promotion assistant",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "ReleaseBud | AI Music Release & Promotion Assistant",
    description: pageDescription,
    images: ["/opengraph-image"],
  },
}

export default function Home() {
  const structuredData = [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: "ReleaseBud",
      url: siteUrl,
      logo: `${siteUrl}/opengraph-image`,
      description: pageDescription,
    },
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: "ReleaseBud",
      url: siteUrl,
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: faqItems.map((item) => ({
        "@type": "Question",
        name: item.question,
        acceptedAnswer: {
          "@type": "Answer",
          text: item.answer,
        },
      })),
    },
  ]

  return (
    <main className="min-h-screen overflow-hidden bg-[#070A12] text-slate-100">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />
      <HeroSection />
      <ProblemSection />
      <SolutionSection />
      <WorkflowSection />
      <HighlightsSection />
      <EmotionalSection />
      <EarlyAccessSection />
      <FaqSection />
      <FinalCtaSection />
    </main>
  )
}

function HeroSection() {
  return (
    <section className="relative min-h-screen border-b border-white/10 bg-[radial-gradient(circle_at_20%_10%,rgba(0,245,255,0.22),transparent_28%),radial-gradient(circle_at_82%_22%,rgba(255,216,77,0.14),transparent_26%),linear-gradient(135deg,#07111F_0%,#0A0D17_50%,#100A18_100%)] px-5 py-6 sm:px-8 lg:px-10">
      <div className="relative z-10 mx-auto flex min-h-[calc(100vh-88px)] max-w-7xl items-center py-16">
        <div className="max-w-3xl xl:max-w-[40rem] 2xl:max-w-[42rem]">
          <p className="inline-flex rounded-full border border-cyan-200/25 bg-cyan-300/10 px-4 py-2 text-sm font-semibold text-cyan-100">
            Release prep for independent musicians
          </p>
          <div className="mt-5 inline-flex flex-wrap items-center gap-3 rounded-full border border-amber-200/30 bg-amber-200/10 px-4 py-2 text-sm font-bold text-amber-100 shadow-[0_0_32px_rgba(251,191,36,0.12)]">
            <PartyPopper className="h-4 w-4" aria-hidden="true" />
            Grand Opening: Tuesday, August 4, 2026
          </div>
          <h1 className="mt-7 max-w-[42rem] text-4xl font-semibold leading-[1.04] tracking-tight text-white sm:text-5xl lg:text-[3.55rem] xl:text-[3.25rem] 2xl:text-[3.45rem]">
            ReleaseBud: AI-Powered Music Release & Promotion Assistant for Independent Artists
          </h1>
          <p className="mt-6 max-w-[40rem] text-lg leading-8 text-slate-300 sm:text-xl">
            ReleaseBud helps you turn every song into a complete music release package: artist branding, song descriptions, visuals, Spotify release assets, playlist pitching, social media ideas, and music marketing tasks, so you can focus on what you&apos;re here to do: make music.
          </p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <a href="#early-access" className="inline-flex items-center justify-center rounded-full bg-cyan-200 px-6 py-3 text-sm font-bold text-slate-950 shadow-[0_18px_45px_rgba(0,245,255,0.25)] transition hover:scale-[1.02] hover:bg-white">
              Join Early Access
            </a>
            <a href="#workflow" className="inline-flex items-center justify-center rounded-full border border-white/15 bg-white/[0.04] px-6 py-3 text-sm font-bold text-white transition hover:border-amber-200/50 hover:bg-white/[0.08]">
              See how it works
            </a>
          </div>
        </div>

        <div className="pointer-events-none absolute right-0 top-3 hidden w-[600px] rotate-[-1.5deg] 2xl:right-[-1.5rem] 2xl:w-[650px] xl:block">
          <ReleaseDashboardVisual />
        </div>
      </div>

      <div className="relative z-10 -mt-12 pb-12 xl:hidden">
        <ReleaseDashboardVisual />
      </div>
    </section>
  )
}

function ReleaseDashboardVisual() {
  return (
    <div className="rounded-[2rem] border border-white/12 bg-slate-950/72 p-4 shadow-[0_40px_110px_rgba(0,0,0,0.55)] backdrop-blur-xl">
      <div className="rounded-[1.4rem] border border-white/10 bg-[#0B1020] p-5">
        <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-200">Release Project</p>
            <p className="mt-1 text-xl font-semibold text-white">Midnight Signal</p>
          </div>
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[linear-gradient(135deg,#00F5FF,#FFD84D_58%,#F472B6)] text-slate-950">
            <Play className="h-7 w-7 fill-current" aria-hidden="true" />
          </div>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-[180px_minmax(0,1fr)]">
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Launch date</p>
            <p className="mt-2 text-2xl font-semibold text-white">Aug 4</p>
            <p className="mt-2 text-sm text-slate-400">23 days to release</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Package progress</p>
              <span className="text-sm font-semibold text-emerald-200">62%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-white/10">
              <div className="h-full w-[62%] rounded-full bg-gradient-to-r from-cyan-200 via-violet-300 to-amber-200" />
            </div>
            <p className="mt-3 text-sm text-slate-400">Branding, analysis, visuals, pitch, and rollout tasks in one place.</p>
          </div>
        </div>

        <div className="mt-5 grid gap-3">
          {releaseTasks.map((task) => {
            const Icon = task.icon

            return (
              <div key={task.label} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-slate-950/70 p-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-200/25 bg-cyan-200/10 text-cyan-100">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-white">{task.label}</p>
                  <p className="text-sm text-slate-500">Release package task</p>
                </div>
                <span className="rounded-full border border-white/12 px-3 py-1 text-xs font-semibold text-slate-300">{task.state}</span>
              </div>
            )
          })}
        </div>

        <div className="mt-6 flex justify-center">
          <div className="relative h-24 w-full max-w-lg">
            <div className="absolute left-8 right-8 top-6 h-px bg-gradient-to-r from-cyan-200 via-white/30 to-amber-200" />
            {["Upload", "Artwork", "Pitch", "Release"].map((label, index) => (
              <div key={label} className="absolute top-0 flex -translate-x-1/2 flex-col items-center" style={{ left: `${8 + index * 28}%` }}>
                <span className="relative z-10 flex h-12 w-12 items-center justify-center rounded-full border border-white/15 bg-[#0B1020] text-xs font-bold text-white shadow-[0_0_24px_rgba(0,245,255,0.14)]">
                  {index + 1}
                </span>
                <span className="mt-2 rounded-full border border-white/10 bg-[#182033] px-3 py-1 text-xs font-semibold text-slate-200 shadow-[0_8px_18px_rgba(0,0,0,0.25)]">
                  {label}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

function ProblemSection() {
  return (
    <section className="bg-[#090D18] px-5 py-24 sm:px-8">
      <div className="mx-auto grid max-w-7xl gap-10 lg:grid-cols-[0.95fr_1.05fr] lg:items-center">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-amber-200">The modern release problem</p>
            <h2 className="mt-4 text-3xl font-semibold tracking-tight text-white sm:text-5xl">
            Plan Your Music Release
          </h2>
          <p className="mt-5 text-lg leading-8 text-slate-300">
            Releasing music independently now means much more than uploading a song. Independent artists are expected to be musicians, designers, copywriters, campaign managers, playlist researchers, and social strategists, often in the same week they are trying to finish the music.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {problemItems.map((item) => (
            <div key={item} className="rounded-2xl border border-white/10 bg-white/[0.035] p-4 text-slate-300">
              <CheckCircle2 className="mb-3 h-5 w-5 text-amber-200" aria-hidden="true" />
              {item}
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

function SolutionSection() {
  return (
    <section id="features" className="border-y border-white/10 bg-[#070A12] px-5 py-24 sm:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="max-w-3xl">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-cyan-200">Delegate the release prep</p>
          <h2 className="mt-4 text-3xl font-semibold tracking-tight text-white sm:text-5xl">
            Create Better Spotify Release Assets
          </h2>
          <p className="mt-5 text-lg leading-8 text-slate-300">
            Bring the song. ReleaseBud helps build launch materials around it, step by step, so your Spotify release, playlist pitching, artwork, banners, Canvas ideas, and release promotions feel coherent, professional, and ready to share.
          </p>
        </div>
        <div className="mt-12 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {solutionCards.map((card) => {
            const Icon = card.icon

            return (
              <article key={card.title} className="rounded-2xl border border-white/10 bg-white/[0.035] p-5 transition hover:-translate-y-1 hover:border-cyan-200/35 hover:bg-white/[0.055]">
                <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-cyan-200/25 bg-cyan-200/10 text-cyan-100">
                  <Icon className="h-6 w-6" aria-hidden="true" />
                </span>
                <h3 className="mt-5 text-lg font-semibold text-white">{card.title}</h3>
                <p className="mt-3 text-sm leading-6 text-slate-400">{card.copy}</p>
              </article>
            )
          })}
        </div>
      </div>
    </section>
  )
}

function WorkflowSection() {
  return (
    <section id="workflow" className="bg-[#0A0D17] px-5 py-24 sm:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="mx-auto max-w-3xl text-center">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-violet-200">How it works</p>
          <h2 className="mt-4 text-3xl font-semibold tracking-tight text-white sm:text-5xl">
            Simplify Music Marketing
          </h2>
        </div>
        <div className="mt-12 grid gap-5 lg:grid-cols-3">
          {workflow.map((item) => (
            <article key={item.step} className="rounded-3xl border border-white/10 bg-slate-950/55 p-6">
              <p className="text-5xl font-semibold text-transparent [-webkit-text-stroke:1px_rgba(103,232,249,0.65)]">{item.step}</p>
              <h3 className="mt-6 text-xl font-semibold text-white">{item.title}</h3>
              <p className="mt-3 leading-7 text-slate-400">{item.copy}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}

function HighlightsSection() {
  return (
    <section className="bg-[#070A12] px-5 py-24 sm:px-8">
      <div className="mx-auto grid max-w-7xl gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-emerald-200">Built for real release work</p>
          <h2 className="mt-4 text-3xl font-semibold tracking-tight text-white sm:text-5xl">
            Built for Independent Artists
          </h2>
          <p className="mt-5 text-lg leading-8 text-slate-300">
            ReleaseBud uses your artist profile, track story, audio data, visuals, and timeline tasks together, so each asset gets stronger as your music release marketing workflow develops.
          </p>
        </div>
        <div className="rounded-3xl border border-white/10 bg-white/[0.035] p-5 sm:p-7">
          <div className="grid gap-3">
            {highlights.map((highlight) => (
              <div key={highlight} className="flex items-start gap-3 rounded-2xl bg-slate-950/60 p-4">
                <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-emerald-200" aria-hidden="true" />
                <p className="text-slate-300">{highlight}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}

function EmotionalSection() {
  return (
    <section className="border-y border-white/10 bg-[linear-gradient(135deg,#111827,#07111F_52%,#160F19)] px-5 py-24 sm:px-8">
      <div className="mx-auto max-w-5xl text-center">
        <Wand2 className="mx-auto h-10 w-10 text-amber-200" aria-hidden="true" />
        <h2 className="mt-6 text-3xl font-semibold tracking-tight text-white sm:text-5xl">
          You were not destined to spend your best creative hours formatting promo text.
        </h2>
        <p className="mx-auto mt-6 max-w-3xl text-lg leading-8 text-slate-300">
          Or chasing playlist links. Or guessing what to post. Or rebuilding the same launch checklist from memory every time. ReleaseBud handles the release prep so your energy stays with the music.
        </p>
      </div>
    </section>
  )
}

function EarlyAccessSection() {
  return (
    <section id="early-access" className="border-b border-white/10 bg-[#090D18] px-5 py-24 sm:px-8">
      <div className="mx-auto grid max-w-7xl gap-10 lg:grid-cols-[0.95fr_1.05fr] lg:items-center">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-cyan-200">Early Access</p>
          <h2 className="mt-4 text-3xl font-semibold tracking-tight text-white sm:text-5xl">
            Want to be one of the first ReleaseBud users?
          </h2>
          <div className="mt-6 rounded-[1.75rem] border border-amber-200/25 bg-[radial-gradient(circle_at_18%_20%,rgba(251,191,36,0.22),transparent_30%),linear-gradient(135deg,rgba(255,255,255,0.075),rgba(255,255,255,0.025))] p-5 shadow-[0_24px_70px_rgba(251,191,36,0.1)]">
            <div className="flex items-start gap-4">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-amber-200/30 bg-amber-200/15 text-amber-100">
                <PartyPopper className="h-6 w-6" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-semibold uppercase tracking-[0.16em] text-amber-100">Grand Opening</p>
                <p className="mt-1 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">Tuesday, August 4, 2026</p>
                <p className="mt-2 text-sm leading-6 text-amber-50/80">
                  Early access signups will help shape the final stretch before ReleaseBud opens its doors.
                </p>
              </div>
            </div>
          </div>
          <p className="mt-5 text-lg leading-8 text-slate-300">
            We&apos;re opening ReleaseBud to a small group of independent musicians, producers, and composers who want to save time on release prep, branding, visuals, playlist pitching, and promo tasks. Join the early access list and help shape the product before the public launch.
          </p>
          <div className="mt-8 grid gap-3 sm:grid-cols-3">
            {["Independent artists", "Producers", "Composers"].map((label) => (
              <div key={label} className="rounded-2xl border border-white/10 bg-white/[0.035] px-4 py-3 text-sm font-semibold text-slate-300">
                {label}
              </div>
            ))}
          </div>
        </div>

        <EarlyAccessForm />
      </div>
    </section>
  )
}

function FaqSection() {
  return (
    <section className="border-b border-white/10 bg-[#070A12] px-5 py-24 sm:px-8">
      <div className="mx-auto max-w-4xl">
        <div className="text-center">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-violet-200">Frequently Asked Questions</p>
          <h2 className="mt-4 text-3xl font-semibold tracking-tight text-white sm:text-5xl">
            Frequently Asked Questions
          </h2>
          <p className="mx-auto mt-5 max-w-2xl text-lg leading-8 text-slate-300">
            A quick guide to how ReleaseBud helps with music release planning, Spotify assets, playlist pitching, and independent artist marketing.
          </p>
        </div>

        <div className="mt-10 grid gap-3">
          {faqItems.map((item) => (
            <details key={item.question} className="group rounded-2xl border border-white/10 bg-white/[0.035] p-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-left text-lg font-semibold text-white outline-none transition group-open:text-cyan-100 focus-visible:ring-2 focus-visible:ring-cyan-200/60">
                {item.question}
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/10 bg-slate-950/60 text-cyan-100 transition group-open:rotate-45">
                  +
                </span>
              </summary>
              <p className="mt-4 leading-7 text-slate-300">{item.answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  )
}

function FinalCtaSection() {
  return (
    <section className="bg-[#070A12] px-5 py-24 sm:px-8">
      <div className="mx-auto max-w-4xl rounded-[2rem] border border-white/10 bg-white/[0.04] p-8 text-center shadow-[0_30px_90px_rgba(0,0,0,0.35)] sm:p-12">
        <ClipboardList className="mx-auto h-10 w-10 text-cyan-200" aria-hidden="true" />
        <h2 className="mt-6 text-3xl font-semibold tracking-tight text-white sm:text-5xl">
          Give your next release a better launch.
        </h2>
        <p className="mx-auto mt-5 max-w-2xl text-lg leading-8 text-slate-300">
          Build the assets, plan the timeline, shape the pitch, and show up prepared without doing every piece alone.
        </p>
        <a href="#early-access" className="mt-8 inline-flex rounded-full bg-cyan-200 px-7 py-3 text-sm font-bold text-slate-950 shadow-[0_18px_45px_rgba(0,245,255,0.22)] transition hover:scale-[1.02] hover:bg-white">
          Join Early Access
        </a>
        <p className="mt-5 text-sm text-slate-500">ReleaseBud is built for independent musicians, producers, composers, sync creators, and artists.</p>
      </div>
    </section>
  )
}
