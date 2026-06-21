export const runtime = "nodejs"

const CYANITE_GRAPHQL_URL = "https://api.cyanite.ai/graphql"

export async function GET() {
  const accessToken = process.env.CYANITE_ACCESS_TOKEN

  if (!accessToken) {
    return Response.json(
      {
        ok: false,
        error: "Missing CYANITE_ACCESS_TOKEN environment variable.",
      },
      { status: 500 }
    )
  }

  try {
    const response = await fetch(CYANITE_GRAPHQL_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        query: "query CyaniteConnectionTest { __typename }",
      }),
    })

    const result = await response.json().catch(() => null)
    const hasGraphQLErrors = Array.isArray(result?.errors) && result.errors.length > 0

    return Response.json(
      {
        ok: response.ok && !hasGraphQLErrors,
        status: response.status,
        authenticated: response.ok && !hasGraphQLErrors,
        endpoint: CYANITE_GRAPHQL_URL,
        responseType: result?.data?.__typename ?? null,
        errors: hasGraphQLErrors
          ? result.errors.map((error: { message?: unknown }) => ({
              message: typeof error.message === "string" ? error.message : "Unknown GraphQL error",
            }))
          : [],
      },
      { status: response.ok ? 200 : response.status }
    )
  } catch (error) {
    return Response.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Unable to connect to Cyanite.",
      },
      { status: 500 }
    )
  }
}
