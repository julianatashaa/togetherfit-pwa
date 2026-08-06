export const requiredRule = (val: string) => (val !== null && val !== undefined && val !== '') || 'Required'

export const weightRangeRule = (val: string) => {
  const n = Number(val)
  return (n >= 20 && n <= 400) || 'Enter a realistic weight in kg'
}
