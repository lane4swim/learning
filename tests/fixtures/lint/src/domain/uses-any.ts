// Lint fixture (TC-103): `any` is forbidden in src/domain/ (NFR-MAINT-002).
export function identity(value: any): any {
  return value;
}
