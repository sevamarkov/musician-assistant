import "server-only"

import OpenAI from "openai"
import {
  buildDeterministicHighlights,
  validateSemanticHighlights,
} from "@/lib/track-analysis-normalization"

type HighlightInput = {
  genres: string[]
  moods: string[]
  characters: string[]
}

export type SemanticHighlightResult = {
  highlights: HighlightInput | null
  source: "openai" | "deterministic_fallback"
  error: string | null
}

export async function selectTrackAnalysisHighlights(input: HighlightInput): Promise<SemanticHighlightResult> {
  const apiKey = process.env.OPENAI_API_KEY
  const hasCandidates = input.genres.length || input.moods.length || input.characters.length
  if (!apiKey || !hasCandidates) {
    return { highlights: buildDeterministicHighlights(input), source: "deterministic_fallback", error: null }
  }

  try {
    const openai = new OpenAI({ apiKey, timeout: 15_000, maxRetries: 0 })
    const completion = await openai.chat.completions.create({
      model: process.env.OPENAI_TRACK_ANALYSIS_MODEL || "gpt-4o-mini",
      temperature: 0,
      messages: [
        {
          role: "system",
          content: [
            "Select the most representative labels from the supplied Cyanite labels.",
            "Return only labels that appear verbatim in the corresponding input array.",
            "Do not rewrite, infer, add, merge, or embellish any musical attribute.",
          ].join(" "),
        },
        {
          role: "user",
          content: JSON.stringify(input),
        },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "track_analysis_highlights",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            properties: {
              genres: subsetArraySchema(input.genres),
              moods: subsetArraySchema(input.moods),
              characters: subsetArraySchema(input.characters),
            },
            required: ["genres", "moods", "characters"],
          },
        },
      },
    })

    const content = completion.choices[0]?.message.content
    const parsed = content ? JSON.parse(content) : null
    const highlights = validateSemanticHighlights(parsed, input)
    if (!highlights) throw new Error("OpenAI returned labels outside the Cyanite input.")

    return { highlights, source: "openai", error: null }
  } catch (error) {
    return {
      highlights: buildDeterministicHighlights(input),
      source: "deterministic_fallback",
      error: sanitizeError(error),
    }
  }
}

function subsetArraySchema(values: string[]) {
  return {
    type: "array",
    items: {
      type: "string",
      enum: values.length ? values : ["__no_candidates__"],
    },
    maxItems: Math.min(5, values.length),
    uniqueItems: true,
  }
}

function sanitizeError(error: unknown): string {
  const message = error instanceof Error ? error.message : "OpenAI normalization failed."
  return message.replace(/\s+/g, " ").trim().slice(0, 300)
}
