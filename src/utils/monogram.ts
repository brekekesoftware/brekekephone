// a name that is only a number has no initials: rows show a person icon instead
export const isNumberName = (name: string) => /^[\d\s+*#-]+$/.test(name)

// design avatar initials: first letters of two Latin words, else the first character
export const monogram = (name: string) =>
  /^[A-Za-z]/.test(name)
    ? name
        .split(/\s+/)
        .slice(0, 2)
        .map(w => w[0])
        .join('')
        .toUpperCase()
    : name.charAt(0)
