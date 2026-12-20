# Fathom SDK & Base Oracle Integration Kit

Public **Apache-2.0** TypeScript SDK, fail-closed `x402` transport, Coinbase AgentKit & LangChain adapters, CLI (`fathom-assess`), Streamable HTTP MCP / `SKILL.md` specs, and Solidity EIP-712 verifier for **[Fathom Base Oracle](https://fathom-api.mioku-fathom.workers.dev)**.

- **Live API & Playground:** `https://fathom-api.mioku-fathom.workers.dev`
- **Official MCP Registry:** `io.github.mioku50/fathom-base-oracle` (`https://fathom-api.mioku-fathom.workers.dev/mcp`)
- **Coinbase x402 Bazaar:** Indexed under `https://fathom-api.mioku-fathom.workers.dev/v1/*`
- **Network:** Base mainnet (`eip155:8453`)
- **Builder Code (ERC-8021):** `bc_tzj2linw`
- **Active EIP-712 Oracle Signer:** `0x36963e57a48dDC0DC4645D4470b3EBA9d75C2442`

---

## Live API & Freemium / x402 Pricing

Standard `/v1/assess` calls and `POST /mcp` include **5 free assessments/day per IP**, plus an interactive web playground at `/`. Calls above the daily quota, batch queries, `eth_simulateV1` crash-tests, and EIP-712 attestations settle in Base native USDC (`0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`) via **x402 v2** (`exact` scheme, recipient `0x8e525BfCe1eF40Aa8075ef64E45421b5855C8909`).

| Endpoint | Price | Description |
|---|---|---|
| `GET /v1/assess?token=<addr>&size_usd=<n>` | `$0.001` (5/day free) | Real on-chain exit liquidity across Aerodrome, Slipstream, Uniswap V2/V3/V4 + `max_size_at_100bps_usd`, `round_trip_cost_bps`, NYSE/weekend session risk, and B20 stock status |
| `GET /v1/attest?token=<addr>&size_usd=<n>&seller=<addr>` | `$0.003` | Live two-pass `eth_simulateV1` `buy -> approve -> sell` crash-test (buy/sell tax bps, honeypot, B20 seller policy) + signed EIP-712 `PreTradeAttestation` |
| `GET /v1/attestation/spec` | Free | Active oracle signer, EIP-712 domain, `typehash`, verdict enum, sentinels, and Solidity struct |
| `GET /v1/b20/stocks` | Free | Full Coinbase B20 tokenized stock catalog (529+ symbols, `?aave_v4=true` for 15 Aave V4 collateral markets) |
| `GET /v1/freemium/status` | Free | Remaining daily free calls for the caller IP |
| `POST /mcp` | Free quota / x402 | Streamable HTTP MCP server (discovery at `/.well-known/mcp.json`) |

---

## Streamable HTTP MCP Server (`POST /mcp`)

Connect Claude Desktop, Cursor, Antigravity, or any MCP client directly to the live server without local installation:

```json
{
  "mcpServers": {
    "fathom": {
      "url": "https://fathom-api.mioku-fathom.workers.dev/mcp"
    }
  }
}
```

Or add directly in Claude Code:

```bash
claude mcp add --transport http fathom https://fathom-api.mioku-fathom.workers.dev/mcp
```

Exposed tools:

- **`assess_token`** — Full exit-liquidity & price-trust verdict (supports optional `simulate`, `seller`, and `attest`)
- **`check_honeypot`** — Live `eth_simulateV1` `buy -> approve -> sell` simulation + buy/sell tax bps + optional B20 seller compliance test
- **`max_safe_exit`** — Exact `max_size_at_100bps_usd` (`<= 1%` slippage ceiling) & `round_trip_cost_bps` without interpolation
- **`assess_b20_stock`** — Coinbase tokenized stock risk assessment by equity ticker (e.g. `AAPLc`, `NVDAc`, `TSLAc`, `PLTRc`) or token address

---

## TypeScript SDK (`fathom-base-sdk`)

```bash
npm install fathom-base-sdk
```

### Core Client & Attestation Verification

```typescript
import {
  createFathomClient,
  verifyPreTradeAttestation,
} from 'fathom-base-sdk';

const client = createFathomClient({
  fetch: paidFetch, // or standard fetch for free-tier calls
});

// 1. Standard exit-liquidity & B20 risk assessment
const assessment = await client.assess({
  token: '0x940181a94A35A4569E4529A3CDfB74e38FD98631',
  sizeUsd: 10000,
  chain: 'base',
});
console.log(assessment.verdict); // 'tradeable' | 'caution' | 'illiquid' | 'unverified'

// 2. Crash-test simulation + signed EIP-712 PreTradeAttestation
const attested = await client.attest({
  token: '0x940181a94A35A4569E4529A3CDfB74e38FD98631',
  sizeUsd: 10000,
});

if (attested.attestation) {
  const check = await verifyPreTradeAttestation(attested.attestation, {
    expectedSigner: '0x36963e57a48dDC0DC4645D4470b3EBA9d75C2442',
  });
  console.log(check); // { valid: true, recoveredSigner: '0x3696...', expired: false }
}
```

### Fail-Closed x402 Transport

Payment execution uses `@x402/core`, `@x402/evm`, and `@x402/fetch`, validating every payment challenge across six strict invariants before invoking `signTypedData`:

1. **Scheme:** `exact`
2. **Network:** `eip155:8453` (Base mainnet)
3. **Asset:** `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913` (Base USDC)
4. **Payee:** `0x8e525BfCe1eF40Aa8075ef64E45421b5855C8909`
5. **Amount Ceiling:** `<= 1000` atomic units (`0.001` USDC default ceiling; configurable strictly lower via `maxAmountAtomic`)
6. **Host & Path:** `https://fathom-api.mioku-fathom.workers.dev/v1/assess`

```typescript
import {
  createFathomX402Fetch,
  createFathomAttestX402Fetch,
  type EvmSigner
} from 'fathom-base-sdk';

const signer: EvmSigner = {
  address: account.address,
  signTypedData: (params) => account.signTypedData(params),
};

// /v1/assess (ceiling: 1000 atomic units = 0.001 USDC)
const paidFetch = createFathomX402Fetch({ signer });

// /v1/attest (ceiling: 3000 atomic units = 0.003 USDC, eth_simulateV1 + EIP-712)
const paidAttestFetch = createFathomAttestX402Fetch({ signer });
```

### AgentKit, LangChain & CLI

`@coinbase/agentkit` and `@langchain/core` are **optional `peerDependencies`** exported from dedicated subpaths (`fathom-base-sdk/agentkit` and `fathom-base-sdk/langchain`). Core `x402` and `EIP-712` verification users do not pull them in.

```typescript
// Coinbase AgentKit (requires @coinbase/agentkit peer)
import { AgentKit } from '@coinbase/agentkit';
import { fathomActionProvider } from 'fathom-base-sdk/agentkit';

const agentKit = await AgentKit.from({
  walletProvider,
  actionProviders: [fathomActionProvider()],
});

// LangChain (requires @langchain/core peer)
import { createFathomAssessTool } from 'fathom-base-sdk/langchain';
const tool = createFathomAssessTool({ client });
```

CLI (`fathom-assess`) reads `FATHOM_PRIVATE_KEY` or `PRIVATE_KEY` from the environment (never pass private keys as CLI arguments):

```bash
export FATHOM_PRIVATE_KEY="0x..."
# Standard exit-liquidity assessment ($0.001 USDC above free tier)
npx fathom-assess --token 0x940181a94A35A4569E4529A3CDfB74e38FD98631 --size-usd 10000

# Live eth_simulateV1 crash-test + signed EIP-712 attestation ($0.003 USDC)
npx fathom-assess --attest --token 0x940181a94A35A4569E4529A3CDfB74e38FD98631 --size-usd 10000
```

---

## On-Chain EIP-712 Verifier (`contracts/FathomPreTradeVerifier.sol`)

Smart contracts, vault strategies, and execution routers on Base can verify Fathom attestations on-chain using [`contracts/FathomPreTradeVerifier.sol`](contracts/FathomPreTradeVerifier.sol).

Live parameters (verified via `GET /v1/attestation/spec`):

- **Signer:** `0x36963e57a48dDC0DC4645D4470b3EBA9d75C2442`
- **EIP-712 Domain:** `{ name: "FathomPreTradeOracle", version: "1", chainId: 8453, verifyingContract: "0x0000000000000000000000000000000000000000" }`
- **`PRE_TRADE_ATTESTATION_TYPEHASH`:** `0xadb33f3cb8f94d98054f40c9254d275704db19dea919269cf9bf851d8eecb81f`
- **Verdict Enum:** `0 = unverified`, `1 = illiquid`, `2 = caution`, `3 = tradeable`
- **Unknown Sentinels:** `priceImpactBps = 0xffffffff` (`type(uint32).max`), `buyTaxBps / sellTaxBps = 0xffff` (`type(uint16).max`)

Key verifier methods:

- `verify(PreTradeAttestation calldata a, bytes calldata signature) -> bool`
- `requireTradeable(a, signature, expectedToken, expectedSeller, minSizeUsdE6, maxPriceImpactBps, maxSellTaxBps)` — reverts unless the signature is valid, unexpired, `verdict == VERDICT_TRADEABLE`, `honeypot == false`, `paused == false`, and measured price impact / sell tax fall within caller bounds.

---

## Repository Layout

```text
fathom-sdk/
├── contracts/
│   └── FathomPreTradeVerifier.sol   # On-chain EIP-712 pre-trade guard contract
├── src/
│   ├── core/                        # Client, Zod schemas, EIP-712 verifier, typed errors
│   ├── x402/                        # Fail-closed x402 payment transport
│   ├── agentkit/                    # Coinbase AgentKit action provider
│   └── langchain/                   # LangChain structured tool
├── bin/
│   └── fathom-assess.ts             # CLI binary
├── base-mcp/fathom.md               # Base MCP plugin spec (MIT carve-out)
├── skills/fathom/SKILL.md           # AgentSkill spec (MIT carve-out)
├── SKILL.md                         # Full Fathom service capability spec
├── examples/                        # Runnable integration examples
└── test/                            # Unit, policy, dist-artifact & Solidity parity tests
```

---

## Development & Verification

Requires Node.js `>= 18.17`:

```bash
npm ci
npm run verify   # runs tsc --noEmit, tsc -p tsconfig.build.json, and vitest run
```

---

## License

- SDK, TypeScript adapters, CLI, and `contracts/FathomPreTradeVerifier.sol`: [**Apache-2.0**](LICENSE).
- Agent registry docs (`base-mcp/fathom.md`, `skills/fathom/SKILL.md`): additionally licensed under **MIT** — see [**NOTICE**](NOTICE).
