export interface ModelRef {
  providerID: string
  modelID: string
}

export interface ConfigClient {
  config: {
    get(): Promise<{ data?: { model?: string } }>
    providers(): Promise<{ data?: { default?: Record<string, string> } }>
  }
}

export function parseModelString(s: string | undefined): ModelRef | null {
  if (!s || typeof s !== "string") return null
  const idx = s.indexOf("/")
  if (idx <= 0 || idx === s.length - 1) return null
  return { providerID: s.slice(0, idx), modelID: s.slice(idx + 1) }
}

export async function resolveModel(client: ConfigClient, override?: string): Promise<ModelRef | null> {
  const fromOverride = parseModelString(override)
  if (fromOverride) return fromOverride
  const cfg = await client.config.get()
  const fromCfg = parseModelString(cfg?.data?.model)
  if (fromCfg) return fromCfg
  const provs = await client.config.providers()
  const def = provs?.data?.default
  if (def) {
    const entries = Object.entries(def)
    if (entries.length > 0) {
      const [providerID, modelID] = entries[0]
      if (providerID && modelID) return { providerID, modelID }
    }
  }
  return null
}
