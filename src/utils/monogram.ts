// a name that is only a number has no initials: rows show a person icon instead
export const isNumberName = (name: string) => /^[\d\s+*#-]+$/.test(name)

// design avatar initials: first letters of two Latin words, else the first character;
// a 'Company, Person' name takes the person (board transfer-all3: 'Brekeke Solutions Sales, Taro Yamada' = TY);
// 'Yamada, Taro' (one word after the comma) stays YT
export const monogram = (full: string) => {
  const person = full.slice(full.lastIndexOf(',') + 1).trim()
  const name = /\S\s+\S/.test(person) ? person : full
  return /^[A-Za-z]/.test(name)
    ? name
        .split(/\s+/)
        .slice(0, 2)
        .map(w => w[0])
        .join('')
        .toUpperCase()
    : name.charAt(0)
}
