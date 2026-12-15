import type { Ref } from 'react';
import { Link } from 'react-router';
import { DataQualityTag } from '@/components/shell/data-quality-tag';
import { focusRing } from '@/components/shell/form-controls';
import { itemTypeName } from '@/lib/review-labels';
import { thaiDateOfInstant } from '@/lib/thai-date';
import { itemTypeKey } from '@shared/schemas/data-quality';
import { ItemStateMark } from './item-state';
import { aboutWhom, ITEM_OUTCOME_WORD, waitedText } from './item-text';
import type { ReviewAddress } from './review-address';
import type { ListedItem } from './review-queries';

function whereText({ houseNumber, village, subdistrict }: ListedItem['subject']) {
  if (!village) return null;
  return [
    houseNumber,
    `${village.name} ม.${village.villageNumber}`,
    subdistrict && `ต.${subdistrict.name}`,
  ]
    .filter(Boolean)
    .join(' ');
}

/**
 * The items, one row each, dense on a desktop and cards on a phone; beside an open item the
 * same rows stack in a narrow column. The whole row opens its item.
 */
export function ReviewList({
  ref,
  items,
  openIndex,
  address,
  onOpen,
}: {
  ref: Ref<HTMLUListElement>;
  items: readonly ListedItem[];
  /** Which row is open, or -1. */
  openIndex: number;
  address: ReviewAddress;
  onOpen: () => void;
}) {
  return (
    <ul
      ref={ref}
      aria-label={address.query.state === 'open' ? 'รายการที่รอตัดสิน' : 'รายการที่ตัดสินแล้ว'}
      className="@container tabular-nums max-sm:space-y-2.5 sm:divide-y sm:divide-rule sm:rounded-xl sm:border sm:border-line sm:bg-card"
    >
      {items.map((item, index) => (
        <ReviewRow
          key={item.handle}
          item={item}
          open={index === openIndex}
          address={address}
          onOpen={onOpen}
        />
      ))}
    </ul>
  );
}

function ReviewRow({
  item,
  open,
  address,
  onOpen,
}: {
  item: ListedItem;
  open: boolean;
  address: ReviewAddress;
  onOpen: () => void;
}) {
  const { subject } = item;
  const where = whereText(subject);
  return (
    <li
      className={`relative max-sm:rounded-xl max-sm:border max-sm:border-line max-sm:bg-card sm:first:rounded-t-xl sm:last:rounded-b-xl ${
        // The open row reads without colour: a ring all round it, and a bolder name.
        open ? 'bg-soft ring-2 ring-registry ring-inset' : 'hover:bg-row-hover'
      }`}
    >
      <div className="grid gap-x-4 gap-y-1 px-3.5 py-3 @3xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1.3fr)_minmax(0,1.1fr)] @3xl:items-center @3xl:px-4 @3xl:py-[9px]">
        <div className="min-w-0">
          <Link
            to={address.addressOf(item.handle)}
            onClick={onOpen}
            aria-current={open ? 'true' : undefined}
            className={`rounded-[4px] break-words text-ink after:absolute after:inset-0 after:rounded-xl hover:underline max-sm:text-title ${open ? 'font-bold' : 'font-semibold'} ${focusRing}`}
          >
            {aboutWhom(subject.kind, subject.firstPerson, subject.othersCount)}
          </Link>
          <p className="text-sm break-words text-mute">
            {where ?? <DataQualityTag>ยังไม่บันทึกที่อยู่</DataQualityTag>}
          </p>
        </div>
        <p className="text-sm text-pretty @3xl:text-body">{itemTypeName(itemTypeKey(item))}</p>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
          <ItemStateMark state={item.state} />{' '}
          {item.decided && <span>{ITEM_OUTCOME_WORD[item.decided.outcome]}</span>}
          {item.waitedDays !== null && <span>{waitedText(item.waitedDays)}</span>}{' '}
          <span className="text-mute">
            {item.decided ? 'ตัดสินเมื่อ ' : (item.waitedDays ?? 0) > 0 ? 'ตั้งแต่ ' : ''}
            {thaiDateOfInstant(item.decided?.at ?? item.openedAt)}
          </span>
        </p>
      </div>
    </li>
  );
}
