import {assert} from 'chai'
import {IdentityProof} from '@wharfkit/session'
import {buildLoginRequest, readIdentityProof} from '../../src/login'
import {version} from '../../src/version'

suite('Cloud Wallet login', function () {
    const appName = 'waxitems'
    const standard = {v: version, scope: appName}
    const chainId = '1064487b3cd1a897ce03ae5b6a865651747e2e152090f99c1d19d44e01aea5a4'
    const data = {
        chainId,
        scope: appName,
        signer: {actor: 'alice', permission: 'active'},
        expiration: '2030-01-01T00:00:00',
        signature:
            'SIG_K1_K8Wm5AXSQdKYVyYFPCYbMZurcJQXZaSgXoqXAKE6uxR6Jot7otVzS55JGRhixCwNGxaGezrVckDgh88xTsiu4wzzZuP9JE',
    }

    function request(
        arbitrary: Record<string, unknown> = {},
        identityProof = false,
        name = appName
    ) {
        return buildLoginRequest(
            'https://wallet.example',
            {appName: name, arbitrary},
            identityProof
        )
    }

    function params(login: ReturnType<typeof buildLoginRequest>) {
        return Object.fromEntries(new URL(login.url.href).searchParams)
    }

    test('ordinary login sends scope and accepts a response without a proof', function () {
        assert.deepEqual(params(request()), standard)
        assert.deepEqual(params(request({identityProof: true})), standard)
        assert.deepEqual(params(request({cloudwallet: {identityProof: 'true'}})), standard)
        assert.isUndefined(readIdentityProof(undefined, request(), chainId))
    })

    test('a boolean Cloud Wallet override takes precedence over the plugin setting', function () {
        const enabled = {...standard, proof: 'true'}
        assert.deepEqual(params(request({}, true)), enabled)
        assert.deepEqual(params(request({cloudwallet: {identityProof: true}, nonce: ''})), enabled)
        assert.deepEqual(params(request({cloudwallet: {identityProof: false}}, true)), standard)
        assert.deepEqual(params(request({cloudwallet: {identityProof: 'false'}}, true)), enabled)
    })

    test('accepts a matching app-scoped proof', function () {
        const proof = readIdentityProof({data}, request({}, true), chainId)
        assert.instanceOf(proof, IdentityProof)
        assert.equal(String(proof?.scope), appName)
    })

    test('sends the original app name but compares the normalized Antelope scope', function () {
        const name = 'Test & Demo + #1'
        const login = request({}, true, name)
        assert.deepEqual(params(login), {...standard, scope: name, proof: 'true'})
        const proof = readIdentityProof({data: {...data, scope: '.est....emo'}}, login, chainId)
        assert.equal(String(proof?.scope), '.est....emo')
    })

    test('a nonce takes precedence as the signed scope with or without the proof flag', function () {
        const nonce = 'abcd'
        const expected = {...standard, n: 'YWJjZA=='}
        const legacy = request({nonce})
        const both = request({nonce}, true)
        assert.deepEqual(params(legacy), expected)
        assert.deepEqual(params(both), {...expected, proof: 'true'})
        for (const login of [legacy, both]) {
            const proof = readIdentityProof({data: {...data, scope: nonce}}, login, chainId)
            assert.equal(String(proof?.scope), nonce)
            assert.throws(() => readIdentityProof({data}, login, chainId), /scope/)
        }
    })

    test('rejects missing proofs for every opt-in path', function () {
        for (const login of [
            request({}, true),
            request({cloudwallet: {identityProof: true}}),
            request({nonce: 'abcd'}),
        ]) {
            assert.throws(() => readIdentityProof(undefined, login, chainId), /did not return/)
        }
    })

    test('rejects a proof for a different chain or app', function () {
        const login = request({}, true)
        assert.throws(() => readIdentityProof({data}, login, '00'.repeat(32)), /chain/)
        assert.throws(
            () => readIdentityProof({data: {...data, scope: 'other'}}, login, chainId),
            /scope/
        )
    })
})
