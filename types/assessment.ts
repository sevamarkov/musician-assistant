export type ProudTrack = {
  name: string
  link: string
}

export type MusicianAssessmentData = {
  instruments: string[]
  instrumentOther: string
  releaseCount: number
  audienceSize: number
  audienceAges: string[]
  musicActivities: string[]
  musicActivityOther: string
  brandingAssets: string[]
  musicThemes: string[]
  customThemes: string[]
  placementFits: string[]
  placementCustom: string[]
  appGoals: string[]
  appGoalOther: string
  proudTracksWhy: string
  proudTracks: ProudTrack[]
  completed: boolean
  currentStep: number
  updatedAt: string
}
