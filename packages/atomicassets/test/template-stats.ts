import {assert} from 'chai'
import {APIClient, FetchProvider, Name, UInt8, UInt64} from '@wharfkit/antelope'
import {AtomicAssetsAPIClient, Types} from '$lib'
import {BASE_URL} from './config'

const symbol = {token_symbol: 'WAX', token_precision: 8, token_contract: 'eosio.token'}

function templateStats(expectedBody: object, summaries: object[]) {
    const results = summaries.map((summary, index) => ({
        volume: '100',
        sales: '1',
        template: {
            template_id: index + 1,
            is_transferable: true,
            is_burnable: true,
            issued_supply: '1',
            max_supply: '0',
            immutable_data: {},
            created_at_block: '1',
            created_at_time: '1000',
        },
        ...summary,
    }))
    const provider = new FetchProvider(BASE_URL, {
        fetch: async (url, init) => {
            assert.equal(new URL(url).pathname, '/atomicmarket/v1/stats/templates')
            assert.equal(init.method, 'POST')
            assert.deepEqual(JSON.parse(init.body), {symbol: 'WAX', ...expectedBody})
            return Response.json({success: true, query_time: 1, data: {symbol, results}})
        },
    })
    return new AtomicAssetsAPIClient(new APIClient({provider})).atomicmarket.v1
}

suite('get_stats_templates listing stats', function () {
    test('preserves exact sale amounts and decodes optional oracle rates', async function () {
        const amount = '9007199254740993'
        const median = 30
        const market = templateStats({include_listings: 'true', hide_unlisted_templates: 'true'}, [
            {listing_count: '2', lowest_listing_price: {...symbol, amount, median}},
            {listing_count: '1', lowest_listing_price: {...symbol, amount, median: null}},
        ])
        const {data} = await market.get_stats_templates({
            symbol: 'WAX',
            include_listings: true,
            hide_unlisted_templates: true,
        })
        const [first, second] = data.results
        assert.instanceOf(first.listing_count, UInt64)
        assert.equal(first.listing_count?.toString(), '2')
        const price = first.lowest_listing_price
        assert.instanceOf(price, Types.ListingPrice)
        assert.instanceOf(price?.amount, UInt64)
        assert.equal(price?.amount.toString(), amount)
        assert.equal(price?.token_symbol, 'WAX')
        assert.instanceOf(price?.token_precision, UInt8)
        assert.equal(price?.token_precision.toNumber(), 8)
        assert.instanceOf(price?.token_contract, Name)
        assert.equal(price?.token_contract.toString(), 'eosio.token')
        assert.instanceOf(price?.median, UInt64)
        assert.strictEqual(price?.median?.toNumber(), median)
        assert.isUndefined(second.lowest_listing_price?.median)
    })

    test('distinguishes unlisted templates from missing listing data', async function () {
        const market = templateStats({include_listings: 'true'}, [
            {listing_count: '0', lowest_listing_price: null},
            {},
        ])
        const {data} = await market.get_stats_templates({symbol: 'WAX', include_listings: true})
        const [unlisted, missing] = data.results
        assert.equal(unlisted.listing_count?.toNumber(), 0)
        assert.isUndefined(unlisted.lowest_listing_price)
        assert.isUndefined(missing.listing_count)
        assert.isUndefined(missing.lowest_listing_price)
    })

    test('omits unset flags and preserves explicit false', async function () {
        await templateStats({}, [{}]).get_stats_templates({symbol: 'WAX'})
        await templateStats({include_listings: 'false'}, [{}]).get_stats_templates({
            symbol: 'WAX',
            include_listings: false,
        })
    })
})
