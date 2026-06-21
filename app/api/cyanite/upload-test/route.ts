import { createServerClient } from "@supabase/ssr"
import { NextRequest, NextResponse } from "next/server"
import { RELEASE_AUDIO_BUCKET } from "@/lib/releases"

export const runtime = "nodejs"

const CYANITE_GRAPHQL_URL = "https://api.cyanite.ai/graphql"

const FILE_UPLOAD_REQUEST_MUTATION = /* GraphQL */ `
  mutation FileUploadRequest {
    fileUploadRequest {
      id
      uploadUrl
    }
  }
`

const LIBRARY_TRACK_CREATE_MUTATION = /* GraphQL */ `
  mutation LibraryTrackCreate($input: LibraryTrackCreateInput!) {
    libraryTrackCreate(input: $input) {
      __typename
      ... on LibraryTrackCreateSuccess {
        createdLibraryTrack {
          id
        }
      }
      ... on LibraryTrackCreateError {
        code
        message
      }
    }
  }
`

type ReleaseRow = {
  id: string
  user_id: string
  title: string
  audio_storage_path: string | null
  audio_original_filename: string | null
}

type CyaniteGraphQLError = {
  message?: string
}

type FileUploadRequestResult = {
  id?: unknown
  uploadUrl?: unknown
}

type LibraryTrackCreateResult = {
  __typename?: unknown
  createdLibraryTrack?: {
    id?: unknown
  }
  code?: unknown
  message?: unknown
}

export async function POST(request: NextRequest) {
  const accessToken = process.env.CYANITE_ACCESS_TOKEN

  if (!accessToken) {
    return NextResponse.json(
      { success: false, error: "Missing CYANITE_ACCESS_TOKEN environment variable." },
      { status: 500 }
    )
  }

  const body = await request.json().catch(() => null)
  const releaseId = typeof body?.releaseId === "string" ? body.releaseId : ""

  if (!releaseId) {
    return NextResponse.json(
      { success: false, error: "Missing releaseId." },
      { status: 400 }
    )
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll() {
          return
        },
      },
    }
  )

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return NextResponse.json(
      { success: false, error: authError?.message ?? "Unauthorized" },
      { status: 401 }
    )
  }

  console.log("Cyanite upload test: loading release", { releaseId, userId: user.id })

  const { data: release, error: releaseError } = await supabase
    .from("releases")
    .select("id, user_id, title, audio_storage_path, audio_original_filename")
    .eq("id", releaseId)
    .eq("user_id", user.id)
    .maybeSingle()

  if (releaseError) {
    return NextResponse.json(
      { success: false, error: releaseError.message },
      { status: 500 }
    )
  }

  const releaseRow = release as unknown as ReleaseRow | null

  if (!releaseRow) {
    return NextResponse.json(
      { success: false, error: "Release not found." },
      { status: 404 }
    )
  }

  if (!releaseRow.audio_storage_path) {
    return NextResponse.json(
      { success: false, error: "Release does not have an uploaded MP3." },
      { status: 400 }
    )
  }

  console.log("Cyanite upload test: downloading private MP3", {
    releaseId: releaseRow.id,
    filename: releaseRow.audio_original_filename,
  })

  const { data: audioBlob, error: audioError } = await supabase.storage
    .from(RELEASE_AUDIO_BUCKET)
    .download(releaseRow.audio_storage_path)

  if (audioError) {
    return NextResponse.json(
      { success: false, error: `Could not download release audio: ${audioError.message}` },
      { status: 500 }
    )
  }

  const audioBytes = new Uint8Array(await audioBlob.arrayBuffer())

  console.log("Cyanite upload test: requesting upload URL", {
    releaseId: releaseRow.id,
    bytes: audioBytes.byteLength,
  })

  const uploadRequest = await cyaniteGraphQL<{ fileUploadRequest?: FileUploadRequestResult }>(
    accessToken,
    FILE_UPLOAD_REQUEST_MUTATION
  )

  if (uploadRequest.error) {
    return NextResponse.json(
      { success: false, error: uploadRequest.error },
      { status: uploadRequest.status }
    )
  }

  const uploadId = uploadRequest.data?.fileUploadRequest?.id
  const uploadUrl = uploadRequest.data?.fileUploadRequest?.uploadUrl

  if (typeof uploadId !== "string" || typeof uploadUrl !== "string") {
    return NextResponse.json(
      { success: false, error: "Cyanite did not return a valid upload request." },
      { status: 500 }
    )
  }

  console.log("Cyanite upload test: uploading MP3 to Cyanite", {
    releaseId: releaseRow.id,
    uploadId,
    bytes: audioBytes.byteLength,
  })

  const uploadResponse = await fetch(uploadUrl, {
    method: "PUT",
    headers: {
      "Content-Type": "audio/mpeg",
    },
    body: audioBytes,
  })

  if (!uploadResponse.ok) {
    const uploadErrorText = await uploadResponse.text().catch(() => "")

    return NextResponse.json(
      {
        success: false,
        uploadId,
        error: `Cyanite file upload failed with status ${uploadResponse.status}.`,
        details: uploadErrorText || null,
      },
      { status: 502 }
    )
  }

  console.log("Cyanite upload test: creating library track", {
    releaseId: releaseRow.id,
    uploadId,
  })

  const createResult = await cyaniteGraphQL<{ libraryTrackCreate?: LibraryTrackCreateResult }>(
    accessToken,
    LIBRARY_TRACK_CREATE_MUTATION,
    {
      input: {
        uploadId,
        title: releaseRow.title.slice(0, 150),
        externalId: releaseRow.id,
      },
    }
  )

  if (createResult.error) {
    return NextResponse.json(
      { success: false, uploadId, error: createResult.error },
      { status: createResult.status }
    )
  }

  const libraryTrackCreate = createResult.data?.libraryTrackCreate
  const libraryTrackId = libraryTrackCreate?.createdLibraryTrack?.id

  if (libraryTrackCreate?.__typename !== "LibraryTrackCreateSuccess" || typeof libraryTrackId !== "string") {
    return NextResponse.json(
      {
        success: false,
        uploadId,
        error: typeof libraryTrackCreate?.message === "string"
          ? libraryTrackCreate.message
          : "Cyanite library track creation failed.",
        code: typeof libraryTrackCreate?.code === "string" ? libraryTrackCreate.code : null,
        resultType: typeof libraryTrackCreate?.__typename === "string" ? libraryTrackCreate.__typename : null,
      },
      { status: 502 }
    )
  }

  console.log("Cyanite upload test: library track created", {
    releaseId: releaseRow.id,
    uploadId,
    libraryTrackId,
  })

  return NextResponse.json({
    success: true,
    uploadId,
    libraryTrackId,
  })
}

async function cyaniteGraphQL<TData>(
  accessToken: string,
  query: string,
  variables?: Record<string, unknown>
): Promise<{ data?: TData; error?: string; status: number }> {
  const response = await fetch(CYANITE_GRAPHQL_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      query,
      variables,
    }),
  })

  const result = await response.json().catch(() => null)
  const errors = Array.isArray(result?.errors) ? result.errors as CyaniteGraphQLError[] : []

  if (!response.ok || errors.length > 0) {
    return {
      status: response.ok ? 502 : response.status,
      error: errors.map((error) => error.message).filter(Boolean).join("; ") ||
        `Cyanite GraphQL request failed with status ${response.status}.`,
    }
  }

  return {
    status: response.status,
    data: result?.data as TData,
  }
}
