import assert from "node:assert/strict"
import test from "node:test"
import {
  buildDeterministicHighlights,
  countInstrumentPresence,
  getNormalizationAction,
  limitInstrumentPresenceGroups,
  normalizeInstrumentPresence,
  normalizeMusicalKey,
  normalizeMusicLabel,
  normalizeMusicLabels,
  normalizeTrackAnalysisForPresentation,
  validateSemanticHighlights,
} from "../lib/track-analysis-normalization.ts"

const representativeCyanitePresence = {
  bassGuitar: "throughout",
  drumKit: "throughout",
  piano: "frequently",
  synth: "frequently",
  electricGuitar: "partially",
  flute: "absent",
}

test("normalizes camelCase and preserves established music terminology", () => {
  assert.equal(normalizeMusicLabel("bassGuitar"), "Bass Guitar")
  assert.equal(normalizeMusicLabel("drumKit"), "Drum Kit")
  assert.equal(normalizeMusicLabel("r&b"), "R&B")
  assert.equal(normalizeMusicLabel("EDM"), "EDM")
  assert.equal(normalizeMusicLabel("hip_hop"), "Hip-Hop")
  assert.equal(normalizeMusicLabel("loFi"), "Lo-Fi")
  assert.equal(normalizeMusicLabel("loFiBeats"), "Lo-Fi Beats")
  assert.equal(normalizeMusicLabel("late2010s"), "Late 2010s")
})

test("normalizes legacy Song Analysis values on the actual presentation object", () => {
  const legacy = {
    musical_key: "cMajor",
    energy_level: "medium",
    genre_tags: ["electronicDance", "EDM"],
    advanced_genre_tags: ["r&b"],
    subgenre_tags: ["deepHouse"],
    advanced_subgenre_tags: ["future_bass"],
    mood_tags: ["lateNight"],
    mood_advanced_tags: ["high_energy"],
    voice_presence_profile: "mostlyInstrumental",
    predominant_voice_gender: "none",
    character_tags: ["warmAndOrganic"],
    movement_tags: ["steadyGroove"],
    musical_era_tag: "late2010s",
    instrument_tags: ["electronicDrums", "bassGuitar"],
    instrument_presence: representativeCyanitePresence,
    transformer_caption: "a driving electronic track with a late-night atmosphere",
  }

  const presented = normalizeTrackAnalysisForPresentation(legacy)

  assert.equal(presented.musical_key, "C Major")
  assert.equal(presented.energy_level, "Medium")
  assert.deepEqual(presented.genre_tags, ["Electronic Dance", "EDM"])
  assert.deepEqual(presented.subgenre_tags, ["Deep House"])
  assert.deepEqual(presented.instrument_tags, ["Electronic Drums", "Bass Guitar"])
  assert.deepEqual(presented.mood_tags, ["Late Night"])
  assert.equal(presented.transformer_caption, legacy.transformer_caption)
})

test("formats major, minor, sharp, and flat musical keys explicitly", () => {
  assert.equal(normalizeMusicalKey("cMajor"), "C Major")
  assert.equal(normalizeMusicalKey("aMinor"), "A Minor")
  assert.equal(normalizeMusicalKey("fSharpMinor"), "F# Minor")
  assert.equal(normalizeMusicalKey("c#Major"), "C# Major")
  assert.equal(normalizeMusicalKey("dFlatMinor"), "D♭ Minor")
  assert.equal(normalizeMusicalKey("DbMinor"), "D♭ Minor")
})

test("trims, normalizes, and deduplicates label arrays", () => {
  assert.deepEqual(
    normalizeMusicLabels([" bassGuitar ", "Bass Guitar", "drum_kit", "", "EDM"]),
    ["Bass Guitar", "Drum Kit", "EDM"]
  )
})

test("groups instruments by Cyanite presence and excludes absent instruments", () => {
  const presence = normalizeInstrumentPresence(representativeCyanitePresence)
  assert.ok(presence)
  assert.deepEqual(presence.groups, [
    { category: "throughout", label: "Throughout", instruments: ["Bass Guitar", "Drum Kit"] },
    { category: "frequently", label: "Frequently", instruments: ["Piano", "Synthesizer"] },
    { category: "partially", label: "Partially", instruments: ["Electric Guitar"] },
  ])
  assert.equal(presence.groups.some((group) => group.instruments.includes("Flute")), false)
})

test("normalizes nested instrument arrays in already-grouped records", () => {
  const presented = normalizeTrackAnalysisForPresentation({
    instrument_presence: {
      schemaVersion: 1,
      groups: [
        {
          category: "throughout",
          label: "Throughout",
          instruments: ["electronicDrums", "bassGuitar"],
        },
        {
          category: "partially",
          label: "Partially",
          instruments: ["asianFlute"],
        },
      ],
    },
  })

  assert.deepEqual(presented.instrument_presence, {
    schemaVersion: 1,
    groups: [
      {
        category: "throughout",
        label: "Throughout",
        instruments: ["Electronic Drums", "Bass Guitar"],
      },
      {
        category: "partially",
        label: "Partially",
        instruments: ["Asian Flute"],
      },
    ],
  })
})

test("show-all expansion can reveal only additional present instruments", () => {
  const groups = normalizeInstrumentPresence(representativeCyanitePresence)?.groups ?? []
  const limited = limitInstrumentPresenceGroups(groups, 3)
  assert.equal(countInstrumentPresence(limited), 3)
  assert.equal(countInstrumentPresence(groups), 5)
  assert.equal(groups.flatMap((group) => group.instruments).includes("Flute"), false)
})

test("rejects malformed or invented structured OpenAI labels", () => {
  const allowed = {
    genres: ["Indie Pop"],
    moods: ["Dreamy"],
    characters: ["Warm"],
  }
  assert.equal(validateSemanticHighlights({
    genres: ["Invented Genre"],
    moods: ["Dreamy"],
    characters: ["Warm"],
  }, allowed), null)
})

test("deterministic fallback retains only supplied values", () => {
  const input = {
    genres: ["Indie Pop", "Alternative"],
    moods: ["Dreamy"],
    characters: ["Warm"],
  }
  assert.deepEqual(buildDeterministicHighlights(input), input)
})

test("normalization state decisions are idempotent and retry stale claims", () => {
  const now = Date.parse("2026-07-23T20:00:00.000Z")
  assert.equal(getNormalizationAction("completed", null, now), "done")
  assert.equal(getNormalizationAction("normalized", null, now), "finalize")
  assert.equal(getNormalizationAction("cyanite_received", null, now), "normalize")
  assert.equal(getNormalizationAction("normalizing", "2026-07-23T19:59:30.000Z", now), "wait")
  assert.equal(getNormalizationAction("normalizing", "2026-07-23T19:55:00.000Z", now), "normalize")
})
