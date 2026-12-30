export const dimensions = {
  neck:'Neck', shoulders:'Shoulders', chest:'Chest', waist:'Waist', abdomen:'Abdomen', hips:'Hips',
  bicepsL:'Left biceps', bicepsR:'Right biceps', forearmL:'Left forearm', forearmR:'Right forearm',
  thighL:'Left thigh', thighR:'Right thigh', calfL:'Left calf', calfR:'Right calf'
}
export const round = n => Math.round(n*100)/100
export const convert = (n,from,to) => from === to ? n : n * (to === 'kg' ? 0.45359237 : 1/0.45359237)
export function metrics(c,unit='kg',length='cm') {
  const result = {}
  if (c.weight) result.Weight = round(convert(c.weight,c.unit || unit,unit))
  if (c.weight && c.height) result.BMI = round(convert(c.weight,c.unit || unit,'kg') / (c.height/100)**2)
  if (c.fat != null) {
    result['Body fat %'] = c.fat
    if (c.weight) result['Lean mass'] = round(result.Weight*(1-c.fat/100))
  }
  if (c.waist && c.hips) result['Waist / hip'] = round(c.waist/c.hips)
  if (c.waist && c.height) result['Waist / height'] = round(c.waist/c.height)
  for (const [key,label] of Object.entries({height:'Height',...dimensions})) {
    if (c[key]) result[label] = round(c[key]/(length === 'in' ? 2.54 : 1))
  }
  return result
}

export function performance(entry) {
  const t = entry.target || {}
  const sets = entry.sets.filter(s => s.done)
  if (!t.sets) return 'Logged'
  const fields = [['w','weight'],['r','reps'],['sec','sec'],['min','min'],['speed','speed']].filter(([,k]) => t[k]>0)
  const passed = sets.filter(s => fields.every(([f,k]) => s[f] >= t[k]))
  if (passed.length < t.sets) return 'Partial'
  return passed.length > t.sets || passed.some(s => fields.some(([f,k]) => s[f]>t[k])) ? 'Exceeded' : 'Achieved'
}
export function targetText(t,unit) {
  return [t.sets && t.sets+' sets',t.weight && t.weight+' '+unit,t.reps && t.reps+' reps',
    t.sec && t.sec+' sec',t.min && t.min+' min',t.speed && t.speed+' km/h'].filter(Boolean).join(' · ')
}
