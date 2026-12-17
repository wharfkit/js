import {assert} from 'chai'
import {
    APIClient,
    FetchProvider,
    Float32,
    Float64,
    Int32,
    Name,
    PublicKey,
    UInt32,
    UInt64,
} from '@wharfkit/antelope'
import {mockFetch} from '@wharfkit/mock-data'
import {BASE_URL, TIMEOUT, SLOW_THRESHOLD} from './config'

import {AtomicAssetsAPIClient} from '$lib'
import {buildBodyParams, pathSegment, serializeQueryParams} from '../src/endpoints/utils'

// Setup the API
const atomicassets = new AtomicAssetsAPIClient(
    new APIClient({
        provider: new FetchProvider(BASE_URL, {fetch: mockFetch}),
    })
)

const publicKey = 'PUB_K1_6MRyAjQq8ud7hVNYcfnVPJqcVpscN5So8BhtHuGYqET5BoDq63'

function capturingClient() {
    const bodies: unknown[] = []
    const client = new AtomicAssetsAPIClient(
        new APIClient({
            provider: new FetchProvider(BASE_URL, {
                fetch: async (_url, init) => {
                    bodies.push(JSON.parse(init.body))
                    return new Response(JSON.stringify({success: true, data: [], query_time: 1}), {
                        headers: {'Content-Type': 'application/json'},
                    })
                },
            }),
        })
    )
    return {client, bodies}
}

