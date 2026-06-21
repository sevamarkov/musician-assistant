import { ArtistProfile } from "@/types/artist"
import { MusicianAssessmentData } from "@/types/assessment"

type BuildBioPromptArgs = {
  bioInterview: unknown
  artistProfile: ArtistProfile
  assessmentData?: Partial<MusicianAssessmentData> | null
}

type StructuredLink = {
  title: string
  link: string
}

const SHARED_RULES = [
  "Use only the provided information.",
  "Do not invent achievements, press coverage, awards, collaborations, locations, genre labels, or career history.",
  "If something is missing, simply write around it naturally.",
  "Keep the tone confident but not exaggerated.",
  "Avoid hype words like \"legendary,\" \"groundbreaking,\" \"iconic,\" or \"revolutionary,\" unless directly supported by the user's information.",
  "Do not make the artist sound more famous than they are.",
  "Make beginners sound professional without pretending they have a long career.",
  "Do not claim the artist is established, acclaimed, award-winning, internationally recognized, or widely followed unless the provided information clearly supports it.",
]

const STORYTELLING_RULES = [
  "Do not try to include every piece of information.",
  "Choose the strongest, most interesting, most professional, or most emotionally meaningful details.",
  "Prioritize the artist's strengths, achievements, creative identity, and what makes them distinctive.",
  "Omit weak, repetitive, awkward, or less useful details.",
  "Turn raw interview answers into a polished story, not a questionnaire summary.",
  "Identify one or two distinctive angles from the available information and build the bio around those strongest angles.",
  "Distinctive angles may include an unusual creative process, personal story, genre blend, cultural background, long musical journey, beginner with a clear artistic vision, meaningful themes, strong achievements, unique use of technology, connection to film/game/sync/music production, or band story/member dynamic.",
  "Start with a creative, engaging first sentence that creates curiosity and quickly communicates something memorable about the artist.",
  "Avoid boring openings like \"[Artist Name] is a musician from...\", \"[Artist Name] is a band that makes...\", or \"This artist creates...\".",
  "Keep the opening professional, not cheesy or overdramatic.",
  "Before finalizing, check that the bio flows naturally as one coherent piece of writing.",
  "Avoid contradictions or jarring contrasts, even if the raw user responses contain details that pull in different directions.",
  "If two details feel contradictory, choose the more useful, specific, or artist-defining detail and write around the other naturally.",
  "End with a complete, logical closing sentence that leaves the reader with a clear sense of the artist's identity, direction, or momentum.",
]

const ACHIEVEMENT_RULES = [
  "If the artist has achievements such as performances, festivals, press coverage, awards, sync placements, collaborations, streaming milestones, or education, use the strongest ones naturally.",
  "If the artist clearly presents something as a major achievement, proud milestone, standout moment, or important recognition, prioritize it unless it would make the bio misleading.",
  "Do not list every achievement mechanically.",
  "Mention achievements only when they strengthen the bio.",
  "If multiple achievements are provided, select the most impressive or relevant ones.",
]

const AUDIENCE_RULES = [
  "If the audience is described as non-existing, small, mostly local, or early-stage, do not phrase it negatively.",
  "Use positive wording such as \"a growing audience,\" \"an emerging community,\" \"early listeners,\" or \"a developing fanbase\" when accurate.",
  "If audience information is weak or not useful, omit it.",
]

export function buildShortBioPrompt({
  bioInterview,
  artistProfile,
  assessmentData,
}: BuildBioPromptArgs): string {
  const context = buildBioPromptContext({ bioInterview, artistProfile, assessmentData })

  return [
    "Write a Short Streaming Bio for this artist.",
    "",
    "OUTPUT REQUIREMENTS:",
    "- 80-150 words",
    "- Suitable for Spotify, Apple Music, social media, and quick introductions",
    "- Clear, professional, human",
    "- Written in third person",
    "- No bullet points",
    "- No heading",
    "- No exaggerated praise",
    "- Mention artist name, sound/style, creative identity, and current direction if available",
    "- Because this is only 80-150 words, be highly selective",
    "- Focus on 2-3 strongest ideas only",
    "- Do not include every category of information",
    "- A strong short bio may focus on sound + creative identity + one achievement/current direction",
    "- Do not end abruptly; close with a natural final sentence that feels complete",
    "",
    "IMPORTANT RULES:",
    ...SHARED_RULES.map((rule) => `- ${rule}`),
    "",
    "SELECTIVE STORYTELLING:",
    ...STORYTELLING_RULES.map((rule) => `- ${rule}`),
    "",
    "ACHIEVEMENTS AND STRENGTHS:",
    ...ACHIEVEMENT_RULES.map((rule) => `- ${rule}`),
    "",
    "AUDIENCE HANDLING:",
    ...AUDIENCE_RULES.map((rule) => `- ${rule}`),
    "",
    "PROVIDED INFORMATION:",
    context,
    "",
    "// TODO: Send this prompt to the OpenAI API route once generation is connected.",
    "// TODO: Save generated short bio to artist_branding.short_bio.",
  ].join("\n")
}

