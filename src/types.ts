export type Category = "prompting" | "agents" | "memory" | "feature"

export const CATEGORIES: Category[] = ["prompting", "agents", "memory", "feature"]

export interface Recommendation {
  id: string
  category: Category
  title: string
  detail: string
  evidence?: string
}

export interface CoachConfig {
  enabled: boolean
  categories: Category[]
  maxItems: number
  model?: string
}

export const DEFAULT_CONFIG: CoachConfig = {
  enabled: true,
  categories: ["prompting", "agents", "memory", "feature"],
  maxItems: 5,
}
