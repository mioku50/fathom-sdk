// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.20;

/**
 * @title FathomPreTradeVerifier
 * @notice On-chain EIP-712 verifier and execution guard for Fathom pre-trade risk attestations on Base.
 * @dev Matches the live domain, struct layout, and sentinels served by `GET /v1/attestation/spec`.
 */
contract FathomPreTradeVerifier {
    string public constant DOMAIN_NAME = "FathomPreTradeOracle";
    string public constant DOMAIN_VERSION = "1";
    uint256 public constant BASE_CHAIN_ID = 8453;

    bytes32 public constant EIP712_DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");

    /// @dev keccak256("PreTradeAttestation(address token,address seller,uint256 sizeUsdE6,uint8 verdict,uint256 proceedsUsdE6,uint32 priceImpactBps,uint16 buyTaxBps,uint16 sellTaxBps,bool honeypot,bool paused,uint64 blockNumber,uint64 expiresAt)")
    bytes32 public constant PRE_TRADE_ATTESTATION_TYPEHASH =
        0xadb33f3cb8f94d98054f40c9254d275704db19dea919269cf9bf851d8eecb81f;

    uint8 public constant VERDICT_UNVERIFIED = 0;
    uint8 public constant VERDICT_ILLIQUID = 1;
    uint8 public constant VERDICT_CAUTION = 2;
    uint8 public constant VERDICT_TRADEABLE = 3;

    uint32 public constant PRICE_IMPACT_UNKNOWN = type(uint32).max; // 0xffffffff
    uint16 public constant TAX_UNKNOWN = type(uint16).max; // 0xffff

    uint256 private constant SECP256K1N_HALF =
        0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0;

    struct PreTradeAttestation {
        address token;
        address seller;
        uint256 sizeUsdE6;
        uint8 verdict;
        uint256 proceedsUsdE6;
        uint32 priceImpactBps;
        uint16 buyTaxBps;
        uint16 sellTaxBps;
        bool honeypot;
        bool paused;
        uint64 blockNumber;
        uint64 expiresAt;
    }

    address public immutable oracleSigner;
    address public immutable verifyingContract;
    uint256 public immutable chainId;
    bytes32 public immutable DOMAIN_SEPARATOR;

    error InvalidOracleSigner();
    error AttestationExpired();
    error InvalidSignature();
    error TokenMismatch();
    error SellerMismatch();
    error SizeTooSmall();
    error VerdictNotTradeable();
    error HoneypotDetected();
    error AssetPaused();
    error PriceImpactTooHigh();
    error SellTaxTooHigh();

    /**
     * @param _oracleSigner Authorized Fathom EIP-712 signer (live signer: 0x36963e57a48dDC0DC4645D4470b3EBA9d75C2442).
     * @param _verifyingContract Domain verifyingContract (pass address(0) to match the default API domain).
     * @param _chainId Target chain ID (pass 0 or 8453 for Base mainnet).
     */
    constructor(address _oracleSigner, address _verifyingContract, uint256 _chainId) {
        if (_oracleSigner == address(0)) revert InvalidOracleSigner();

        uint256 resolvedChainId = _chainId == 0 ? BASE_CHAIN_ID : _chainId;
        oracleSigner = _oracleSigner;
        verifyingContract = _verifyingContract;
        chainId = resolvedChainId;
        DOMAIN_SEPARATOR = keccak256(
            abi.encode(
                EIP712_DOMAIN_TYPEHASH,
                keccak256(bytes(DOMAIN_NAME)),
                keccak256(bytes(DOMAIN_VERSION)),
                resolvedChainId,
                _verifyingContract
            )
        );
    }

    function structHash(PreTradeAttestation calldata a) public pure returns (bytes32) {
        return keccak256(
            abi.encode(
                PRE_TRADE_ATTESTATION_TYPEHASH,
                a.token,
                a.seller,
                a.sizeUsdE6,
                a.verdict,
                a.proceedsUsdE6,
                a.priceImpactBps,
                a.buyTaxBps,
                a.sellTaxBps,
                a.honeypot,
                a.paused,
                a.blockNumber,
                a.expiresAt
            )
        );
    }

    function digest(PreTradeAttestation calldata a) public view returns (bytes32) {
        return keccak256(abi.encodePacked("\x19\x01", DOMAIN_SEPARATOR, structHash(a)));
    }

    function recoverSigner(
        PreTradeAttestation calldata a,
        bytes calldata signature
    ) public view returns (address) {
        if (signature.length != 65) return address(0);

        bytes32 r = bytes32(signature[0:32]);
        bytes32 s = bytes32(signature[32:64]);
        uint8 v = uint8(signature[64]);
        if (v < 27) v += 27;

        if (v != 27 && v != 28) return address(0);
        if (uint256(s) > SECP256K1N_HALF) return address(0);

        return ecrecover(digest(a), v, r, s);
    }

    function verify(
        PreTradeAttestation calldata a,
        bytes calldata signature
    ) public view returns (bool) {
        if (block.timestamp > a.expiresAt) return false;
        address recovered = recoverSigner(a, signature);
        return recovered != address(0) && recovered == oracleSigner;
    }

    /**
     * @notice Enforces signature validity, freshness, tradeable verdict, non-honeypot/non-paused flags, and slippage/tax bounds.
     */
    function requireTradeable(
        PreTradeAttestation calldata a,
        bytes calldata signature,
        address expectedToken,
        address expectedSeller,
        uint256 minSizeUsdE6,
        uint32 maxPriceImpactBps,
        uint16 maxSellTaxBps
    ) external view {
        if (block.timestamp > a.expiresAt) revert AttestationExpired();
        address recovered = recoverSigner(a, signature);
        if (recovered == address(0) || recovered != oracleSigner) revert InvalidSignature();
        if (a.token != expectedToken) revert TokenMismatch();
        if (expectedSeller != address(0) && a.seller != expectedSeller) revert SellerMismatch();
        if (a.sizeUsdE6 < minSizeUsdE6) revert SizeTooSmall();
        if (a.verdict != VERDICT_TRADEABLE) revert VerdictNotTradeable();
        if (a.honeypot) revert HoneypotDetected();
        if (a.paused) revert AssetPaused();
        if (a.priceImpactBps == PRICE_IMPACT_UNKNOWN || a.priceImpactBps > maxPriceImpactBps) {
            revert PriceImpactTooHigh();
        }
        if (a.sellTaxBps == TAX_UNKNOWN || a.sellTaxBps > maxSellTaxBps) {
            revert SellTaxTooHigh();
        }
    }
}
