import { BrandPalette } from "@/types/branding"

export const BRAND_PALETTES: Record<string, BrandPalette[]> = {
  pop: [
    { id: "pop_neon_candy", name: "Neon Candy", mood: "Viral, playful, youthful", colors: ["#FF4FA3", "#6C63FF", "#FFD84D"], genre: "pop" },
    { id: "pop_modern_sunset", name: "Modern Sunset", mood: "Emotional but commercial", colors: ["#FF7A59", "#FFB5A7", "#5B5FEE"], genre: "pop" },
    { id: "pop_clean_future", name: "Clean Future Pop", mood: "Sleek, futuristic", colors: ["#FFFFFF", "#111827", "#00E5FF"], genre: "pop" },
    { id: "pop_bubblegum_dream", name: "Bubblegum Dream", mood: "Dreamy, hyperpop-friendly", colors: ["#FF77C8", "#A78BFA", "#7DF9FF"], genre: "pop" },
    { id: "pop_festival", name: "Festival Pop", mood: "Summer anthem energy", colors: ["#FF3366", "#00D1B2", "#FFE66D"], genre: "pop" },
    { id: "pop_luxury", name: "Luxury Pop", mood: "Chart-ready premium branding", colors: ["#0F172A", "#EAB308", "#F8FAFC"], genre: "pop" },
  ],
  hiphop: [
    { id: "hiphop_trap_luxury", name: "Trap Luxury", mood: "Wealth, status, confidence", colors: ["#0B0B0F", "#D4AF37", "#7C3AED"], genre: "hiphop" },
    { id: "hiphop_urban_chrome", name: "Urban Chrome", mood: "Aggressive, industrial", colors: ["#1F2937", "#C0C0C0", "#EF4444"], genre: "hiphop" },
    { id: "hiphop_underground_smoke", name: "Underground Smoke", mood: "Raw underground energy", colors: ["#111111", "#4B5563", "#22C55E"], genre: "hiphop" },
    { id: "hiphop_streetwear", name: "Modern Streetwear", mood: "Fashion-forward identity", colors: ["#F5F5F5", "#111827", "#F97316"], genre: "hiphop" },
    { id: "hiphop_dark_neon", name: "Dark Neon", mood: "Nightlife, cyber-trap", colors: ["#0F172A", "#FF006E", "#00F5D4"], genre: "hiphop" },
    { id: "hiphop_cinematic", name: "Cinematic Rap", mood: "Storytelling, emotional rap", colors: ["#3B0A45", "#D97706", "#F3F4F6"], genre: "hiphop" },
  ],
  edm: [
    { id: "edm_cyber_rave", name: "Cyber Rave", mood: "Festival visuals", colors: ["#00F5FF", "#FF00A8", "#0B0F1A"], genre: "edm" },
    { id: "edm_synthwave", name: "Synthwave Sunset", mood: "Retro-futuristic", colors: ["#FF5F6D", "#845EC2", "#00C9A7"], genre: "edm" },
    { id: "edm_ultraviolet", name: "Ultra Violet", mood: "Dark club energy", colors: ["#6D28D9", "#111827", "#22D3EE"], genre: "edm" },
    { id: "edm_white_noise", name: "White Noise", mood: "Minimal techno aesthetic", colors: ["#FFFFFF", "#D1D5DB", "#00BFFF"], genre: "edm" },
    { id: "edm_acid_pulse", name: "Acid Pulse", mood: "Hard EDM, rave culture", colors: ["#39FF14", "#FF3131", "#1A1A1A"], genre: "edm" },
    { id: "edm_cosmic_drift", name: "Cosmic Drift", mood: "Melodic electronic", colors: ["#1E3A8A", "#9333EA", "#F43F5E"], genre: "edm" },
  ],
  rock: [
    { id: "rock_classic", name: "Classic Rock", mood: "Timeless rock branding", colors: ["#111111", "#B91C1C", "#E5E7EB"], genre: "rock" },
    { id: "rock_desert", name: "Desert Rock", mood: "Analog warmth", colors: ["#78350F", "#DC2626", "#FBBF24"], genre: "rock" },
    { id: "rock_alternative", name: "Alternative Rock", mood: "Indie-alt crossover", colors: ["#1F2937", "#14B8A6", "#F59E0B"], genre: "rock" },
    { id: "rock_stadium", name: "Stadium Anthem", mood: "Large-scale energetic", colors: ["#0F172A", "#EF4444", "#F8FAFC"], genre: "rock" },
    { id: "rock_grunge", name: "Grunge Fade", mood: "90s grunge authenticity", colors: ["#4B5563", "#365314", "#92400E"], genre: "rock" },
    { id: "rock_gothic", name: "Gothic Rock", mood: "Dark theatrical identity", colors: ["#000000", "#6B21A8", "#991B1B"], genre: "rock" },
  ],
  indie: [
    { id: "indie_vinyl_coffee", name: "Vinyl Coffee", mood: "Cozy, introspective", colors: ["#6F4E37", "#D6C6B8", "#4B5563"], genre: "indie" },
    { id: "indie_bedroom_pop", name: "Bedroom Pop", mood: "Emotional, youthful", colors: ["#F9A8D4", "#93C5FD", "#E5E7EB"], genre: "indie" },
    { id: "indie_forest_tape", name: "Forest Tape", mood: "Organic storytelling", colors: ["#355E3B", "#A3B18A", "#DAD7CD"], genre: "indie" },
    { id: "indie_film_grain", name: "Film Grain", mood: "Cinematic nostalgia", colors: ["#1E293B", "#A16207", "#CBD5E1"], genre: "indie" },
    { id: "indie_dream_haze", name: "Dream Haze", mood: "Dream-pop aesthetic", colors: ["#818CF8", "#C084FC", "#F5F3FF"], genre: "indie" },
    { id: "indie_scandinavian", name: "Scandinavian Minimal", mood: "Sophisticated minimalism", colors: ["#FFFFFF", "#D1D5DB", "#111827"], genre: "indie" },
  ],
  rnb: [
    { id: "rnb_velvet_night", name: "Velvet Night", mood: "Intimate and emotional", colors: ["#1E1B4B", "#9333EA", "#F5D0FE"], genre: "rnb" },
    { id: "rnb_gold_smoke", name: "Gold Smoke", mood: "Premium timeless", colors: ["#111827", "#D4AF37", "#F3F4F6"], genre: "rnb" },
    { id: "rnb_rose_mood", name: "Rose Mood", mood: "Romantic and soft", colors: ["#881337", "#FDA4AF", "#F9FAFB"], genre: "rnb" },
    { id: "rnb_neo_soul", name: "Neo Soul Earth", mood: "Organic and soulful", colors: ["#7C2D12", "#84CC16", "#E7E5E4"], genre: "rnb" },
    { id: "rnb_midnight_blue", name: "Midnight Blue", mood: "Late-night emotional vibe", colors: ["#172554", "#38BDF8", "#E2E8F0"], genre: "rnb" },
    { id: "rnb_modern_luxury", name: "Modern Luxury", mood: "Streaming-era R&B", colors: ["#0F172A", "#E879F9", "#FAFAF9"], genre: "rnb" },
  ],
  country: [
    { id: "country_rustic", name: "Rustic Americana", mood: "Traditional warmth", colors: ["#92400E", "#FBBF24", "#F3F4F6"], genre: "country" },
    { id: "country_nashville", name: "Nashville Night", mood: "Modern crossover", colors: ["#1E293B", "#B45309", "#E5E7EB"], genre: "country" },
    { id: "country_wildwest", name: "Wild West", mood: "Cinematic western identity", colors: ["#7C2D12", "#365314", "#D6D3D1"], genre: "country" },
    { id: "country_campfire", name: "Folk Campfire", mood: "Acoustic intimacy", colors: ["#78350F", "#F59E0B", "#FEF3C7"], genre: "country" },
    { id: "country_mountain", name: "Mountain Air", mood: "Nature-inspired optimism", colors: ["#1D4ED8", "#86EFAC", "#F8FAFC"], genre: "country" },
    { id: "country_vintage", name: "Vintage Vinyl", mood: "Retro folk authenticity", colors: ["#44403C", "#B08968", "#FAF7F2"], genre: "country" },
  ],
  metal: [
    { id: "metal_inferno", name: "Inferno", mood: "Heavy and destructive", colors: ["#000000", "#DC2626", "#71717A"], genre: "metal" },
    { id: "metal_frostbite", name: "Frostbite", mood: "Scandinavian black metal", colors: ["#111827", "#93C5FD", "#E5E7EB"], genre: "metal" },
    { id: "metal_apocalypse", name: "Apocalypse", mood: "Cinematic doom metal", colors: ["#3F3F46", "#7F1D1D", "#F59E0B"], genre: "metal" },
    { id: "metal_industrial", name: "Industrial Steel", mood: "Industrial aggression", colors: ["#1F2937", "#9CA3AF", "#EF4444"], genre: "metal" },
    { id: "metal_occult", name: "Occult Ritual", mood: "Mystical darkness", colors: ["#2E1065", "#991B1B", "#F5F3FF"], genre: "metal" },
    { id: "metal_toxic", name: "Toxic Core", mood: "Modern heavy-core branding", colors: ["#14532D", "#000000", "#A3A3A3"], genre: "metal" },
  ],
  jazz: [
    { id: "jazz_blue_note", name: "Blue Note", mood: "Elegant jazz lounge", colors: ["#1E3A8A", "#D4AF37", "#F5F5F4"], genre: "jazz" },
    { id: "jazz_vinyl_lounge", name: "Vinyl Lounge", mood: "Vintage sophistication", colors: ["#3F3F46", "#92400E", "#E7E5E4"], genre: "jazz" },
    { id: "jazz_noir", name: "Noir Club", mood: "Midnight jazz atmosphere", colors: ["#111827", "#7C3AED", "#F3F4F6"], genre: "jazz" },
    { id: "jazz_symphony", name: "Symphony Hall", mood: "Orchestral prestige", colors: ["#1F2937", "#C2410C", "#FAFAF9"], genre: "jazz" },
    { id: "jazz_golden_sax", name: "Golden Sax", mood: "Luxurious performance branding", colors: ["#CA8A04", "#0F172A", "#CBD5E1"], genre: "jazz" },
    { id: "jazz_minimal_piano", name: "Minimal Piano", mood: "Refined minimalist identity", colors: ["#FFFFFF", "#111111", "#A1A1AA"], genre: "jazz" },
  ],
  universal: [
    { id: "creator_spotify", name: "Spotify Modern", mood: "Streaming-native branding", colors: ["#1DB954", "#191414", "#FFFFFF"], genre: "universal" },
    { id: "creator_cinematic", name: "Cinematic Creator", mood: "Professional creator brand", colors: ["#0F172A", "#F59E0B", "#F8FAFC"], genre: "universal" },
    { id: "creator_genz", name: "Gen-Z Minimal", mood: "Modern social-first identity", colors: ["#FFFFFF", "#111827", "#A855F7"], genre: "universal" },
  ],
}

