// cancel an async flow: start() returns a seq, bump() (cleanup/restart) makes it stale
export class SeqGuard {
  seq = 0
  start = () => ++this.seq
  bump = () => {
    this.seq++
  }
  isStale = (seq: number) => seq !== this.seq
}
