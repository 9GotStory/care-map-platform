/** An address as staff read it in one line: house, village and its number, subdistrict. */
export function addressLine(address: {
  houseNumber: string;
  village: { name: string; villageNumber: number };
  subdistrict: { name: string };
}): string {
  const { houseNumber, village, subdistrict } = address;
  return `${houseNumber} ${village.name} ม.${village.villageNumber} ต.${subdistrict.name}`;
}
