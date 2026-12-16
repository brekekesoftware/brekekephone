// design-boards contacts-pb-edit: the entry form shows its fields in this order,
// two short ones share a line (Last|First, kana, Company|Job title, Work|Mobile).
// The PBX item list (brekekejs/phonebook.js) has First before Last and hides
// Job title, so the app showed First, Last, Company, Home, Work|Mobile.
export const pbFormOrder = [
  'phonebook',
  '$lastname',
  '$firstname',
  '姓（フリガナ）',
  '名（フリガナ）',
  '$company',
  '$title',
  '$tel_work',
  '$tel_mobile',
  '$tel_home',
  '$email',
  '$address',
  '$notes',
]
// a field the board shows on the form, also when the PBX list hides it
export const pbOnForm = (i: { id: string; onscreen?: boolean }) =>
  !!i.onscreen || i.id === '$title'

// known fields in board order first, then the rest as they came
export const pbSortFields = <T>(list: T[], key: (x: T) => string): T[] => {
  const rank = (x: T) => {
    const r = pbFormOrder.indexOf(key(x))
    return r < 0 ? pbFormOrder.length : r
  }
  return list
    .map((x, i) => ({ x, i }))
    .sort((a, b) => rank(a.x) - rank(b.x) || a.i - b.i)
    .map(_ => _.x)
}

// board contacts-pb-add-field says 'Email (work)', 'Address (work)'; the PBX
// list (brekekejs/phonebook.js) says 'Email(Work)', 'Address(Work)'
export const pbCaption = (c: string) =>
  c.replace(
    /^(\w[\w ]*?)\((\w+)\)$/,
    (_, a: string, b: string) => `${a.trimEnd()} (${b.toLowerCase()})`,
  )
