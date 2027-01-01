/**
 * Lets Node.js run the TypeScript of this project without compiling it, which needs Node.js 22.18 or later. It is only
 * for `pnpm test:coverage`: Node.js measures the lines as they are written, and with compiled code it misses some.
 */
import { registerHooks } from 'node:module'

/** The imports of the project have no extension, as in `./csv` or in the folder `./xlsx`, and Node.js needs it. */
const ENDINGS = ['', '.ts', '/index.ts']

registerHooks({
    resolve(specifier, context, nextResolve) {
        const endings = specifier.startsWith('.') ? ENDINGS : ['']
        let firstError
        for (const ending of endings) {
            try {
                return nextResolve(specifier + ending, context)
            } catch (error) {
                firstError ??= error
            }
        }
        throw firstError
    },
})
