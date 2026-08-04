import type { Metadata } from "next"
import { ArrowUpRight, Camera, Mail, MessageCircle, Play } from "lucide-react"

export const metadata: Metadata = {
  title: "Contact ReleaseBud",
  description:
    "Contact ReleaseBud with artist questions, partnership ideas, product feedback, or support inquiries.",
  alternates: {
    canonical: "https://releasebud.com/contact",
  },
  openGraph: {
    title: "Contact ReleaseBud",
    description:
      "Say hello to ReleaseBud about artist questions, partnership ideas, feedback, or support.",
    url: "https://releasebud.com/contact",
    type: "website",
  },
}

const socialLinks = [
  { name: "Instagram", handle: "@releasebud", href: "https://instagram.com/releasebud", icon: Camera },
  { name: "X", handle: "@releasebud", href: "https://x.com/releasebud", icon: MessageCircle },
  { name: "YouTube", handle: "@releasebud", href: "https://www.youtube.com/@releasebud", icon: Play },
]

export default function ContactPage() {
  return (
    <main className="min-h-[calc(100vh-2.75rem)] overflow-hidden bg-[#070A12] text-slate-100">
      <section className="relative px-5 py-20 sm:px-8 sm:py-28">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_25%_12%,rgba(0,245,255,0.17),transparent_30%),radial-gradient(circle_at_82%_32%,rgba(167,139,250,0.11),transparent_26%)]" />
        <div className="relative mx-auto max-w-5xl">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-cyan-200">Contact</p>
          <h1 className="mt-5 max-w-3xl text-4xl font-semibold leading-tight tracking-tight text-white sm:text-5xl lg:text-6xl">
            Let&apos;s talk about what you&apos;re building.
          </h1>
          <p className="mt-6 max-w-3xl text-lg leading-8 text-slate-300 sm:text-xl sm:leading-9">
            Whether you&apos;re an artist with a release on the way, exploring a partnership, sharing feedback, or looking for support, you&apos;re welcome here.
          </p>

          <div className="mt-14 grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
            <a href="mailto:hi@releasebud.com" className="group rounded-[2rem] border border-cyan-200/20 bg-[linear-gradient(135deg,rgba(34,211,238,0.12),rgba(255,255,255,0.035))] p-7 shadow-[0_30px_90px_rgba(0,0,0,0.3)] transition hover:border-cyan-200/45 hover:bg-cyan-200/[0.13] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-200 sm:p-9">
              <div className="flex items-start justify-between gap-4">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-cyan-200/20 bg-cyan-200/10 text-cyan-100">
                  <Mail className="h-6 w-6" aria-hidden="true" />
                </span>
                <ArrowUpRight className="h-5 w-5 text-slate-500 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-cyan-100" aria-hidden="true" />
              </div>
              <p className="mt-9 text-sm font-semibold uppercase tracking-[0.16em] text-cyan-200">Email us</p>
              <h2 className="mt-2 break-words text-2xl font-semibold tracking-tight text-white sm:text-3xl">hi@releasebud.com</h2>
              <p className="mt-4 max-w-lg leading-7 text-slate-300">
                Send us a note and include any context that will help us point you in the right direction.
              </p>
            </a>

            <div className="rounded-[2rem] border border-white/10 bg-white/[0.035] p-7 sm:p-9">
              <h2 className="text-2xl font-semibold tracking-tight text-white">Find ReleaseBud</h2>
              <p className="mt-3 leading-7 text-slate-400">Follow along for product updates, creative ideas, and release support.</p>
              <div className="mt-7 grid gap-3">
                {socialLinks.map(({ name, handle, href, icon: Icon }) => (
                  <a
                    key={name}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex items-center gap-4 rounded-2xl border border-white/10 bg-slate-950/55 p-4 transition hover:border-cyan-200/30 hover:bg-white/[0.06] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200"
                    aria-label={`${name} (${handle}) — opens in a new tab`}
                  >
                    <Icon className="h-5 w-5 shrink-0 text-cyan-200" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold text-white">{name}</span>
                      <span className="block text-sm text-slate-500">{handle}</span>
                    </span>
                    <ArrowUpRight className="h-4 w-4 text-slate-500 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-white" aria-hidden="true" />
                  </a>
                ))}
              </div>
            </div>
          </div>

          <p className="mt-10 text-center text-sm leading-6 text-slate-500">
            We read every message and will get back to you as soon as we can.
          </p>
        </div>
      </section>
    </main>
  )
}
