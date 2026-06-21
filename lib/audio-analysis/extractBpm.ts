export async function extractBpm(): Promise<number | null> {
  console.warn("BPM extraction skipped: using fake BPM until server-safe audio decoding is added.")
  return null
}
