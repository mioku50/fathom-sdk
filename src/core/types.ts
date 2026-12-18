import { z } from 'zod';
import {
  FathomAssessmentSchema,
  VerdictSchema,
  AssessInputSchema,
  ExitSchema,
  PriceTrustSchema,
  SimulationSchema,
  AttestationSchema
} from './schemas.js';

export type FathomAssessment = z.infer<typeof FathomAssessmentSchema>;
export type Verdict = z.infer<typeof VerdictSchema>;
export type ExitInfo = z.infer<typeof ExitSchema>;
export type PriceTrustInfo = z.infer<typeof PriceTrustSchema>;
export type SimulationInfo = z.infer<typeof SimulationSchema>;
export type SignedAttestation = z.infer<typeof AttestationSchema>;
export type AssessInput = z.input<typeof AssessInputSchema>;

export interface FathomClient {
  assess(input: AssessInput): Promise<FathomAssessment>;
  attest(input: AssessInput): Promise<FathomAssessment>;
}

export interface CreateFathomClientOptions {
  fetch?: typeof globalThis.fetch;
  baseUrl?: string;
}
