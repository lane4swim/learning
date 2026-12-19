// FSRS-6 parameter optimiser (FR-087, AS-007, plan IU-039): own TypeScript, no WebAssembly.
export { buildTrainingSet, reviewCount, type TrainingItem } from './trainingSet';
export {
  clampParams,
  forwardStates,
  lossAndGradient,
  logLoss,
  PARAM_BOUNDS,
  PARAM_COUNT,
  type LossGradient,
} from './model';
export { createOptimizer, pretrainInitialStability, type Optimizer, type OptimizerOptions } from './optimizer';
