type BodyValue = string | number | boolean

const dataKey = /^(?:data|template_data|mutable_data|immutable_data)([.:])/

export function buildBodyParams(
    params?: {[key: string]: any},
    extra?: {[key: string]: string}
): {[key: string]: BodyValue} {
    return Object.assign({}, extra, serializeQueryParams(params))
}

// The API reads filters as strings; 'null' is its "no id" sentinel, so null stays.
export function serializeQueryParams(params?: {[key: string]: any}): {[key: string]: BodyValue} {
    const result = {}
    for (const [key, value] of Object.entries(params || {})) {
        if (value === undefined) {
            continue
        }
        const data = dataKey.exec(key)
        if (data) {
            // Untyped data keys keep their JSON type; typed ones go as text for the API to parse.
            const primitive = ['string', 'number', 'boolean'].includes(typeof value)
            result[key] = data[1] === '.' && primitive ? value : String(value)
        } else {
            result[key] = typeof value === 'number' ? decimal(value) : String(value)
        }
    }

    return result
}

// The API's number patterns reject exponent forms such as 1e-8 and 1e+21.
function decimal(number: number): string {
    if (Number.isInteger(number)) {
        return BigInt(number).toString()
    }
    const text = String(number)
    const match = /^(-?)(\d)(?:\.(\d+))?e-(\d+)$/.exec(text)
    if (!match) {
        return text
    }
    const [, sign, lead, rest = '', exponent] = match
    return `${sign}0.${'0'.repeat(Number(exponent) - 1)}${lead}${rest}`
}

/**
 * Encode a value for use as one path segment.
 *
 * An empty value or a dot segment would rewrite the request path, so both are rejected, as is a
 * missing value, which would otherwise travel as the literal segment 'undefined'. A value that
 * equals a sibling route literal such as '_count' is a valid segment and is not rejected here.
 */
export function pathSegment(value: unknown): string {
    if (value === null || value === undefined) {
        throw new Error('Invalid path segment: a value is required')
    }
    const segment = String(value)
    if (segment === '' || segment === '.' || segment === '..') {
        throw new Error(
            `Invalid path segment '${segment}': an empty or dot segment rewrites the request path`
        )
    }

    return encodeURIComponent(segment)
}
