import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Privacy Policy | ReleaseBud",
  description: "ReleaseBud privacy information for early access signups and music release planning users.",
  alternates: {
    canonical: "https://releasebud.com/privacy",
  },
}

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-[#070A12] px-5 py-24 text-slate-100 sm:px-8">
      <article className="mx-auto max-w-3xl rounded-[2rem] border border-white/10 bg-white/[0.04] p-8 shadow-[0_30px_90px_rgba(0,0,0,0.35)] sm:p-12">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-cyan-200">Privacy</p>
        <h1 className="mt-4 text-4xl font-semibold tracking-tight text-white sm:text-5xl">Privacy Policy</h1>
        <div className="mt-6 space-y-5 leading-8 text-slate-300">
          <p>
            ReleaseBud collects early access signup information, including name, email, and optional artist or social profile links, so we can contact interested musicians about product access and launch updates.
          </p>
          <p>
            ReleaseBud is designed for music release planning, artist branding, playlist pitching, and release promotion workflows. We do not sell early access signup information.
          </p>
          <p>
            For privacy questions or data requests, contact{" "}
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