export function buildLongBioPrompt({
  bioInterview,
  artistProfile,
  assessmentData,
}: BuildBioPromptArgs): string {
  const context = buildBioPromptContext({ bioInterview, artistProfile, assessmentData })

  return [
    "Write a Long Website / EPK Bio for this artist.",
    "",
    "OUTPUT REQUIREMENTS:",
    "- 300-600 words",
    "- Story-driven and magazine-inspired",
    "- Suitable for website About page, EPK, and press kit",
    "- Written in third person",
    "- Warm, professional, specific, and human",
    "- Inspired by thoughtful music journalism, but not overly dramatic",
    "- No bullet points",
    "- No heading unless needed",
    "- Include journey, inspirations, creative process, themes, achievements, audience connection, and current goals when available",
    "- Do not overpraise or invent facts",
    "- The long bio should feel like a cohesive profile, not a chronological list",
    "- It may include several sections of the artist's story, but they should connect naturally",
    "- Lead with the strongest angle",
    "- Use supporting details only when they deepen the story",
    "- End with the artist's current direction or what they are building toward",
    "- Make sure the final paragraph lands cleanly and does not feel abrupt",
    "",
    "IMPORTANT RULES:",
    ...SHARED_RULES.map((rule) => `- ${rule}`),
    "",
    "SELECTIVE STORYTELLING:",
    ...STORYTELLING_RULES.map((rule) => `- ${rule}`),
    "",
    "ACHIEVEMENTS AND STRENGTHS:",
    ...ACHIEVEMENT_RULES.map((rule) => `- ${rule}`),
    "",
    "AUDIENCE HANDLING:",
    ...AUDIENCE_RULES.map((rule) => `- ${rule}`),
    "",
    "PROVIDED INFORMATION:",
    context,
    "",
    "// TODO: Send this prompt to the OpenAI API route once generation is connected.",
    "// TODO: Save generated long bio to artist_branding.long_bio.",
  ].join("\n")
}

