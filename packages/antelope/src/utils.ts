import {randomBytes} from '@noble/hashes/utils.js'
import {ABISerializableObject} from './serializer/serializable'

export function arrayEquals(a: ArrayLike<number>, b: ArrayLike<number>) {
    const len = a.length
    if (len !== b.length) {
        return false
    }
    for (let i = 0; i < len; i++) {
        if (a[i] !== b[i]) {
            return false
        }
    }
    return true
}

export function arrayEquatableEquals(a: ABISerializableObject[], b: ABISerializableObject[]) {
    const len = a.length
    if (len !== b.length) {
        return false
    }
    for (let i = 0; i < len; i++) {
        if (!a[i].equals(b[i])) {
            return false
        }
    }
    return true
}

const hexLookup: {enc?: Array<string>; dec?: Record<string, number>} = {}
function buildHexLookup() {
    hexLookup.enc = new Array<string>(0xff)
    hexLookup.dec = {}
    for (let i = 0; i <= 0xff; ++i) {
        const b = i.toString(16).padStart(2, '0')
        hexLookup.enc[i] = b
        hexLookup.dec[b] = i
    }
}

const {toHex} = Uint8Array.prototype as Uint8Array & {toHex?: () => string}
const runtimeProcess = globalThis.process
const isBun = Boolean(runtimeProcess?.versions?.bun)
const nativeBuffer = runtimeProcess?.getBuiltinModule?.('node:buffer')?.Buffer
// Short views are cheaper to encode with toHex or the lookup than with a Buffer wrapper.
const bufferMinLength = typeof toHex === 'function' ? (isBun ? 256 : 128) : 16
const typedArrayDescriptors = Object.getOwnPropertyDescriptors(
    Object.getPrototypeOf(Uint8Array.prototype)
)

export function arrayToHex(array: ArrayLike<number>) {
    const len = array.length
    if (len === 0) {
        return ''
    }
    const useBuffer = nativeBuffer && len >= bufferMinLength
    if (
        (useBuffer || typeof toHex === 'function') &&
        array instanceof Uint8Array &&
        ArrayBuffer.isView(array) &&
        typedArrayDescriptors.length.get!.call(array) === len
    ) {
        if (useBuffer) {
            // Read the actual view bounds even when a subclass overrides these properties.
            const buffer: ArrayBufferLike = typedArrayDescriptors.buffer.get!.call(array)
            // Older Bun releases can ignore the length for resizable or growable buffers.
            if (!isBun || (buffer instanceof ArrayBuffer && !buffer.resizable)) {
                const byteOffset: number = typedArrayDescriptors.byteOffset.get!.call(array)
                return nativeBuffer.from(buffer, byteOffset, len).toString('hex')
            }
        }
        if (typeof toHex === 'function') {
            return toHex.call(array)
        }
    }
    if (!hexLookup.enc) {
        buildHexLookup()
    }
    const rv = new Array<string>(len)
    for (let i = 0; i < len; ++i) {
        rv[i] = hexLookup.enc![array[i]]
    }
    return rv.join('')
}

export function hexToArray(hex: string) {
    if (!hexLookup.dec) {
        buildHexLookup()
    }
    if (typeof hex !== 'string') {
        throw new Error('Expected string containing hex digits')
    }
    if (hex.length % 2) {
        throw new Error('Odd number of hex digits')
    }
    hex = hex.toLowerCase()
    const len = hex.length / 2
    const result = new Uint8Array(len)
    for (let i = 0; i < len; i++) {
        const b = hexLookup.dec![hex[i * 2] + hex[i * 2 + 1]]
        if (b === undefined) {
            throw new Error('Expected hex string')
        }
        result[i] = b
    }
    return result
}

/** Generate N random bytes, throws if a secure random source isn't available. */
export function secureRandom(length: number): Uint8Array {
    return randomBytes(length)
}

/** Used in isInstanceOf checks so we don't spam with warnings. */
let didWarn = false

/** Check if object in instance of class. */
export function isInstanceOf<T extends {new (...args: any[]): InstanceType<T>}>(
    object: any,
    someClass: T
): object is InstanceType<T> {
    if (object instanceof someClass) {
        return true
    }
    if (object == null || typeof object !== 'object') {
        return false
    }
    // not an actual instance but since bundlers can fail to dedupe stuff or
    // multiple versions can be included we check for compatibility if possible
    const className = someClass['__className'] || someClass['abiName']
    if (!className) {
        return false
    }
    let instanceClass = object.constructor
    let isAlienInstance = false
    while (instanceClass && !isAlienInstance) {
        const instanceClassName = instanceClass['__className'] || instanceClass['abiName']
        if (!instanceClassName) {
            break
        }
        isAlienInstance = className == instanceClassName
        instanceClass = Object.getPrototypeOf(instanceClass)
    }
    if (isAlienInstance && !didWarn) {
        // eslint-disable-next-line no-console
        console.warn(
            `Detected alien instance of ${className}, this usually means more than one version of @wharfkit/antelope has been included in your bundle.`
        )
        didWarn = true
    }
    return isAlienInstance
}
