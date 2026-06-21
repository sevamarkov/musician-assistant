declare module "essentia.js" {
  export const Essentia: new (wasmModule: unknown, isDebug?: boolean) => {
    arrayToVector(input: Float32Array | number[]): unknown
    RhythmExtractor2013(signal: unknown, maxTempo?: number, method?: string, minTempo?: number): {
      bpm?: number
    }
    delete?: () => void
  }

  export const EssentiaWASM: unknown
}
