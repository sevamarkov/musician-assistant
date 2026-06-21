type BrandingChecklistProps = {
  colorsCompleted: boolean
  logoCompleted: boolean
  biographyCompleted: boolean
  onOpenColors: () => void
  onOpenLogo: () => void
  onOpenBiography: () => void
}

export default function BrandingChecklist({
  colorsCompleted,
  logoCompleted,
  biographyCompleted,
  onOpenColors,
  onOpenLogo,
  onOpenBiography,
}: BrandingChecklistProps) {
  return (
    <section className="rounded-3xl border border-white/10 bg-white/5 p-5 shadow-[0_20px_60px_rgba(0,0,0,0.3)] backdrop-blur md:p-7">
      <div className="mb-6">
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-[var(--brand-accent)]">Branding</p>
        <h2 className="mt-2 text-2xl font-semibold tracking-tight text-white">Build your artist identity</h2>
        <p className="mt-2 max-w-2xl text-sm text-slate-300">
          Start with the core pieces of your visual world. We will add more brand tools here as the workspace grows.
        </p>
      </div>

      <div className="space-y-3">
        <ChecklistRow checked={colorsCompleted} label="Colors" onClick={onOpenColors} active />
        <ChecklistRow checked={logoCompleted} label="Logo" onClick={onOpenLogo} active />
        <ChecklistRow checked={biographyCompleted} label="Biography" onClick={onOpenBiography} active />
      </div>
    </section>
  )
}

function ChecklistRow({
  checked,
  label,
  onClick,
  active = false,
}: {
  checked: boolean
  label: string
  onClick?: () => void
  active?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!active}
      className="flex w-full items-center justify-between rounded-2xl border border-white/10 bg-white/5 px-4 py-4 text-left transition hover:border-[var(--brand-accent)]/50 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-55"
    >
      <div className="flex items-center gap-3">
        <span className={`flex h-6 w-6 items-center justify-center rounded-md border ${checked ? "border-[var(--brand-accent)] bg-[var(--brand-accent)] text-[var(--brand-accent-foreground)]" : "border-white/25 bg-white/5 text-transparent"}`}>
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.5">
            <path d="m5 12 4 4L19 6" />
          </svg>
        </span>
        <span className="text-sm font-medium text-slate-100">{label}</span>
      </div>
      {active && <span className="text-xs text-slate-400">Open</span>}
    </button>
  )
}
