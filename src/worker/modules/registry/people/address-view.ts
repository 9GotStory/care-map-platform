import type { AddressRow } from './person-repository';

/** An address as every page shows it: the house, its village and subdistrict, and how far to trust its location. */
export function addressView(address: AddressRow) {
  return {
    houseNumber: address.houseNumber,
    village: {
      code: address.villageCode,
      villageNumber: address.villageNumber,
      name: address.villageName,
    },
    subdistrict: { code: address.subdistrictCode, name: address.subdistrictName },
    // How far to trust the location: its state, and a verified one's accuracy (#17).
    location: { state: address.locationState, accuracyMeters: address.accuracyMeters },
  };
}
