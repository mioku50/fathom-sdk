import { z } from 'zod';

export const VerdictSchema = z.enum(['tradeable', 'caution', 'illiquid', 'unverified']);

export const ExitSchema = z.object({
  fillable: z.boolean().nullable(),
  proceeds_usd: z.number().nullable(),
  price_impact_bps: z.number().nullable(),
  execution_price_usd: z.number().nullable(),
  max_size_at_100bps_usd: z.number().nullable().optional(),
  round_trip_cost_bps: z.number().nullable().optional()
});

export const PriceTrustSchema = z.object({
  confidence: z.number(),
  measured_weight: z.number(),
  sources: z.number(),
  dispersion_bps: z.number().nullable(),
  twap_deviation_bps: z.number().nullable()
});

export const SimulationSchema = z.object({
  status: z.enum([
    'verified',
    'honeypot',
    'seller_blocked',
    'buy_failed',
    'unsupported_pool',
    'rpc_unavailable'
  ]),
  method: z.literal('eth_simulateV1'),
  block_number: z.number().nullable(),
  dex: z.string().nullable(),
  pool: z.string().nullable(),
  trader: z.string(),
  seller_tested: z.boolean(),
  probe_size_usd: z.number().nullable(),
  honeypot: z.boolean().nullable(),
  buy_tax_bps: z.number().nullable(),
  sell_tax_bps: z.number().nullable(),
  transfer_tax_detected: z.boolean().nullable(),
  b20_seller_allowed: z.boolean().nullable(),
  steps: z.object({
    buy: z.boolean().nullable(),
    approve: z.boolean().nullable(),
    sell: z.boolean().nullable(),
    direct_transfer: z.boolean().nullable()
  }),
  failure_reason: z.string().nullable()
});

export const AttestationSchema = z.object({
  scheme: z.literal('eip712'),
  signer: z.string(),
  signature: z.string(),
  digest: z.string(),
  domain: z.object({
    name: z.string(),
    version: z.string(),
    chainId: z.number(),
    verifyingContract: z.string()
  }),
  primary_type: z.literal('PreTradeAttestation'),
  message: z.object({
    token: z.string(),
    seller: z.string(),
    sizeUsdE6: z.string(),
    verdict: z.number(),
    proceedsUsdE6: z.string(),
    priceImpactBps: z.number(),
    buyTaxBps: z.number(),
    sellTaxBps: z.number(),
    honeypot: z.boolean(),
    paused: z.boolean(),
    blockNumber: z.string(),
    expiresAt: z.string()
  }),
  verdict_label: VerdictSchema,
  block_number: z.number(),
  expires_at: z.number(),
  expires_at_iso: z.string()
});

/**
 * Canonical Zod schema for Fathom Assessment responses.
 *
 * NOTE (Finding 1): `symbol` and `price_usd` MUST be optional because Fathom returns
 * an unverified assessment (`UnverifiedAssessment = Omit<Assessment, 'symbol' | 'price_usd'>`)
 * when a token price could not be established.
 */
export const FathomAssessmentSchema = z.object({
  token: z.string(),
  chain: z.string(),
  symbol: z.string().optional(),
  price_usd: z.number().optional(),
  verdict: VerdictSchema,
  reason: z.string(),
  size_usd: z.number(),
  exit: ExitSchema,
  price_trust: PriceTrustSchema,
  concerns: z.array(z.string()),
  unverified: z.array(z.string()),
  asset_type: z.enum(['erc20', 'b20_asset', 'b20_stock']).optional(),
  b20: z.record(z.unknown()).optional(),
  stock_reference: z.record(z.unknown()).optional(),
  asset_flags: z.array(z.string()).optional(),
  simulation: SimulationSchema.optional(),
  attestation: AttestationSchema.optional(),
  updated_at: z.string()
});

export const AssessInputSchema = z.object({
  token: z
    .string()
    .regex(/^0x[0-9a-fA-F]{40}$/, 'Token must be a valid 20-byte hex EVM address (0x...)'),
  sizeUsd: z
    .number()
    .min(1, 'sizeUsd must be at least 1')
    .max(10_000_000, 'sizeUsd cannot exceed 10,000,000')
    .default(10000)
    .optional(),
  simulate: z.boolean().optional(),
  seller: z
    .string()
    .regex(/^0x[0-9a-fA-F]{40}$/, 'Seller must be a valid 20-byte hex EVM address (0x...)')
    .optional(),
  attest: z.boolean().optional(),
  chain: z
    .literal('base', {
      errorMap: () => ({ message: "Only 'base' is accepted as chain" })
    })
    .default('base')
    .optional()
});
