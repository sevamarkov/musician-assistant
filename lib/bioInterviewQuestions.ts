export type BioInterviewInputType =
  | "text"
  | "textarea"
  | "single_select"
  | "slider_select"
  | "multi_select"
  | "multi_select_with_other_text"
  | "boolean"
  | "repeater"
  | "structured_links"

export type BioInterviewPrefillSource =
  | "artist.artist_name"
  | "artist.artist_type"
  | "artist.genres"
  | "artist.short_bio"
  | "assessment.musicThemes"

export type BioInterviewCondition = {
  sectionId: string
  questionId: string
  operator: "equals" | "includes" | "one_of"
  value: string | boolean | string[]
}

export type BioInterviewQuestion = {
  sectionId: string
  sectionTitle: string
  questionNumber: string
  id: string
  label: string
  helperText?: string
  inputType: BioInterviewInputType
  options?: string[]
  required: boolean
  prefillSource?: BioInterviewPrefillSource
  conditionalDisplay?: BioInterviewCondition
  additionalTextQuestion?: {
    id: string
    label: string
    inputType: "textarea"
    required: boolean
    showWhenOptionSelected?: string
  }
  inlineFollowUp?: {
    id: string
    label: string
    inputType: "textarea"
    required: boolean
    showWhenValue: boolean | string
  }
  showAssessmentThemes?: boolean
  structuredFields?: {
    rows: number
    titlePlaceholderPrefix: string
    linkPlaceholderPrefix: string
  }
}

export type BioInterviewSection = {
  id: string
  title: string
  questions: BioInterviewQuestion[]
}

