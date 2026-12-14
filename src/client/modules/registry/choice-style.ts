/**
 * The outline of a choice that is a label around its radio (DESIGN.md: options):
 * the registry cover colour when chosen, Critical when the group blocks saving,
 * else the control hairline. No registry wash is approved yet (#106).
 */
export function choiceOutline(checked: boolean, invalid: boolean): string {
  if (checked) return 'border-[1.5px] border-registry';
  if (invalid) return 'border-[1.5px] border-crit';
  return 'border border-ctl hover:border-mute';
}
