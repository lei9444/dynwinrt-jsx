interface NodeModuleApi {
  createRequire(filename: string): (id: string) => unknown
}

interface NodePathApi {
  join(...parts: string[]): string
}

interface NodeRequireWithMain {
  (id: string): unknown
  readonly main?: {
    readonly filename?: string
  }
}

declare const require: NodeRequireWithMain
declare const process: {
  cwd(): string
}

export function loadConsumerDynWinRT(): Record<string, unknown> {
  const { createRequire } = require('node:module') as NodeModuleApi
  const path = require('node:path') as NodePathApi
  const candidates: Array<() => unknown> = []

  if (typeof require.main?.filename === 'string') {
    const mainFilename = require.main.filename
    candidates.push(() =>
      createRequire(mainFilename)('@microsoft/dynwinrt'),
    )
  }
  candidates.push(() =>
    createRequire(
      path.join(process.cwd(), 'package.json'),
    )('@microsoft/dynwinrt'),
  )
  candidates.push(() => require('@microsoft/dynwinrt'))

  let lastError: unknown
  for (const load of candidates) {
    try {
      const loaded = load()
      if (typeof loaded === 'object' && loaded !== null) {
        return loaded as Record<string, unknown>
      }
    }
    catch (error) {
      const code =
        typeof error === 'object' && error !== null
          ? (error as { readonly code?: unknown }).code
          : undefined
      const message =
        error instanceof Error ? error.message : String(error)
      if (
        code !== 'MODULE_NOT_FOUND' ||
        !message.includes("'@microsoft/dynwinrt'")
      ) {
        throw error
      }
      lastError = error
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(
        'Unable to resolve @microsoft/dynwinrt from the application.',
      )
}
