// a chat file name comes from the other side: keep only its last part, so it
// cannot write outside the app folder (../, absolute path, sub folder)
export const safeFileName = (name: string) => {
  const base = `${name ?? ''}`.split(/[\\/]/).pop()?.trim() || ''
  const clean = base.replace(/[\u0000-\u001f]/g, '')
  return !clean || clean === '.' || clean === '..' ? 'file' : clean
}
