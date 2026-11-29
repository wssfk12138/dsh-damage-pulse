/** DeepSeek requires the multipart purpose field before the file. Inspect only that bounded preamble. */
export function uploadContentType(headers: unknown): string | undefined {
  if (typeof headers === 'string') return /(?:^|\r\n)content-type:\s*([^\r\n]+)/i.exec(headers)?.[1]
  if (!Array.isArray(headers)) return undefined
  for (let i = 0; i < headers.length; i += 2) {
    if (String(headers[i]).toLowerCase() === 'content-type') return String(headers[i + 1])
  }
  return undefined
}

export function isParsingPurpose(value: unknown): boolean {
  return value === 'text_recognition' || value === 'rich_layout_recognition'
}

/** Undefined means that no complete, unambiguous purpose field has been sent. */
export class UploadPurpose {
  private state: 'start' | 'headers' | 'field' | 'done' = 'start'
  private line = ''
  private inspected = 0
  private name?: string
  private candidate: string | undefined
  private seenPurpose = false
  value: string | undefined

  private constructor(private readonly delimiter: string) {}

  static from(contentType?: string): UploadPurpose | undefined {
    if (!contentType || !/^multipart\/form-data\s*;/i.test(contentType)) return undefined
    const match = /;\s*boundary=(?:"([^"]+)"|([^;\s]+))(?:\s*;|\s*$)/i.exec(contentType)
    const boundary = match?.[1] ?? match?.[2]
    if (!boundary || !/^[0-9A-Za-z'()+_,.\/:=? -]{1,70}$/.test(boundary)) return undefined
    return new UploadPurpose('--' + boundary)
  }

  feed(chunk: Uint8Array): void {
    for (const byte of chunk) {
      if (this.state === 'done') return
      if (++this.inspected > 8192) { this.stop(); return }
      if (byte !== 10) { this.line += String.fromCharCode(byte); continue }
      if (!this.line.endsWith('\r')) { this.stop(); return }
      this.accept(this.line.slice(0, -1))
      this.line = ''
    }
  }

  private stop(): void { this.state = 'done'; this.line = '' }

  private accept(line: string): void {
    if (this.state === 'start') {
      if (line === this.delimiter) this.state = 'headers'
      else this.stop()
    } else if (this.state === 'headers') {
      if (/^content-disposition:/i.test(line)) {
        const disposition = /^content-disposition:\s*form-data\s*;\s*name="([^"]+)"\s*$/i.exec(line)
        // A file or unsupported part terminates inspection before its contents.
        if (!disposition || disposition[1] === 'file' || this.name !== undefined) { this.stop(); return }
        this.name = disposition[1]
        if (this.name === 'purpose') {
          if (this.seenPurpose) { this.value = undefined; this.stop(); return }
          this.seenPurpose = true
        }
      } else if (!line) {
        if (this.name === undefined) this.stop()
        else this.state = 'field'
      }
    } else if (this.state === 'field') {
      if (line === this.delimiter || line === this.delimiter + '--') {
        if (this.name === 'purpose') this.value = this.candidate
        this.state = line === this.delimiter ? 'headers' : 'done'
        this.name = undefined
        this.candidate = undefined
      } else if (this.name === 'purpose') {
        if (this.candidate !== undefined || !/^[a-z_]{1,64}$/.test(line)) this.stop()
        else this.candidate = line
      }
    }
  }
}