export function findBrandPalette(id: string | null): BrandPalette | null {
  if (!id) return null
  return Object.values(BRAND_PALETTES).flat().find((palette) => palette.id === id) ?? null
}

export function findBrandPaletteByDetails(name: string | null | undefined, mood: string | null | undefined, colors: unknown): BrandPalette | null {
  if (!name || !mood || !Array.isArray(colors)) return null

  const normalizedColors = colors.filter((color): color is string => typeof color === "string")
  return Object.values(BRAND_PALETTES)
    .flat()
    .find((palette) =>
      palette.name === name &&
      palette.mood === mood &&
      palette.colors.length === normalizedColors.length &&
      palette.colors.every((color, index) => color.toLowerCase() === normalizedColors[index]?.toLowerCase())
    ) ?? null
}

export function getPaletteGenreKey(genre: string): string | null {
  const normalized = genre.toLowerCase().replace(/&/g, "and")
  if (normalized.includes("pop")) return "pop"
  if (normalized.includes("hip-hop") || normalized.includes("hip hop") || normalized.includes("rap") || normalized.includes("trap") || normalized.includes("drill")) return "hiphop"
  if (normalized.includes("electronic") || normalized.includes("edm") || normalized.includes("house") || normalized.includes("techno") || normalized.includes("drum")) return "edm"
  if (normalized.includes("rock") || normalized.includes("punk") || normalized.includes("grunge")) return "rock"
  if (normalized.includes("indie") || normalized.includes("singer-songwriter") || normalized.includes("folk")) return "indie"
  if (normalized.includes("rnb") || normalized.includes("r&b") || normalized.includes("soul")) return "rnb"
  if (normalized.includes("country") || normalized.includes("americana") || normalized.includes("bluegrass")) return "country"
  if (normalized.includes("metal")) return "metal"
  if (normalized.includes("jazz") || normalized.includes("classical") || normalized.includes("orchestral") || normalized.includes("instrumental")) return "jazz"
  return null
}
