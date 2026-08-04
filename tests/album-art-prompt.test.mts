import assert from "node:assert/strict"
import test from "node:test"
import { buildAlbumArtGenerationInput } from "../lib/album-art-prompt.ts"
import { buildIdeogramFormData } from "../lib/ideogram-request.ts"

test("puts the user artwork idea first and builds natural normalized context", () => {
  const result = buildAlbumArtGenerationInput({
    userIdea: "A lone red umbrella floating above a rain-soaked city",
    selectedChips: ["Cinematic", "Dreamy"],
    trackAnalysis: {
      genre_tags: ["electronicDance", "electronicDance", "rnb"],
      subgenre_tags: ["deepHouse", "futureBass"],
      mood_tags: ["melancholic", "dreamy"],
      mood_advanced_tags: ["wistfulHope", "dreamy"],
      energy_level: "medium",
    },
  })

  assert.ok(result.prompt.startsWith("A lone red umbrella floating above a rain-soaked city."))
  assert.ok(result.prompt.includes("cinematic and dreamy"))
  assert.ok(result.prompt.includes("electronic dance and R&B"))
  assert.ok(result.prompt.includes("melancholic, dreamy, and wistful hope"))
  assert.ok(result.prompt.includes("medium energy"))
  assert.equal(result.prompt.includes("deepHouse"), false)
  assert.equal(result.prompt.includes("electronicDance"), false)
  assert.equal((result.prompt.match(/electronic dance/g) ?? []).length, 1)
})

test("builds a restrained fallback without awkward empty values", () => {
  const result = buildAlbumArtGenerationInput({
    selectedChips: ["Abstract"],
    trackAnalysis: { mood_tags: ["serene"] },
  })

  assert.ok(result.prompt.startsWith("An evocative abstract composition."))
  assert.ok(result.prompt.includes("a serene atmosphere"))
  assert.equal(result.prompt.includes("Unknown"), false)
  assert.equal(result.prompt.includes("[]"), false)
  assert.equal(result.prompt.includes("  "), false)
})

test("quotes requested text early with hierarchy and excludes unrequested words", () => {
  const result = buildAlbumArtGenerationInput({
    userIdea: "A glass moon suspended over dark water",
    selectedChips: ["Must include artist/band name", "Must include release title"],
    artistName: "Nova Grey",
    releaseTitle: "After Midnight",
  })

  assert.ok(result.prompt.indexOf("“Nova Grey”") < 220)
  assert.ok(result.prompt.indexOf("“After Midnight”") < 250)
  assert.ok(result.prompt.includes("artist name"))
  assert.ok(result.prompt.includes("release title"))
  assert.ok(result.prompt.includes("compact"))
  assert.ok(result.prompt.includes("secondary to imagery"))
  assert.ok(result.prompt.includes("full-width lettering"))
  assert.equal(result.negativePrompt, "album-cover mockup, frame, streaming interface, device screen, watermark, signature, placeholder text, unrequested text, extra words, repeated text, illegible lettering, garbled typography, cluttered composition")
  assert.equal(result.negativePrompt.includes("readable words"), false)
  assert.equal(result.negativePrompt.split(", ").includes("typography"), false)

  const withoutText = buildAlbumArtGenerationInput({
    userIdea: "A glass moon suspended over dark water",
    selectedChips: [],
    artistName: "Nova Grey",
    releaseTitle: "After Midnight",
  })
  assert.equal(withoutText.prompt.includes("Nova Grey"), false)
  assert.equal(withoutText.prompt.includes("After Midnight"), false)
  assert.equal(withoutText.negativePrompt, "album-cover mockup, frame, streaming interface, device screen, watermark, signature, readable words, letters, typography, signage, logos, cluttered composition")
})

test("allows an explicitly typography-led idea to override the default restraint", () => {
  const result = buildAlbumArtGenerationInput({
    userIdea: "A giant typography-led headline composition",
    selectedChips: ["Must include artist/band name"],
    artistName: "Nova Grey",
  })
  assert.ok(result.prompt.includes("typography-led imagery explicitly requested"))
  assert.equal(result.prompt.includes("full-width lettering"), false)
})

test("removed metadata and selected logo never affect the positive prompt", () => {
  const shared = {
    userIdea: "A small illuminated doorway in a concrete wall",
    artistName: "Hidden Artist",
    releaseTitle: "Hidden Title",
    selectedChips: [],
    trackAnalysis: {
      genre_tags: ["ambient"],
      advanced_genre_tags: ["forbiddenGenre"],
      voice_presence_profile: "forbiddenVoice",
      predominant_voice_gender: "forbiddenGender",
      instrument_tags: ["forbiddenInstrument"],
      transformer_caption: "forbiddenCaption",
    },
  }
  const withoutLogo = buildAlbumArtGenerationInput({
    ...shared,
    branding: { color_scheme_name: "Midnight" },
  })
  const brandingWithIgnoredLogo: Record<string, unknown> = {
    color_scheme_name: "Midnight",
    selected_logo_id: "must-not-affect-output",
  }
  const withLogo = buildAlbumArtGenerationInput({
    ...shared,
    branding: brandingWithIgnoredLogo,
  })

  assert.equal(withLogo.prompt, withoutLogo.prompt)
  for (const forbidden of [
    "Hidden Artist",
    "Hidden Title",
    "forbiddenGenre",
    "forbiddenVoice",
    "forbiddenGender",
    "forbiddenInstrument",
    "forbiddenCaption",
    "logo",
    "Track story",
    "Song description",
    "Artist type",
  ]) {
    assert.equal(withLogo.prompt.includes(forbidden), false, `unexpected: ${forbidden}`)
  }
})