suite('utils', function () {
    this.slow(SLOW_THRESHOLD)
    this.timeout(TIMEOUT)

    test('pathSegment encodes characters that rewrite the path', function () {
        assert.equal(pathSegment('alien/worlds'), 'alien%2Fworlds')
        assert.equal(pathSegment('alien?worlds'), 'alien%3Fworlds')
        assert.equal(pathSegment('alien#worlds'), 'alien%23worlds')
        assert.equal(pathSegment('alien worlds'), 'alien%20worlds')
        assert.equal(pathSegment('alien&worlds'), 'alien%26worlds')
    })

    test('pathSegment returns the text of a Name and a UInt64', function () {
        assert.equal(pathSegment(Name.from('alice')), 'alice')
        assert.equal(pathSegment(UInt64.from(5)), '5')
    })

    test('pathSegment rejects an empty value and the dot segments', function () {
        assert.throws(() => pathSegment(''), /Invalid path segment/)
        assert.throws(() => pathSegment('.'), /Invalid path segment/)
        assert.throws(() => pathSegment('..'), /Invalid path segment/)
        assert.throws(() => pathSegment(null), /a value is required/)
        assert.throws(() => pathSegment(undefined), /a value is required/)
    })

    test('serializeQueryParams sends filter values as strings', function () {
        assert.deepStrictEqual(
            serializeQueryParams({
                limit: 10,
                is_transferable: false,
                burned: true,
                issued_supply: 0,
                owner: Name.from('alice'),
                asset_id: UInt64.from(5),
                template_id: [1, 2],
                collection_name: 'alien.worlds',
            }),
            {
                limit: '10',
                is_transferable: 'false',
                burned: 'true',
                issued_supply: '0',
                owner: 'alice',
                asset_id: '5',
                template_id: '1,2',
                collection_name: 'alien.worlds',
            }
        )
    })

    test('serializeQueryParams leaves out undefined and sends null as the API sentinel', function () {
        assert.deepStrictEqual(
            serializeQueryParams({owner: undefined, template_id: null, limit: 1}),
            {template_id: 'null', limit: '1'}
        )
        assert.deepStrictEqual(serializeQueryParams(undefined), {})
    })

    test('serializeQueryParams writes numbers as exact decimals without an exponent', function () {
        const cases: [number, string][] = [
            [0.00000001, '0.00000001'],
            [1.2345678901234567e-8, '0.000000012345678901234567'],
            [9.999999999999999e-9, '0.000000009999999999999999'],
            [1e-21, '0.000000000000000000001'],
            [-1e-21, '-0.000000000000000000001'],
            [2.5, '2.5'],
            [-0, '0'],
            [1e21, '1000000000000000000000'],
            [2 ** 60, '1152921504606846976'],
            [-(2 ** 60), '-1152921504606846976'],
            [Number.MIN_VALUE, `0.${'0'.repeat(323)}5`],
        ]
        for (const [input, expected] of cases) {
            const {value} = serializeQueryParams({value: input})
            assert.strictEqual(value, expected)
            assert.strictEqual(Number(value), input)
        }
    })

    test('serializeQueryParams forwards values the API rejects without changing them', function () {
        assert.deepStrictEqual(
            serializeQueryParams({min_price: NaN, max_price: Infinity, after: -Infinity}),
            {min_price: 'NaN', max_price: 'Infinity', after: '-Infinity'}
        )
    })

    test('serializeQueryParams keeps strings and exact integer types as they are', function () {
        assert.deepStrictEqual(
            serializeQueryParams({
                asset_id: '9007199254740993',
                template_id: '007',
                offer_id: UInt64.from('9007199254740993'),
                sale_id: 9007199254740993n as any,
                link_id: Int32.from(-5),
                template_mint: UInt32.from(4294967295),
                public_key: PublicKey.from(publicKey),
                min_price: '1e-8',
                owner: ' alice ',
                match: '',
                collection_name: [],
            }),
            {
                asset_id: '9007199254740993',
                template_id: '007',
                offer_id: '9007199254740993',
                sale_id: '9007199254740993',
                link_id: '-5',
                template_mint: '4294967295',
                public_key: String(PublicKey.from(publicKey)),
                min_price: '1e-8',
                owner: ' alice ',
                match: '',
                collection_name: '',
            }
        )
    })

    test('serializeQueryParams writes the largest number in full', function () {
        const {value} = serializeQueryParams({value: Number.MAX_VALUE})
        assert.strictEqual(value, BigInt(Number.MAX_VALUE).toString())
    })

    test('serializeQueryParams sends arrays and Antelope floats exactly as String does', function () {
        class AssetIds extends Array<number> {
            constructor(ids: number[]) {
                super(...ids)
            }
        }
        class KeyedIds extends Array<number> {
            [Symbol.iterator]() {
                return this.keys()
            }
        }
        class Owners extends Array<UInt64> {
            toString() {
                return Array.from(this, (value) => String(Name.from(value))).join(',')
            }
        }
        const makers: (() => unknown)[] = [
            () => Float64.from(1e-8),
            () => Float32.from(2.5),
            () => [2 ** 60, UInt64.from('9007199254740993'), 1e21, '007'],
            () => [1, undefined, null, 2],
            () => [3, 'null'],
            () => [1e-8, Float64.from(2.5)],
            () => [0, false, 1],
            () => [1, , 2],
            () => [],
            () => new AssetIds([1, 2]),
            () => KeyedIds.of(15, 29),
            () => Owners.of(Name.from('alice').value),
            () => Object.assign([Name.from('alice').value], {toString: () => 'alice'}),
            () => Object.assign([1, 2], {join: () => '7'}),
            () => {
                const growing = [1, 2]
                Object.defineProperty(growing, '0', {
                    get() {
                        growing.push(3)
                        return 1
                    },
                })
                return growing
            },
            () => {
                const circular: unknown[] = [3]
                circular.push(circular)
                return circular
            },
        ]
        for (const make of makers) {
            assert.strictEqual(serializeQueryParams({value: make()}).value, String(make()))
        }
        assert.strictEqual(
            serializeQueryParams({owner: Owners.of(Name.from('alice').value)}).owner,
            'alice'
        )
    })

    test('serializeQueryParams leaves the options object unchanged', function () {
        const options = {owner: undefined, limit: 1, template_id: [1, 2]}
        serializeQueryParams(options)
        assert.deepStrictEqual(options, {owner: undefined, limit: 1, template_id: [1, 2]})
        assert.isTrue('owner' in options)
    })

    test('serializeQueryParams keeps the JSON type of untyped data filters', function () {
        assert.deepStrictEqual(
            serializeQueryParams({
                'data.level': 3,
                'data.tag': true,
                'data.label': '3',
                'template_data.name': 'Sword',
                'template_data.power': 7,
                'mutable_data.count': 0,
                'immutable_data.rare': false,
            }),
            {
                'data.level': 3,
                'data.tag': true,
                'data.label': '3',
                'template_data.name': 'Sword',
                'template_data.power': 7,
                'mutable_data.count': 0,
                'immutable_data.rare': false,
            }
        )
    })

    test('serializeQueryParams sends typed and wrapped data filters as their text', function () {
        assert.deepStrictEqual(
            serializeQueryParams({
                'data:number.level': 3,
                'data:bool.tag': true,
                'data:text.small': 1e-8,
                'data:text.big': 2 ** 60,
                'data.price': Float64.from(1e-8),
                'data.empty': null,
                'template_data:number.power': 7,
                'mutable_data:bool.used': 1,
                'data:bool.count': 1,
                'immutable_data:text.rarity': 'rare',
                'data:bool.off': false,
                'template_data:bool.zero': 0,
                'immutable_data:bool.on': true,
                'data.unset': undefined,
                'mutable_data:text.unset': undefined,
            }),
            {
                'data:number.level': '3',
                'data:bool.tag': 'true',
                'data:text.small': '1e-8',
                'data:text.big': '1152921504606847000',
                'data.price': String(Float64.from(1e-8)),
                'data.empty': 'null',
                'template_data:number.power': '7',
                'mutable_data:bool.used': '1',
                'data:bool.count': '1',
                'immutable_data:text.rarity': 'rare',
                'data:bool.off': 'false',
                'template_data:bool.zero': '0',
                'immutable_data:bool.on': 'true',
            }
        )
    })

    test('buildBodyParams leaves the extra options object unchanged', function () {
        const extra = {'data.rarity': 'rare'}
        buildBodyParams({owner: ['alice'], page: 2}, extra)
        assert.deepStrictEqual(extra, {'data.rarity': 'rare'})
        assert.deepStrictEqual(buildBodyParams({owner: undefined}, extra), {'data.rarity': 'rare'})
        const body = buildBodyParams(undefined, extra)
        assert.notStrictEqual(body, extra)
        assert.deepStrictEqual(body, {'data.rarity': 'rare'})
    })

    test('buildBodyParams forwards values the API rejects', function () {
        assert.deepStrictEqual(buildBodyParams({min_price: NaN, max_price: -Infinity}), {
            min_price: 'NaN',
            max_price: '-Infinity',
        })
    })

    test('buildBodyParams lets a set option override the same key in extra options', function () {
        assert.deepStrictEqual(buildBodyParams({limit: 5}, {limit: '1', sort: 'name'}), {
            limit: '5',
            sort: 'name',
        })
        assert.deepStrictEqual(buildBodyParams({owner: undefined}, {owner: 'alice'}), {
            owner: 'alice',
        })
        assert.deepStrictEqual(
            buildBodyParams({is_transferable: false}, {is_transferable: 'true'}),
            {
                is_transferable: 'false',
            }
        )
        assert.deepStrictEqual(
            buildBodyParams(
                {min_assets: 0, template_id: null, match: ''},
                {min_assets: '5', template_id: '7', match: 'x'}
            ),
            {min_assets: '0', template_id: 'null', match: ''}
        )
    })

    test('get_assets posts numeric, boolean, array and data filters', async function () {
        const {client, bodies} = capturingClient()

        await client.atomicassets.v1.get_assets({
            min_template_mint: 5,
            is_transferable: false,
            template_id: [1, 2],
            asset_id: [UInt64.from('1152921504606846976')],
            owner: undefined,
            limit: 1,
            ...{'data.level': 3, 'data:text.small': 1e-8, 'data:bool.foil': true},
        })
        await client.atomicassets.v1.get_assets({template_id: null as any})

        assert.deepStrictEqual(bodies, [
            {
                min_template_mint: '5',
                is_transferable: 'false',
                template_id: '1,2',
                asset_id: '1152921504606846976',
                limit: '1',
                'data.level': 3,
                'data:text.small': '1e-8',
                'data:bool.foil': 'true',
            },
            {template_id: 'null'},
        ])
    })

    test('get_assets posts extra options with and without other options', async function () {
        const {client, bodies} = capturingClient()

        await client.atomicassets.v1.get_assets(undefined, {'data.rarity': 'rare'})
        await client.atomicassets.v1.get_assets({limit: 1}, {sort: 'name', limit: '9'})

        assert.deepStrictEqual(bodies, [{'data.rarity': 'rare'}, {sort: 'name', limit: '1'}])
    })

    test('get_templates posts a zero supply filter', async function () {
        const {client, bodies} = capturingClient()

        await client.atomicassets.v1.get_templates({issued_supply: 0, has_assets: true})

        assert.deepStrictEqual(bodies, [{issued_supply: '0', has_assets: 'true'}])
    })

    test('get_sales posts price filters as decimals', async function () {
        const {client, bodies} = capturingClient()

        await client.atomicmarket.v2.get_sales({
            symbol: 'WAX',
            min_price: 0.00000001,
            max_price: Float64.from(2.5),
        })

        assert.deepStrictEqual(bodies, [{symbol: 'WAX', min_price: '0.00000001', max_price: '2.5'}])
    })

    test('get_asset rejects a dot segment before it requests anything', async function () {
        let error: unknown

        try {
            await atomicassets.atomicassets.v1.get_asset('..')
        } catch (caught) {
            error = caught
        }

        assert.instanceOf(error, Error)
        assert.match((error as Error).message, /^Invalid path segment '\.\.'/)
    })
})
