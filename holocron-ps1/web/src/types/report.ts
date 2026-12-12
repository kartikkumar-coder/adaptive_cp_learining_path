export type DemoScenario = 'baseline' | 'progress' | 'struggle'

export interface TopicStats {
  firstTrySolves?: number
  attempted: number
  solved: number
  successPct: number | null
  retries: number
  unresolved7d: number
  meanRetryMinutes: number | null
}

export interface GraphNode extends TopicStats {
  topic: string
  mastery: number | null
}

export type ConceptEdge = [prerequisite: string, target: string]

export interface CatalogProblem {
  id: string
  title: string
  topic: string
  rating: number | null
  url: string | null
  tags?: string[]
}

export interface PathStage {
  topic: string
  rating: number | null
  reason: string
  problems: CatalogProblem[]
}

export interface ComparisonReport {
  topic: string
  rating: number | null
  mode: string
  before: TopicStats
  after: TopicStats
  deltaPp: number | null
}

export interface ReportMeta {
  stale?: boolean
  asOf?: number | string | null
  offline?: boolean
  reason?: string | null
}

export interface NormalizedHealth {
  reachable: boolean
  backendReady: boolean | null
  engineReady: boolean | null
  message: string | null
}

export interface AnalysisReport {
  target?: { topic: string; rating: number; mode: string }
  transfer?: ComparisonReport
  edgeReasons?: { from: string; to: string; reason: string }[]
  checks?: {
    topic: string; rating: number; mode: string; attempted: number; solved: number
    fresh: number; lastThreeSolved: number; ready: boolean
  }[]
  handle: string
  source: string
  scenario: string
  meta?: ReportMeta
  nodes: GraphNode[]
  edges: ConceptEdge[]
  diagnosis: string
  evidence: string[]
  path: PathStage[]
  comparison: ComparisonReport | null
}

export interface GoogleUser {
  sub: string
  email: string
  name: string
  picture?: string
  givenName?: string
  verifiedByBackend: boolean
  idToken?: string
}
