// Calendar dates are local. Noon keeps week navigation stable across DST changes.
export function weekDates(anchor, offset = 0) {
  const d = new Date(anchor + 'T12:00:00')
  d.setDate(d.getDate() - (d.getDay() + 6) % 7 + offset * 7)
  return Array.from({ length: 7 }, () => {
    const date = [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-')
    d.setDate(d.getDate() + 1)
    return date
  })
}
