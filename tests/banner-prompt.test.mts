import assert from "node:assert/strict"
import test from "node:test"
import { buildBannerGenerationInput } from "../lib/banner-prompt.ts"
import { buildIdeogramFormData } from "../lib/ideogram-request.ts"
import {
  getOwnedFinalAlbumArtPath,
  prepareAlbumArtStyleReference,
} from "../lib/banner-style-reference.ts"

test("puts the banner idea first and uses normalized, limited musical context", () => {
  const result = buildBannerGenerationInput({
    userIdea: "A silver train crossing a flooded city at blue hour",
    selectedChips: ["Cinematic", "Dreamy"],
    trackAnalysis: {
      genre_tags: ["electronicDance", "electronicDance"],
      subgenre_tags: ["deepHouse", "futureBass"],
      mood_tags: ["melancholic", "dreamy"],
      mood_advanced_tags: ["wistfulHope", "euphoric"],
      energy_level: "medium",
    },
  })

  assert.ok(result.prompt.startsWith("A silver train crossing a flooded city at blue hour."))
  assert.ok(result.prompt.includes("cinematic and dreamy"))
  assert.ok(result.prompt.includes("electronic dance and deep house"))
  assert.ok(result.prompt.includes("melancholic, dreamy, and wistful hope"))
  assert.equal(result.prompt.includes("electronicDance"), false)
  assert.equal(result.prompt.includes("Future Bass"), false)
  assert.equal(result.prompt.includes("Euphoric"), false)
})

test("builds a clean panoramic fallback and omits empty context", () => {
  const result = buildBannerGenerationInput({ selectedChips: ["Abstract"] })

  assert.ok(result.prompt.startsWith("An evocative panoramic abstract scene."))
  assert.ok(result.prompt.includes("distinctive horizontal focal image"))
  assert.ok(result.prompt.includes("protected central safe area"))
  assert.equal(result.prompt.includes("Unknown"), false)
  assert.equal(result.prompt.includes("[]"), false)
})

test("no-text control overrides every requested text option", () => {
  const result = buildBannerGenerationInput({
    userIdea: "A horizon of translucent glass",
    selectedChips: [
      "Must include artist/band name",
      "Must include song title",
      "Must include release date",
      "No text, visual only",
    ],
    artistName: "Nova Grey",
    releaseTitle: "After Midnight",
    formattedReleaseDate: "September 17, 2026",
  })

  for (const value of ["Nova Grey", "After Midnight", "September 17, 2026", "lettering"]) {
    assert.equal(result.prompt.includes(value), false)
  }
  assert.equal(result.negativePrompt, "banner mockup, frame, streaming interface, device screen, watermark, signature, readable words, letters, typography, signage, logos, cluttered composition, cropped important details")
})

test("quotes requested text once with the correct hierarchy and complete instruction", () => {
  const result = buildBannerGenerationInput({
    userIdea: "A horizon of translucent glass",
    selectedChips: [
      "Must include artist/band name",
      "Must include song title",
      "Must include release date",
    ],
    artistName: "Nova Grey",
    releaseTitle: "After Midnight",
    formattedReleaseDate: "September 17, 2026",
  })

  assert.ok(result.prompt.includes("“Nova Grey” once as the artist name"))
  assert.ok(result.prompt.includes("“After Midnight” once as the release title"))
  assert.ok(result.prompt.includes("“September 17, 2026” once as the release date"))
  assert.ok(result.prompt.includes("compact"))
  assert.ok(result.prompt.includes("secondary to imagery"))
  assert.equal((result.prompt.match(/Nova Grey/g) ?? []).length, 1)
  assert.equal(result.negativePrompt, "banner mockup, frame, streaming interface, device screen, watermark, signature, placeholder text, unrequested text, extra words, repeated text, illegible lettering, garbled typography, cluttered composition, cropped important details")
  assert.equal(result.negativePrompt.split(", ").includes("typography"), false)
})

test("allows an explicitly typography-led banner idea to override default restraint", () => {
  const result = buildBannerGenerationInput({
    userIdea: "A giant typography headline over a night skyline",
    selectedChips: ["Must include artist/band name"],
    artistName: "Nova Grey",
  })
  assert.ok(result.prompt.includes("typography-led imagery explicitly requested"))
})

test("control chips never leak into the user idea or visual direction", () => {
  const result = buildBannerGenerationInput({
    userIdea: "Use album art as inspiration\n\nCinematic\n\nA luminous forest",
    selectedChips: [
      "Use album art as inspiration",
      "Text must be integrated in banner environment",
      "include Spotify & other streaming platform logos",
      "Leave space for text",
      "Cinematic",
    ],
  })

  assert.ok(result.prompt.startsWith("A luminous forest."))
  assert.ok(result.prompt.includes("The visual direction is cinematic."))
  for (const control of [
    "Use album art as inspiration",
    "Text must be integrated",
    "Spotify",
    "streaming platform logos",
    "Leave space for text",
  ]) {
    assert.equal(result.prompt.includes(control), false)
  }
})

