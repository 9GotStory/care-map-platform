import type { ReactNode } from 'react';

/**
 * DESIGN.md's Data-Quality Tag: 13px/600 Data-Quality Violet on Violet Wash, a 1px
 * violet outline, 4px corners, 20px tall. A missing or unreadable value is never blank.
 */
export function DataQualityTag({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex h-5 items-center rounded-[4px] border border-dq bg-dq-tint px-1.5 text-label font-semibold whitespace-nowrap text-dq">
      {children}
    </span>
  );
}
