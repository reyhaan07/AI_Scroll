// Collects small amounts until they are worth sending as one step.
class Steps {
  constructor(size, max = Infinity) {
    this.size = size;
    this.max = max;
    this.rest = 0;
  }
  /** Add an amount; returns how many whole steps to send now (may be negative). */
  add(v) {
    if (this.rest * v < 0) this.rest = 0;
    this.rest += v;
    const n = Math.trunc(this.rest / this.size);
    this.rest -= n * this.size;
    return Math.max(-this.max, Math.min(this.max, n));
  }
}
module.exports = { Steps };
