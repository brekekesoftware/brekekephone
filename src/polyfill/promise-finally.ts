// es6-shim replaces the global Promise on hermes with one that has no .finally
const proto = Promise.prototype as Partial<Promise<unknown>>
if (typeof proto.finally !== 'function') {
  Object.defineProperty(Promise.prototype, 'finally', {
    configurable: true,
    writable: true,
    value(this: Promise<unknown>, f?: (() => unknown) | null) {
      if (typeof f !== 'function') {
        return this.then(f, f)
      }
      return this.then(
        v => Promise.resolve(f()).then(() => v),
        e =>
          Promise.resolve(f()).then(() => {
            throw e
          }),
      )
    },
  })
}

export {}
