import {
  getAddress,
  hashTypedData,
  recoverTypedDataAddress,
  type Address,
  type Hex
} from 'viem';
import type { SignedAttestation } from './types.js';

export const VERDICT_TO_UINT8 = {
  unverified: 0,
  illiquid: 1,
  caution: 2,
  tradeable: 3
} as const;

export const PRE_TRADE_ATTESTATION_TYPES = {
  PreTradeAttestation: [
    { name: 'token', type: 'address' },
    { name: 'seller', type: 'address' },
    { name: 'sizeUsdE6', type: 'uint256' },
    { name: 'verdict', type: 'uint8' },
    { name: 'proceedsUsdE6', type: 'uint256' },
    { name: 'priceImpactBps', type: 'uint32' },
    { name: 'buyTaxBps', type: 'uint16' },
    { name: 'sellTaxBps', type: 'uint16' },
    { name: 'honeypot', type: 'bool' },
    { name: 'paused', type: 'bool' },
    { name: 'blockNumber', type: 'uint64' },
    { name: 'expiresAt', type: 'uint64' }
  ]
} as const;

export interface VerifyAttestationResult {
  valid: boolean;
  recoveredSigner: Address | null;
  expired: boolean;
  reason?: string;
}

export async function verifyPreTradeAttestation(
  attestation: SignedAttestation,
  options?: { expectedSigner?: string; nowSeconds?: number }
): Promise<VerifyAttestationResult> {
  const nowSec = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
  const expired = nowSec > attestation.expires_at;

  try {
    const typedMessage = {
      token: getAddress(attestation.message.token),
      seller: getAddress(attestation.message.seller),
      sizeUsdE6: BigInt(attestation.message.sizeUsdE6),
      verdict: attestation.message.verdict,
      proceedsUsdE6: BigInt(attestation.message.proceedsUsdE6),
      priceImpactBps: attestation.message.priceImpactBps,
      buyTaxBps: attestation.message.buyTaxBps,
      sellTaxBps: attestation.message.sellTaxBps,
      honeypot: attestation.message.honeypot,
      paused: attestation.message.paused,
      blockNumber: BigInt(attestation.message.blockNumber),
      expiresAt: BigInt(attestation.message.expiresAt)
    };

    const domain = {
      ...attestation.domain,
      verifyingContract: getAddress(attestation.domain.verifyingContract)
    };

    const expectedDigest = hashTypedData({
      domain,
      types: PRE_TRADE_ATTESTATION_TYPES,
      primaryType: 'PreTradeAttestation',
      message: typedMessage
    });

    if (expectedDigest.toLowerCase() !== attestation.digest.toLowerCase()) {
      return {
        valid: false,
        recoveredSigner: null,
        expired,
        reason: 'digest_mismatch'
      };
    }

    const recoveredSigner = await recoverTypedDataAddress({
      domain,
      types: PRE_TRADE_ATTESTATION_TYPES,
      primaryType: 'PreTradeAttestation',
      message: typedMessage,
      signature: attestation.signature as Hex
    });

    if (recoveredSigner.toLowerCase() !== attestation.signer.toLowerCase()) {
      return {
        valid: false,
        recoveredSigner,
        expired,
        reason: 'signer_mismatch'
      };
    }

    if (
      options?.expectedSigner &&
      recoveredSigner.toLowerCase() !== options.expectedSigner.toLowerCase()
    ) {
      return {
        valid: false,
        recoveredSigner,
        expired,
        reason: 'unexpected_signer'
      };
    }

    if (expired) {
      return {
        valid: false,
        recoveredSigner,
        expired: true,
        reason: 'expired'
      };
    }

    return {
      valid: true,
      recoveredSigner,
      expired: false
    };
  } catch (err: any) {
    return {
      valid: false,
      recoveredSigner: null,
      expired,
      reason: err?.message ? String(err.message) : 'invalid_signature'
    };
  }
}
