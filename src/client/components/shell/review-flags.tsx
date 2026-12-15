import { reviewFlag } from '@/lib/review-labels';
import { DataQualityTag } from './data-quality-tag';

/**
 * The open Data Quality Review items about a Person or their Dwelling, as flags on
 * whatever list or page shows them (Spec #4 story 46), dotted because they wait to be decided. The same words are said once.
 */
export function ReviewFlags({ reviews }: { reviews: readonly string[] }) {
  const flags = new Set(reviews.map((review) => reviewFlag(review)));
  return [...flags].map((flag) => (
    <DataQualityTag key={flag} dotted>
      {flag}
    </DataQualityTag>
  ));
}
