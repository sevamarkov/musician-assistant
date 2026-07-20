type BrandingChecklistProps = {
  colorsCompleted: boolean
  logoCompleted: boolean
  biographyCompleted: boolean
  bannerCompleted: boolean
  onOpenColors: () => void
  onOpenLogo: () => void
  onOpenBiography: () => void
  onOpenBanner: () => void
  expanded?: boolean
  onExpandedChange?: (expanded: boolean) => void
}

export default function BrandingChecklist({
  colorsCompleted,
  logoCompleted,
  biographyCompleted,
  bannerCompleted,
  onOpenColors,
  onOpenLogo,
  onOpenBiography,
  onOpenBanner,
  expanded = false,
  onExpandedChange,
}: BrandingChecklistProps) {
  const allCompleted = colorsCompleted && logoCompleted && biographyCompleted && bannerCompleted
  const steps = [
    {
      label: "Colors",
      checked: colorsCompleted,
      active: true,
      onClick: onOpenColors,
      lockedReason: "",
    },
    {
      label: "Logo",
      checked: logoCompleted,
      active: colorsCompleted,
      onClick: onOpenLogo,
      lockedReason: "Complete Colors first",
    },
    {
      label: "Biography",
      checked: biographyCompleted,
      active: colorsCompleted && logoCompleted,
      onClick: onOpenBiography,
      lockedReason: "Complete Logo first",
    },
    {
      label: "Banner",
      checked: bannerCompleted,
      active: colorsCompleted && logoCompleted && biographyCompleted,
      onClick: onOpenBanner,
      lockedReason: "Complete Biography first",
    },
  ]
  const completedCount = steps.filter((step) => step.checked).length
  const nextStep = steps.find((step) => !step.checked)

  if (allCompleted) {
    return (
      <details
        open={expanded}
        onToggle={(event) => onExpandedChange?.(event.currentTarget.open)}
        className="group rounded-2xl border border-[var(--brand-accent)]/20 bg-white/5 shadow-[0_16px_45px_rgba(0,0,0,0.22)] backdrop-blur"
      >
        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--brand-accent)] text-[var(--brand-accent-foreground)]">
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="m5 12 4 4L19 6" />
              </svg>
            </span>
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.2em] text-[var(--brand-accent)]">Branding complete</p>
              <h2 className="text-base font-semibold text-white">Artist identity is ready</h2>
            </div>
          </div>
          <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 transition group-open:rotate-180" aria-hidden="true">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.25">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </span>
        </summary>

        <div className="space-y-3 border-t border-white/10 px-5 pb-5 pt-1">
          {steps.map((step) => (
            <ChecklistRow
              key={step.label}
              checked={step.checked}
              label={step.label}
              onClick={step.onClick}
              active={step.active}
              lockedReason={step.lockedReason}
            />
          ))}
        </div>
      </details>
    )
  }

  return (
    <section className="rounded-3xl border border-white/10 bg-white/5 p-5 shadow-[0_20px_60px_rgba(0,0,0,0.3)] backdrop-blur md:p-7">
      <div className="mb-6">
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-[var(--brand-accent)]">Branding</p>
        <h2 className="mt-2 text-2xl font-semibold tracking-tight text-white">Build your artist identity</h2>
        <p className="mt-2 max-w-2xl text-sm text-slate-300">
          Complete these steps in order so every branding tool can build on the decisions before it.
        </p>
        <p className="mt-3 text-xs text-slate-400">
          {completedCount} / {steps.length} complete{nextStep ? ` · Next: ${nextStep.label}` : ""}
        </p>
      </div>

      <div className="space-y-3">
        {steps.map((step) => (
          <ChecklistRow
            key={step.label}
            checked={step.checked}
            label={step.label}
            onClick={step.onClick}
            active={step.active}
            lockedReason={step.lockedReason}
          />
        ))}
      </div>
    </section>
  )
}

function ChecklistRow({
  checked,
  label,
  onClick,
  active = false,
  lockedReason = "",
}: {
  checked: boolean
  label: string
  onClick?: () => void
  active?: boolean
  lockedReason?: string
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
      <span className="text-xs text-slate-400">{active ? checked ? "Edit" : "Start" : lockedReason}</span>
    </button>
  )
}