test("deduplicates and conservatively limits tags, chips, and prompt length", () => {
  const result = buildAlbumArtGenerationInput({
    userIdea: Array.from({ length: 100 }, (_, index) => `detail${index}`).join(" "),
    selectedChips: ["Minimalist", "Cinematic", "Abstract", "Surreal", "Not a real chip"],
    trackAnalysis: {
      genre_tags: ["rock", "rock", "indieRock"],
      subgenre_tags: ["postRock", "artRock"],
      mood_tags: ["warm", "warm", "hopeful"],
      mood_advanced_tags: ["nostalgic", "euphoric"],
    },
  })

  assert.ok(result.prompt.split(/\s+/).length <= 130)
  assert.ok(result.prompt.endsWith("."))
  assert.equal(result.prompt.includes("surreal"), false)
  assert.equal(result.prompt.includes("Not a real chip"), false)
  assert.equal(result.prompt.includes("Post Rock"), false)
  assert.equal(result.prompt.includes("Euphoric"), false)
})

test("shortens by semantic priority without cutting typography or composition", () => {
  const longIdea = Array.from({ length: 100 }, (_, index) => `visual${index}`).join(" ")
  const result = buildAlbumArtGenerationInput({
    userIdea: longIdea,
    selectedChips: [
      "Must include artist/band name",
      "Must include release title",
      "Cinematic",
      "Dreamy",
      "Abstract",
    ],
    artistName: "The Exact Artist Name",
    releaseTitle: "The Complete Release Title",
    branding: {
      color_scheme_name: "Electric Night",
      color_scheme_mood: "high contrast and nocturnal",
    },
    trackAnalysis: {
      mood_tags: ["melancholic", "dreamy", "nostalgic"],
      genre_tags: ["electronicDance", "deepHouse"],
      energy_level: "medium",
    },
  })

  assert.ok(result.prompt.split(/\s+/).length <= 130)
  assert.ok(result.prompt.startsWith("visual0 visual1"))
  assert.equal(result.prompt.includes("visual54"), false)
  assert.ok(result.prompt.includes("“The Exact Artist Name”"))
  assert.ok(result.prompt.includes("“The Complete Release Title”"))
  assert.ok(result.prompt.includes("compact environmental or material lettering treatment"))
  assert.ok(result.prompt.includes("secondary to imagery"))
  assert.ok(result.prompt.includes("The visual direction is cinematic, dreamy, and abstract."))
  assert.ok(result.prompt.includes("Use the Electric Night palette"))
  assert.ok(result.prompt.includes("A strong square composition with a clear focal point, balanced negative space, rich visual detail, and clarity at thumbnail size."))
  assert.equal(result.prompt.includes("melancholic"), false)
})

test("uses only valid normalized colors in the documented color_palette member structure", () => {
  const result = buildAlbumArtGenerationInput({
    branding: {
      color_scheme_name: "Electric Night",
      color_scheme_mood: "high contrast and nocturnal",
      color_scheme_colors: ["#00f5ff", "6C63FF", "invalid", "#00F5FF", "#12345", "#FFD84D"],
    },
  })

  assert.deepEqual(result.colorPalette, {
    members: [
      { color_hex: "#00F5FF" },
      { color_hex: "#6C63FF" },
      { color_hex: "#FFD84D" },
    ],
  })
  assert.equal(result.prompt.includes("#00F5FF"), false)
  assert.ok(result.prompt.includes("Electric Night"))
  assert.ok(result.prompt.includes("high contrast and nocturnal"))
})

test("shared Ideogram form serialization is backward-compatible and optional", () => {
  const existingCaller = buildIdeogramFormData({
    prompt: "Existing caller prompt",
    aspectRatio: "4x5",
    count: 1,
  })
  assert.equal(existingCaller.get("negative_prompt"), null)
  assert.equal(existingCaller.get("color_palette"), null)
  assert.equal(existingCaller.get("style_type"), "DESIGN")
  assert.equal(existingCaller.get("magic_prompt"), "AUTO")

  const albumArt = buildIdeogramFormData({
    prompt: "Album prompt",
    aspectRatio: "1x1",
    count: 2,
    negativePrompt: "watermark",
    colorPalette: { members: [{ color_hex: "#112233" }] },
  })
  assert.equal(albumArt.get("negative_prompt"), "watermark")
  assert.equal(albumArt.get("color_palette"), JSON.stringify({
    members: [{ color_hex: "#112233" }],
  }))

  const invalidPalette = buildAlbumArtGenerationInput({
    branding: { color_scheme_colors: ["", "not-a-color", "#12345", "#GGGGGG"] },
  })
  assert.equal(invalidPalette.colorPalette, undefined)
  const emptyPaletteForm = buildIdeogramFormData({
    prompt: invalidPalette.prompt,
    aspectRatio: "1x1",
    count: 2,
    colorPalette: invalidPalette.colorPalette,
  })
  assert.equal(emptyPaletteForm.get("color_palette"), null)
})
