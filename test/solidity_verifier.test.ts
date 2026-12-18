import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  concat,
  encodeAbiParameters,
  getAddress,
  hashTypedData,
  keccak256,
  parseAbiParameters,
  stringToHex
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import {
  PRE_TRADE_ATTESTATION_TYPES,
  VERDICT_TO_UINT8,
  verifyPreTradeAttestation
} from '../src/core/attestation.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOL_PATH = path.join(ROOT, 'contracts/FathomPreTradeVerifier.sol');

const TYPE_STRING =
  'PreTradeAttestation(address token,address seller,uint256 sizeUsdE6,uint8 verdict,uint256 proceedsUsdE6,uint32 priceImpactBps,uint16 buyTaxBps,uint16 sellTaxBps,bool honeypot,bool paused,uint64 blockNumber,uint64 expiresAt)';

// Test-only throwaway Anvil #0 key — never used in production or for real funds.
const TEST_ONLY_SIGNER_KEY =
  '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80' as const;

describe('contracts/FathomPreTradeVerifier.sol parity', () => {
  const source = fs.readFileSync(SOL_PATH, 'utf8');

  it('hardcodes the exact keccak256 PRE_TRADE_ATTESTATION_TYPEHASH', () => {
    const expectedTypehash = keccak256(stringToHex(TYPE_STRING));
    expect(expectedTypehash).toBe(
      '0xadb33f3cb8f94d98054f40c9254d275704db19dea919269cf9bf851d8eecb81f'
    );
    expect(source).toContain(expectedTypehash);
  });

  it('matches all 12 PreTradeAttestation fields in exact SDK order', () => {
    const structMatch = /struct PreTradeAttestation\s*\{([\s\S]*?)\}/m.exec(source);
    expect(structMatch).not.toBeNull();

    const parsedFields = structMatch![1]
      .split(';')
      .map(line => line.trim())
      .filter(Boolean)
      .map(decl => {
        const [type, name] = decl.split(/\s+/);
        return { name, type };
      });

    expect(parsedFields).toEqual([...PRE_TRADE_ATTESTATION_TYPES.PreTradeAttestation]);
  });

  it('produces identical EIP-712 digest from Solidity ABI encoding and viem hashTypedData', async () => {
    const account = privateKeyToAccount(TEST_ONLY_SIGNER_KEY);
    const domain = {
      name: 'FathomPreTradeOracle',
      version: '1',
      chainId: 8453,
      verifyingContract: '0x0000000000000000000000000000000000000000' as const
    };

    const nowSec = 1_800_000_000;
    const expiresAtSec = nowSec + 60;
    const message = {
      token: getAddress('0x940181a94A35A4569E4529A3CDfB74e38FD98631'),
      seller: getAddress('0x0000000000000000000000000000000000000000'),
      sizeUsdE6: '10000000000',
      verdict: VERDICT_TO_UINT8.tradeable,
      proceedsUsdE6: '9951960000',
      priceImpactBps: 48,
      buyTaxBps: 0,
      sellTaxBps: 0,
      honeypot: false,
      paused: false,
      blockNumber: '25000000',
      expiresAt: String(expiresAtSec)
    };

    const typedValues = {
      token: message.token,
      seller: message.seller,
      sizeUsdE6: BigInt(message.sizeUsdE6),
      verdict: message.verdict,
      proceedsUsdE6: BigInt(message.proceedsUsdE6),
      priceImpactBps: message.priceImpactBps,
      buyTaxBps: message.buyTaxBps,
      sellTaxBps: message.sellTaxBps,
      honeypot: message.honeypot,
      paused: message.paused,
      blockNumber: BigInt(message.blockNumber),
      expiresAt: BigInt(message.expiresAt)
    };

    const viemDigest = hashTypedData({
      domain,
      types: PRE_TRADE_ATTESTATION_TYPES,
      primaryType: 'PreTradeAttestation',
      message: typedValues
    });

    const domainTypehash = keccak256(
      stringToHex('EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)')
    );
    const domainSeparator = keccak256(
      encodeAbiParameters(parseAbiParameters('bytes32, bytes32, bytes32, uint256, address'), [
        domainTypehash,
        keccak256(stringToHex(domain.name)),
        keccak256(stringToHex(domain.version)),
        BigInt(domain.chainId),
        domain.verifyingContract
      ])
    );

    const typehash = keccak256(stringToHex(TYPE_STRING));
    const structHash = keccak256(
      encodeAbiParameters(
        parseAbiParameters(
          'bytes32, address, address, uint256, uint8, uint256, uint32, uint16, uint16, bool, bool, uint64, uint64'
        ),
        [
          typehash,
          typedValues.token,
          typedValues.seller,
          typedValues.sizeUsdE6,
          typedValues.verdict,
          typedValues.proceedsUsdE6,
          typedValues.priceImpactBps,
          typedValues.buyTaxBps,
          typedValues.sellTaxBps,
          typedValues.honeypot,
          typedValues.paused,
          typedValues.blockNumber,
          typedValues.expiresAt
        ]
      )
    );

    const solidityDigest = keccak256(concat(['0x1901', domainSeparator, structHash]));
    expect(solidityDigest).toBe(viemDigest);

    const signature = await account.signTypedData({
      domain,
      types: PRE_TRADE_ATTESTATION_TYPES,
      primaryType: 'PreTradeAttestation',
      message: typedValues
    });

    const result = await verifyPreTradeAttestation(
      {
        scheme: 'eip712',
        signer: account.address,
        signature,
        digest: solidityDigest,
        domain,
        primary_type: 'PreTradeAttestation',
        message,
        verdict_label: 'tradeable',
        block_number: 25_000_000,
        expires_at: expiresAtSec,
        expires_at_iso: new Date(expiresAtSec * 1000).toISOString()
      },
      { expectedSigner: account.address, nowSeconds: nowSec }
    );

    expect(result).toEqual({
      valid: true,
      recoveredSigner: account.address,
      expired: false
    });
  });
});
