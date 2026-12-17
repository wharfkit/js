export interface WalletPluginCloudWalletOptions {
    supportedChains?: string[]
    url?: string
    loginTimeout?: number
    /** Request an identity proof by default for Cloud Wallet logins. */
    identityProof?: boolean
    /**
     * @deprecated Mobile app connection support has been discontinued.
     * This option is accepted for backwards compatibility and ignored.
     */
    mobileAppConnectConfig?: any
}
