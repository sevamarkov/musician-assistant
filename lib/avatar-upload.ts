export async function uploadArtistAvatar(file: File): Promise<string> {
  const formData = new FormData()
  formData.set("avatar", file)

  let response: Response

  try {
    response = await fetch("/api/profile/avatar", {
      method: "POST",
      body: formData,
    })
  } catch {
    throw new Error("Could not reach the image upload service. Please try again.")
  }

  const result = await response.json().catch(() => null)

  if (!response.ok || typeof result?.avatarUrl !== "string") {
    const message = typeof result?.error === "string"
      ? result.error
      : "Could not upload the artist image. Please try again."
    throw new Error(message)
  }

  return result.avatarUrl
}
