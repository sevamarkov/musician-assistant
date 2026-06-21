import { NextResponse } from "next/server"

export async function GET() {
  const apiKey = process.env.IDEOGRAM_API_KEY

  if (!apiKey) {
    return NextResponse.json(
      {
        success: false,
        error: "Missing API key",
      },
      { status: 500 }
    )
  }

  return NextResponse.json(
    {
      success: true,
      message: "API key loaded successfully",
    },
    { status: 200 }
  )
}