export function buildBioPromptContext({
  bioInterview,
  artistProfile,
  assessmentData,
}: BuildBioPromptArgs): string {
  const interview = asRecord(bioInterview)
  const artistBasics = asRecord(interview.artistBasics)
  const musicalBackground = asRecord(interview.musicalBackground)
  const creativeIdentity = asRecord(interview.creativeIdentity)
  const creativeProcess = asRecord(interview.creativeProcess)
  const achievements = asRecord(interview.achievements)
  const audienceConnection = asRecord(interview.audienceConnection)

  const sections = [
    buildSection("ARTIST BASICS", [
      ["Name", firstText(artistBasics.artistName, artistProfile.artist_name)],
      ["Artist type", firstText(artistBasics.artistType, artistProfile.artist_type)],
      ["Genres", formatStringList(artistProfile.genres)],
      ["Country / location", text(artistProfile.country)],
      ["Music description", firstText(artistBasics.musicDescription, artistProfile.short_bio, formatStringList(artistProfile.genres))],
      ["Band members", formatStringList(artistBasics.bandMembers)],
    ]),
    buildSection("MUSICAL BACKGROUND", [
      ["Starting inspiration", formatStringList(musicalBackground.startingInspiration)],
      ["Starting inspiration details", text(musicalBackground.startingInspirationText)],
      ["Music heroes", text(musicalBackground.musicHeroes)],
      ["Music created", formatStringList(musicalBackground.musicCreated)],
      ["Years in music", text(musicalBackground.yearsInMusic)],
      ["Previous names/groups", formatPreviousNames(musicalBackground.previousNamesOrGroups, musicalBackground.previousNamesOrGroupsDetails)],
      ["Music role today", text(musicalBackground.musicLifeRole)],
    ]),
    buildSection("CREATIVE IDENTITY", [
      ["Known themes", firstText(formatStringList(creativeIdentity.knownThemes), formatStringList(assessmentData?.musicThemes))],
      ["Why themes prevail / personal story", firstText(creativeIdentity.whyThemesPrevail, creativeIdentity.personalStoryBehindThemes)],
      ["Desired listener feelings", formatWithDetails(creativeIdentity.listenerFeelings, creativeIdentity.listenerFeelingsText)],
    ]),
    buildSection("CREATIVE PROCESS", [
      ["Process", text(creativeProcess.processDescription)],
      ["Current goals", formatWithDetails(creativeProcess.currentGoals, creativeProcess.currentGoalsText)],
    ]),
    buildSection("ACHIEVEMENTS", [
      ["Live performances", text(achievements.livePerformancesDetails)],
      ["Festivals", text(achievements.festivalsDetails)],
      ["Radio play", text(achievements.radioPlayDetails)],
      ["Press coverage", formatStructuredLinks(achievements.pressCoverageDetails)],
      ["Awards", formatStructuredLinks(achievements.awardsDetails)],
      ["Sync placements", text(achievements.syncPlacementsDetails)],
      ["Collaborations", text(achievements.collaborationsDetails)],
      ["Streaming milestones", text(achievements.streamingMilestonesDetails)],
      ["Music education", text(achievements.musicEducationDetails)],
      ["Community projects", text(achievements.communityProjectsDetails)],
    ]),
    buildSection("AUDIENCE", [
      ["Audience relationship", formatWithDetails(audienceConnection.audienceRelationship, audienceConnection.audienceRelationshipText)],
      ["Beyond music", text(audienceConnection.beyondMusic)],
    ]),
  ].filter(Boolean)

  return sections.join("\n\n")
}

function buildSection(title: string, rows: Array<[string, string]>): string {
  const meaningfulRows = rows.filter(([, value]) => isMeaningfulText(value))
  if (meaningfulRows.length === 0) return ""

  return [
    `${title}:`,
    ...meaningfulRows.map(([label, value]) => `${label}: ${value}`),
  ].join("\n")
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

function text(value: unknown): string {
  return typeof value === "string" && isMeaningfulText(value) ? value.trim() : ""
}

function firstText(...values: unknown[]): string {
  for (const value of values) {
    const nextValue = typeof value === "string" ? text(value) : formatStringList(value)
    if (isMeaningfulText(nextValue)) return nextValue
  }
  return ""
}

function isMeaningfulText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0
}

function formatStringList(value: unknown): string {
  if (Array.isArray(value)) {
    return value
      .filter((item): item is string => typeof item === "string" && isMeaningfulText(item))
      .map((item) => item.trim())
      .join(", ")
  }

  if (typeof value === "string") {
    const trimmed = value.trim()
    if (!trimmed) return ""

    try {
      const parsed = JSON.parse(trimmed)
      if (Array.isArray(parsed)) return formatStringList(parsed)
    } catch {
      return trimmed
    }

    return trimmed
  }

  return ""
}

function formatWithDetails(listValue: unknown, detailValue: unknown): string {
  return [formatStringList(listValue), text(detailValue)].filter(isMeaningfulText).join("; ")
}

function formatPreviousNames(flagValue: unknown, detailsValue: unknown): string {
  const details = text(detailsValue)
  if (details) return details
  if (flagValue === true) return "Yes"
  return ""
}

function formatStructuredLinks(value: unknown): string {
  const links = normalizeStructuredLinks(value)
  if (links.length === 0) return text(value)

  return links
    .map((item) => {
      const lines = [
        item.title ? `- Title: ${item.title}` : "",
        item.link ? `  Link: ${item.link}` : "",
      ].filter(isMeaningfulText)
      return lines.join("\n")
    })
    .filter(isMeaningfulText)
    .join("\n")
}

function normalizeStructuredLinks(value: unknown): StructuredLink[] {
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (item && typeof item === "object") {
          const record = item as Record<string, unknown>
          return {
            title: text(record.title),
            link: text(record.link),
          }
        }

        if (typeof item === "string") {
          return { title: text(item), link: "" }
        }

        return { title: "", link: "" }
      })
      .filter((item) => item.title || item.link)
  }

  if (typeof value === "string" && isMeaningfulText(value)) {
    return [{ title: value.trim(), link: "" }]
  }

  return []
}
