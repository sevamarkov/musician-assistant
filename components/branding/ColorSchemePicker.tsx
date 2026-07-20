import { BRAND_PALETTES, getPaletteGenreKey } from "@/lib/brandPalettes"
import { BrandPalette } from "@/types/branding"
import PaletteCard from "@/components/branding/PaletteCard"

type ColorSchemePickerProps = {
  genres: string[]
  selectedPaletteId: string | null
  onPreviewPalette: (palette: BrandPalette) => void
  onSave: () => void
  onBack: () => void
  saving?: boolean
  errorMessage?: string
}

const GENRE_DESCRIPTIONS: Record<string, string> = {
  pop: "Bright, memorable palettes built for hooks, social clips, and high-energy visuals.",
  hiphop: "Confident palettes with streetwear, nightlife, and cinematic edge.",
  edm: "Electric color systems for festival energy, motion graphics, and rave identity.",
  rock: "High-contrast palettes for loud guitars, live energy, and iconic stage presence.",
  indie: "Soft cinematic palettes for textured storytelling and intimate creator branding.",
  rnb: "Elegant palettes for emotional, late-night, and premium artist identity.",
  country: "Warm palettes for roots, storytelling, and organic Americana identity.",
  metal: "Dark, aggressive palettes for heavy, theatrical, and intense visual worlds.",
  jazz: "Sophisticated palettes for performance, lounge, and timeless musical identity.",
  universal: "Flexible creator palettes that work across genres and platforms.",
}

const SECONDARY_BUTTON_CLASS =
  "inline-flex items-center rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-sm font-medium text-slate-100 transition hover:border-white/25 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50"

export default function ColorSchemePicker({
  genres,
  selectedPaletteId,
  onPreviewPalette,
  onSave,
  onBack,
  saving = false,
  errorMessage = "",
}: ColorSchemePickerProps) {
  const genreKeys = Array.from(
    new Set(genres.map(getPaletteGenreKey).filter((key): key is string => Boolean(key)))
  ).filter((key) => key !== "universal")

  return (
    <section className="space-y-6">
      <div className="rounded-3xl border border-white/10 bg-white/5 p-5 shadow-[0_20px_60px_rgba(0,0,0,0.3)] backdrop-blur md:p-7">
        <button type="button" onClick={onBack} className={`mb-5 ${SECONDARY_BUTTON_CLASS}`}>
          Back to Branding
        </button>
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-[var(--brand-accent)]">Choose Your Color Scheme</p>
        <h2 className="mt-2 text-3xl font-semibold tracking-tight text-white">Shape the first impression of your artist brand.</h2>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-300">
          Pick a palette to preview it across your dashboard and save it to your artist brand.
        </p>
        {errorMessage && <p className="mt-4 text-sm text-amber-300">{errorMessage}</p>}
      </div>

      {genreKeys.length === 0 && (
        <div className="rounded-2xl border border-amber-300/20 bg-amber-300/10 p-4 text-sm text-amber-100">
          No genre-specific palettes matched your current profile genres, so start with the universal creator palettes below.
        </div>
      )}

      {genreKeys.map((genreKey) => (
        <PaletteSection
          key={genreKey}
          title={titleForGenre(genreKey)}
          description={GENRE_DESCRIPTIONS[genreKey]}
          palettes={BRAND_PALETTES[genreKey] ?? []}
          selectedPaletteId={selectedPaletteId}
          onPreviewPalette={onPreviewPalette}
        />
      ))}

      <PaletteSection
        title="Universal Creator Palettes"
        description={GENRE_DESCRIPTIONS.universal}
        palettes={BRAND_PALETTES.universal}
        selectedPaletteId={selectedPaletteId}
        onPreviewPalette={onPreviewPalette}
      />

      <div className="sticky bottom-4 flex justify-end">
        <button
          type="button"
          onClick={onSave}
          disabled={!selectedPaletteId || saving}
          className="rounded-2xl bg-[var(--brand-accent)] px-5 py-3 text-sm font-semibold text-[var(--brand-accent-foreground)] shadow-[0_20px_45px_rgba(0,0,0,0.35)] transition hover:scale-[1.02] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving ? "Saving..." : "Save Colors"}
        </button>
      </div>
    </section>
  )
}

function PaletteSection({
  title,
  description,
  palettes,
  selectedPaletteId,
  onPreviewPalette,
}: {
  title: string
  description: string
  palettes: BrandPalette[]
  selectedPaletteId: string | null
  onPreviewPalette: (palette: BrandPalette) => void
}) {
  return (
    <section>
      <div className="mb-4">
        <h3 className="text-xl font-semibold text-white">{title}</h3>
        <p className="mt-1 text-sm text-slate-300">{description}</p>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {palettes.map((palette) => (
          <PaletteCard
            key={palette.id}
            palette={palette}
            selected={selectedPaletteId === palette.id}
            onSelect={onPreviewPalette}
          />
        ))}
      </div>
    </section>
  )
}

function titleForGenre(genreKey: string): string {
  const labels: Record<string, string> = {
    pop: "Pop Palettes",
    hiphop: "Hip-Hop Palettes",
    edm: "EDM Palettes",
    rock: "Rock Palettes",
    indie: "Indie Palettes",
    rnb: "R&B Palettes",
    country: "Country Palettes",
    metal: "Metal Palettes",
    jazz: "Jazz Palettes",
  }
  return labels[genreKey] ?? `${genreKey} Palettes`
}
