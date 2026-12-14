// read every field of an object, including prototype getters (mobx `@observable accessor`)
// so an autorun subscribes to them; rest-spread only copies own fields
export const readFields = (o: object, skip: string[] = []) => {
  const r: { [k: string]: unknown } = {}
  const read = (k: string) => {
    if (k !== 'constructor' && !skip.includes(k) && !(k in r)) {
      r[k] = (o as { [k: string]: unknown })[k]
    }
  }
  Object.keys(o).forEach(read)
  for (
    let p = Object.getPrototypeOf(o);
    p && p !== Object.prototype;
    p = Object.getPrototypeOf(p)
  ) {
    Object.entries(Object.getOwnPropertyDescriptors(p)).forEach(
      ([k, d]) => d.get && read(k),
    )
  }
  return r
}
