export interface WeightRecord {
  id: string
  userId: string
  date: string
  weight: number
  previousWeight: number
  difference: number
  status: 'Passed' | 'Failed'
}
