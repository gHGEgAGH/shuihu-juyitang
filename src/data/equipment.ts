import equipmentRaw from './equipment.json' with { type: 'json' };
import type { EquipDef } from '../engine/types.ts';

export const DEFAULT_EQUIPMENT: EquipDef[] = equipmentRaw as EquipDef[];
