export const runtime = "nodejs"

export async function GET() {
  return Response.json({
    hasOpenAiKey: Boolean(process.env.OPENAI_API_KEY),
  })
}
