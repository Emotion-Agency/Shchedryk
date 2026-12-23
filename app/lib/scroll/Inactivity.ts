export class Inactivity {
  private timer: ReturnType<typeof setTimeout> | null = null

  constructor(
    private readonly onChange: (isActive: boolean) => void,
    private readonly delayMs: number
  ) {}

  wake() {
    if (this.timer === null) this.onChange(true)
    else clearTimeout(this.timer)

    this.timer = setTimeout(() => {
      this.timer = null
      this.onChange(false)
    }, this.delayMs)
  }

  destroy() {
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = null
  }
}
