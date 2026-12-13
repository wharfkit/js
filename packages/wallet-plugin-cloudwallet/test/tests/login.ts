import {assert} from 'chai'
import {buildLoginUrl} from '../../src/login'
import {version} from '../../src/version'

suite('Cloud Wallet login URL', function () {
    const appName = 'Test & Demo + #1'
    const standard = {v: version, scope: appName}

    function params(arbitrary: Record<string, unknown>) {
        const url = buildLoginUrl('https://wallet.example', {appName, arbitrary})
        return Object.fromEntries(new URL(url.href).searchParams)
    }

    test('sends the plain app name as scope without requesting a proof by default', function () {
        assert.deepEqual(params({}), standard)
        assert.deepEqual(params({identityProof: false}), standard)
        assert.deepEqual(params({identityProof: 'true'}), standard)
    })

    test('requests a proof on opt-in and ignores an empty nonce', function () {
        const expected = {...standard, proof: 'true'}
        assert.deepEqual(params({identityProof: true}), expected)
        assert.deepEqual(params({identityProof: true, nonce: ''}), expected)
    })

    test('sends the base64 nonce independently of the proof flag', function () {
        const expected = {...standard, n: 'YWJjZA=='}
        assert.deepEqual(params({nonce: 'abcd'}), expected)
        assert.deepEqual(params({nonce: 'abcd', identityProof: false}), expected)
        assert.deepEqual(params({nonce: 'abcd', identityProof: true}), {...expected, proof: 'true'})
    })
})
