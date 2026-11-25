import type { TimelinePoint } from '../../services/weightTimelineService'

// One line on the History chart: a partner's weigh-ins, oldest first.
export interface ChartSeries {
  id: string
  name: string
  tone: 'coral' | 'mint'
  points: TimelinePoint[]
}