export const BIO_INTERVIEW_SECTIONS: BioInterviewSection[] = [
  {
    id: "artistBasics",
    title: "Artist Basics",
    questions: [
      {
        sectionId: "artistBasics",
        sectionTitle: "Artist Basics",
        questionNumber: "1",
        id: "artistName",
        label: "What name should appear in your bio?",
        inputType: "text",
        required: true,
        prefillSource: "artist.artist_name",
      },
      {
        sectionId: "artistBasics",
        sectionTitle: "Artist Basics",
        questionNumber: "2",
        id: "artistType",
        label: "Are you a solo artist, band, duo, or collective?",
        inputType: "single_select",
        options: ["Solo artist", "Band", "Duo", "Collective", "Other"],
        required: true,
        prefillSource: "artist.artist_type",
      },
      {
        sectionId: "artistBasics",
        sectionTitle: "Artist Basics",
        questionNumber: "3",
        id: "musicDescription",
        label: "How would you describe your music?",
        helperText:
          "This can be simple. For example: cinematic indie folk, energetic pop-punk, ambient piano instrumentals, or experimental electronic music.",
        inputType: "textarea",
        required: false,
        prefillSource: "artist.genres",
      },
      {
        sectionId: "artistBasics",
        sectionTitle: "Artist Basics",
        questionNumber: "3A",
        id: "bandMembers",
        label: "Who are the members?",
        helperText: "Add names and roles if you want. For example: Sarah Jones - vocals, Mike Smith - guitar.",
        inputType: "repeater",
        required: false,
        conditionalDisplay: {
          sectionId: "artistBasics",
          questionId: "artistType",
          operator: "one_of",
          value: ["Band", "Duo", "Collective", "Other"],
        },
      },
    ],
  },
  {
    id: "musicalBackground",
    title: "Musical Background",
    questions: [
      {
        sectionId: "musicalBackground",
        sectionTitle: "Musical Background",
        questionNumber: "4",
        id: "startingInspiration",
        label: "What inspired you to start making music?",
        inputType: "multi_select_with_other_text",
        options: [
          "Family members",
          "Friends",
          "School music program",
          "Church or religious community",
          "A specific artist or band",
          "Movies or TV",
          "Video games",
          "Live concerts",
          "Personal experiences",
          "Social media",
          "Curiosity and experimentation",
          "Other",
        ],
        required: false,
        additionalTextQuestion: {
          id: "startingInspirationText",
          label: "Tell us more if you'd like.",
          inputType: "textarea",
          required: false,
        },
      },
      {
        sectionId: "musicalBackground",
        sectionTitle: "Musical Background",
        questionNumber: "5",
        id: "musicHeroes",
        label: "Who were your musical heroes or biggest inspirations?",
        helperText:
          "You can mention artists, bands, producers, composers, songwriters, family members, teachers, scenes, cultures, or anything else that shaped your taste.",
        inputType: "textarea",
        required: false,
      },
      {
        sectionId: "musicalBackground",
        sectionTitle: "Musical Background",
        questionNumber: "6",
        id: "musicCreated",
        label: "What kind of music do you create?",
        inputType: "multi_select",
        options: [
          "Original music",
          "Covers",
          "Remixes",
          "Instrumentals",
          "Songs with vocals",
          "Soundtracks",
          "Production music / library music",
          "Live improvisation",
          "Other",
        ],
        required: false,
      },
      {
        sectionId: "musicalBackground",
        sectionTitle: "Musical Background",
        questionNumber: "7",
        id: "yearsInMusic",
        label: "How long have you been making music?",
        inputType: "slider_select",
        options: ["Less than 1 year", "1-3 years", "3-10 years", "10-20 years", "20+ years"],
        required: false,
      },
      {
        sectionId: "musicalBackground",
        sectionTitle: "Musical Background",
        questionNumber: "8",
        id: "previousNamesOrGroups",
        label: "Have you performed, released music, or been known under another name or with another group?",
        inputType: "boolean",
        required: false,
        inlineFollowUp: {
          id: "previousNamesOrGroupsDetails",
          label: "Tell us about your previous artist names, former bands, side projects, or earlier musical chapters.",
          inputType: "textarea",
          required: false,
          showWhenValue: true,
        },
      },
      {
        sectionId: "musicalBackground",
        sectionTitle: "Musical Background",
        questionNumber: "9",
        id: "musicLifeRole",
        label: "How does music fit into your life today?",
        inputType: "slider_select",
        options: [
          "Just getting started",
          "Casual hobby",
          "Serious hobby",
          "Part-time professional activity",
          "Full-time career",
        ],
        required: false,
      },
    ],
  },
  {
    id: "creativeIdentity",
    title: "Creative Identity",
    questions: [
      {
        sectionId: "creativeIdentity",
        sectionTitle: "Creative Identity",
        questionNumber: "10",
        id: "whyThemesPrevail",
        label: "Why do you think these themes appear so often in your music?",
        helperText:
          "Is there a personal story or experience behind any of these themes? Share only what you are comfortable sharing.",
        inputType: "textarea",
        required: false,
        showAssessmentThemes: true,
      },
      {
        sectionId: "creativeIdentity",
        sectionTitle: "Creative Identity",
        questionNumber: "11",
        id: "listenerFeelings",
        label: "What do you hope listeners feel when they hear your music?",
        inputType: "multi_select_with_other_text",
        options: [
          "Inspired",
          "Motivated",
          "Relaxed",
          "Nostalgic",
          "Understood",
          "Empowered",
          "Comforted",
          "Excited",
          "Curious",
          "Reflective",
          "Entertained",
          "Escapist",
          "Other",
        ],
        required: false,
        additionalTextQuestion: {
          id: "listenerFeelingsText",
          label: "Describe the feeling you want listeners to have.",
          inputType: "textarea",
          required: false,
          showWhenOptionSelected: "Other",
        },
      },
    ],
  },
  {
    id: "creativeProcess",
    title: "Creative Process",
    questions: [
      {
        sectionId: "creativeProcess",
        sectionTitle: "Creative Process",
        questionNumber: "13",
        id: "processDescription",
        label: "Describe your creative process in a couple of short sentences.",
        helperText:
          "You can mention where ideas come from, whether you start with lyrics, melody, rhythm, sound design, chords, samples, or something else, and how a first idea becomes a final version.",
        inputType: "textarea",
        required: false,
      },
      {
        sectionId: "creativeProcess",
        sectionTitle: "Creative Process",
        questionNumber: "14",
        id: "currentGoals",
        label: "What are you currently working toward?",
        inputType: "multi_select_with_other_text",
        options: [
          "First release",
          "New single",
          "EP",
          "Album",
          "Live shows",
          "Touring",
          "Growing an audience",
          "Collaborating with other artists",
          "Sync licensing",
          "Improving my skills",
          "Developing my sound",
          "Building a stronger visual identity",
          "Other",
        ],
        required: false,
        additionalTextQuestion: {
          id: "currentGoalsText",
          label: "Tell us more about what you're working toward.",
          inputType: "textarea",
          required: false,
        },
      },
    ],
  },
  {
    id: "achievements",
    title: "Achievements & Experience",
    questions: [
      {
        sectionId: "achievements",
        sectionTitle: "Achievements & Experience",
        questionNumber: "15",
        id: "selected",
        label: "Which of the following apply to you?",
        inputType: "multi_select",
        options: [
          "Live performances",
          "Festivals",
          "Radio play",
          "Press coverage",
          "Awards",
          "Sync placements",
          "Collaborations",
          "Streaming milestones",
          "Music education / degree",
          "Community projects",
          "None yet",
        ],
        required: false,
      },
      {
        sectionId: "achievements",
        sectionTitle: "Achievements & Experience",
        questionNumber: "15A",
        id: "livePerformancesDetails",
        label: "Where did you perform most recently, or what live performance stands out?",
        inputType: "textarea",
        required: false,
        conditionalDisplay: { sectionId: "achievements", questionId: "selected", operator: "includes", value: "Live performances" },
      },
      {
        sectionId: "achievements",
        sectionTitle: "Achievements & Experience",
        questionNumber: "15B",
        id: "festivalsDetails",
        label: "Which festival appearance stands out most?",
        inputType: "textarea",
        required: false,
        conditionalDisplay: { sectionId: "achievements", questionId: "selected", operator: "includes", value: "Festivals" },
      },
      {
        sectionId: "achievements",
        sectionTitle: "Achievements & Experience",
        questionNumber: "15C",
        id: "radioPlayDetails",
        label: "Where was your music played?",
        inputType: "textarea",
        required: false,
        conditionalDisplay: { sectionId: "achievements", questionId: "selected", operator: "includes", value: "Radio play" },
      },
      {
        sectionId: "achievements",
        sectionTitle: "Achievements & Experience",
        questionNumber: "15F",
        id: "syncPlacementsDetails",
        label: "Where can people hear your music?",
        helperText: "Film, TV show, advertisement, podcast, game, trailer, YouTube channel, or other media project.",
        inputType: "textarea",
        required: false,
        conditionalDisplay: { sectionId: "achievements", questionId: "selected", operator: "includes", value: "Sync placements" },
      },
      {
        sectionId: "achievements",
        sectionTitle: "Achievements & Experience",
        questionNumber: "15G",
        id: "collaborationsDetails",
        label: "Which artists, producers, bands, labels, creators, or organizations have you collaborated with?",
        inputType: "textarea",
        required: false,
        conditionalDisplay: { sectionId: "achievements", questionId: "selected", operator: "includes", value: "Collaborations" },
      },
      {
        sectionId: "achievements",
        sectionTitle: "Achievements & Experience",
        questionNumber: "15H",
        id: "streamingMilestonesDetails",
        label: "Which streaming milestones would you like to mention?",
        inputType: "textarea",
        required: false,
        conditionalDisplay: { sectionId: "achievements", questionId: "selected", operator: "includes", value: "Streaming milestones" },
      },
      {
        sectionId: "achievements",
        sectionTitle: "Achievements & Experience",
        questionNumber: "15I",
        id: "musicEducationDetails",
        label: "Tell us about your music education, training, mentors, or degree.",
        inputType: "textarea",
        required: false,
        conditionalDisplay: { sectionId: "achievements", questionId: "selected", operator: "includes", value: "Music education / degree" },
      },
      {
        sectionId: "achievements",
        sectionTitle: "Achievements & Experience",
        questionNumber: "15J",
        id: "communityProjectsDetails",
        label: "Tell us about the community project or music-related initiative.",
        inputType: "textarea",
        required: false,
        conditionalDisplay: { sectionId: "achievements", questionId: "selected", operator: "includes", value: "Community projects" },
      },
    ],
  },
  {
    id: "audienceConnection",
    title: "Audience Connection",
    questions: [
      {
        sectionId: "audienceConnection",
        sectionTitle: "Audience Connection",
        questionNumber: "16",
        id: "audienceRelationship",
        label: "How would you describe your relationship with your audience?",
        inputType: "multi_select_with_other_text",
        options: [
          "Very close and personal",
          "Small but dedicated",
          "Growing community",
          "Mostly online",
          "Mostly local",
          "Event-driven",
          "Family-friendly",
          "Educational",
          "Interactive",
          "Non-existing",
          "Other",
        ],
        required: false,
        additionalTextQuestion: {
          id: "audienceRelationshipText",
          label: "Tell us more about your audience, if you'd like.",
          inputType: "textarea",
          required: false,
        },
      },
      {
        sectionId: "audienceConnection",
        sectionTitle: "Audience Connection",
        questionNumber: "17",
        id: "beyondMusic",
        label: "What would you like people to know about you beyond your music?",
        helperText:
          "You can mention your background, values, culture, hobbies, family life, day job, personal mission, creative philosophy, or anything that helps people understand who you are.",
        inputType: "textarea",
        required: false,
      },
    ],
  },
]
