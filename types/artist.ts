export type ArtistType = "singer/songwriter" | "producer" | "band" | "instrumentalist"

export type ArtistProfile = {
  id?: string
  user_id: string
  user_role?: "beta_tester" | "admin" | "normal_user" | null
  artist_type: string
  artist_name: string
  genres: string[] | string | null
  country: string | null
  hometown_city: string | null
  hometown_country: string | null
  currently_based_city: string | null
  currently_based_country: string | null
  short_bio: string | null
  avatar_url: string | null
}