test("album-art relationship appears only when actual reference bytes are available", () => {
  const withReference = buildBannerGenerationInput({
    selectedChips: ["Use album art as inspiration"],
    hasAlbumArtReference: true,
  })
  assert.ok(withReference.prompt.includes("Echo the reference artwork’s visual language"))
  assert.ok(withReference.prompt.includes("distinct panoramic scene"))
  assert.equal(withReference.prompt.includes("storage path"), false)

  const missingReference = buildBannerGenerationInput({
    selectedChips: ["Use album art as inspiration"],
    hasAlbumArtReference: false,
  })
  assert.equal(missingReference.prompt.includes("reference artwork"), false)
})

test("removed metadata and selected logo never affect the prompt", () => {
  const base = {
    userIdea: "Soft shadows crossing a monumental concrete arch",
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
  const noLogo = buildBannerGenerationInput({
    ...base,
    branding: { color_scheme_name: "Midnight" },
  })
  const brandingWithLogo: Record<string, unknown> = {
    color_scheme_name: "Midnight",
    selected_logo_id: "hidden-logo",
  }
  const withLogo = buildBannerGenerationInput({ ...base, branding: brandingWithLogo })
  assert.equal(withLogo.prompt, noLogo.prompt)

  for (const forbidden of [
    "forbiddenGenre",
    "forbiddenVoice",
    "forbiddenGender",
    "forbiddenInstrument",
    "forbiddenCaption",
    "hidden-logo",
    "Track story",
    "Song description",
    "Artist type",
  ]) {
    assert.equal(withLogo.prompt.includes(forbidden), false)
  }
})

test("semantic shortening preserves typography, reference, and crop guidance", () => {
  const result = buildBannerGenerationInput({
    userIdea: Array.from({ length: 100 }, (_, index) => `scene${index}`).join(" "),
    selectedChips: [
      "Must include artist/band name",
      "Must include song title",
      "Must include release date",
      "Use album art as inspiration",
      "Cinematic",
      "Dreamy",
      "Abstract",
    ],
    artistName: "The Exact Artist",
    releaseTitle: "The Complete Title",
    formattedReleaseDate: "September 17, 2026",
    hasAlbumArtReference: true,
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
  assert.ok(result.prompt.startsWith("scene0 scene1"))
  assert.ok(result.prompt.includes("“The Exact Artist”"))
  assert.ok(result.prompt.includes("“The Complete Title”"))
  assert.ok(result.prompt.includes("compact environmental or material lettering treatment"))
  assert.ok(result.prompt.includes("secondary to imagery"))
  assert.ok(result.prompt.includes("Echo the reference artwork’s visual language"))
  assert.ok(result.prompt.includes("protected central safe area"))
  assert.equal(result.prompt.includes("melancholic"), false)
})

test("banner palette and style reference use documented multipart fields", () => {
  const input = buildBannerGenerationInput({
    branding: {
      color_scheme_colors: ["#ffffff", "D1D5DB", "bad", "#00bfff", ""],
    },
  })
  assert.deepEqual(input.colorPalette, {
    members: [
      { color_hex: "#FFFFFF" },
      { color_hex: "#D1D5DB" },
      { color_hex: "#00BFFF" },
    ],
  })
  assert.equal(input.prompt.includes("#FFFFFF"), false)

  const referenceBlob = new Blob(["reference"], { type: "image/webp" })
  const formData = buildIdeogramFormData({
    prompt: input.prompt,
    aspectRatio: "16x9",
    count: 2,
    styleType: "AUTO",
    negativePrompt: input.negativePrompt,
    colorPalette: input.colorPalette,
    styleReferenceImages: [{ blob: referenceBlob, filename: "album-art-reference.webp" }],
  })
  assert.equal(formData.get("aspect_ratio"), "16x9")
  assert.equal(formData.get("style_type"), "AUTO")
  assert.equal(formData.get("color_palette"), JSON.stringify(input.colorPalette))
  assert.equal(formData.getAll("style_reference_images").length, 1)

  const fallbackForm = buildIdeogramFormData({
    prompt: "Fallback",
    aspectRatio: "16x9",
    count: 2,
  })
  assert.equal(fallbackForm.get("style_reference_images"), null)
})

test("album-art bytes are accepted only for an owned completed final image", async () => {
  const validPath = "user-1/release-1/artwork/final-abc.webp"
  assert.equal(getOwnedFinalAlbumArtPath({
    userId: "user-1",
    releaseId: "release-1",
    status: "completed",
    storagePath: validPath,
  }), validPath)

  for (const candidate of [
    { status: "pending", storagePath: validPath },
    { status: "completed", storagePath: "other-user/release-1/artwork/final-abc.webp" },
    { status: "completed", storagePath: "user-1/other-release/artwork/final-abc.webp" },
    { status: "completed", storagePath: "user-1/release-1/artwork/temp/abc.webp" },
  ]) {
    assert.equal(getOwnedFinalAlbumArtPath({
      userId: "user-1",
      releaseId: "release-1",
      ...candidate,
    }), null)
  }

  const prepared = await prepareAlbumArtStyleReference(
    new Blob(["image"], { type: "application/octet-stream" }),
    validPath
  )
  assert.equal(prepared?.blob.type, "image/webp")
  assert.equal(prepared?.filename, "album-art-reference.webp")
  assert.equal(await prepareAlbumArtStyleReference(
    new Blob(["image"], { type: "text/plain" }),
    validPath
  ), null)
  assert.equal(await prepareAlbumArtStyleReference(
    new Blob([], { type: "image/webp" }),
    validPath
  ), null)
})
