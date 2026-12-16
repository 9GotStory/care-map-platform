/** How many items one page of a queue holds. */
export const QUEUE_PAGE_SIZE = 50;

/** The page an item stands on and its place there, from how many come before it. */
export const placeOf = ({ before, listed }: { before: number; listed: boolean }) => ({
  page: Math.floor(before / QUEUE_PAGE_SIZE) + 1,
  index: before % QUEUE_PAGE_SIZE,
  listed,
});

/** The village and subdistrict a queue's row is in, as its query reads them. */
export interface QueuePlaceRow {
  villageCode: string | null;
  villageNumber: number | null;
  villageName: string | null;
  subdistrictCode: string | null;
  subdistrictName: string | null;
}

/** The village and subdistrict of a queue's row, or none when no village is recorded. */
export function whereFrom(row: QueuePlaceRow) {
  const { villageCode, villageNumber, villageName, subdistrictCode, subdistrictName } = row;
  return {
    village:
      villageCode === null || villageNumber === null || villageName === null
        ? null
        : { code: villageCode, villageNumber, name: villageName },
    subdistrict:
      subdistrictCode === null || subdistrictName === null
        ? null
        : { code: subdistrictCode, name: subdistrictName },
  };
}
