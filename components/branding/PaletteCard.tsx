import { BrandPalette } from "@/types/branding"

type PaletteCardProps = {
  palette: BrandPalette
  selected: boolean
  onSelect: (palette: BrandPalette) => void
}

export default function PaletteCard({ palette, selected, onSelect }: PaletteCardProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={() => onSelect(palette)}
      className={`group rounded-2xl border p-4 text-left shadow-[0_18px_45px_rgba(0,0,0,0.22)] transition-all duration-300 hover:-translate-y-1 ${
        selected
          ? "border-[var(--brand-accent)] bg-[color:var(--brand-primary)/0.16] ring-2 ring-[var(--brand-accent)]/40"
          : "border-white/10 bg-white/5 hover:border-white/25 hover:bg-white/10"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h4 className="text-sm font-semibold text-white">{palette.name}</h4>
          <p className="mt-1 text-xs text-slate-300">Mood: {palette.mood}</p>
        </div>
        {selected && (
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--brand-accent)] text-xs text-[var(--brand-accent-foreground)]">
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="m5 12 4 4L19 6" />
            </svg>
          </span>
        )}
      </div>

      <div className="mt-5 flex items-center gap-3">
        {palette.colors.map((color) => (
          <span
            key={color}
            className="h-10 w-10 rounded-full shadow-[0_10px_25px_rgba(0,0,0,0.35)] transition-transform duration-300 group-hover:scale-110"
            style={{ backgroundColor: color }}
            aria-hidden="true"
          />
        ))}
      </div>
    </button>
  )
}
