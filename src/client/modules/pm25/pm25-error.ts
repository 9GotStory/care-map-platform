/** The server's failure code, when there was one: without one, nobody knows what became of the request. */
export class Pm25Error extends Error {
  constructor(readonly code: string | undefined) {
    super(code ?? 'UNKNOWN');
  }
}

export const pm25Error = (code: string | undefined) => new Pm25Error(code);
