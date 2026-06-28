/** Shape of eval/report.json — shared by the eval runner (Node) and the UI (client). */

export interface PerClassMetric {
  precision: number;
  recall: number;
  support: number;
}

export interface ConfusionMatrix {
  labels: string[];
  /** matrix[actual][predicted] = count */
  matrix: number[][];
}

export interface FieldMetrics {
  accuracy: number;
  correct: number;
  total: number;
  perClass: Record<string, PerClassMetric>;
  confusion: ConfusionMatrix;
}

export interface JudgeMetrics {
  judgeModel: string;
  count: number;
  /** average 1-5 score across rubric dimensions */
  avgScore: number;
  /** distribution of rounded average scores 1..5 */
  distribution: Record<string, number>;
}

export interface EvalReport {
  generatedAt: string;
  model: string;
  setSize: number;
  category: FieldMetrics;
  priority: FieldMetrics;
  judge: JudgeMetrics | null;
  costUsd: number;
  latencyP50Ms: number;
}
