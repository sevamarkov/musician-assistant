export default function DashboardHeader() {
  return (
    <section className="relative">
      <div className="relative left-1/2 right-1/2 -mx-[50vw] w-screen overflow-hidden border-y border-white/10 bg-gradient-to-r from-[color:var(--brand-primary,#00F5FF)]/35 via-[color:var(--brand-secondary,#6C63FF)]/25 to-[color:var(--brand-accent,#FFD84D)]/30 px-5 py-16 shadow-[0_25px_60px_rgba(0,0,0,0.35)] transition-colors duration-500 md:px-8 md:py-20">
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(120deg,rgba(255,255,255,0.16),transparent_30%,transparent_70%,color-mix(in_srgb,var(--brand-accent,#FFD84D)_18%,transparent))]" />
      </div>
    </section>
  )
}
