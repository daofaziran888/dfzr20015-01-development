import type { EntryRow } from '@/data/types'
import { isValidLatitude, isValidLongitude } from '@/services/gps-service'

export const MODULE = 'marker'
export const ENTITY = '坐标标记'
export const NAME = 'GPS标点'
export const OPERATION_TERM = "保存坐标"
export const FIELDS = ["经度坐标", "纬度坐标", "标记描述", "标记时间", "登记编号", "负责人", "生效版本", "备注说明"]
export const REQUIRED_FIELDS = ["经度坐标", "纬度坐标", "标记描述"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"保存坐标": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  const missing = REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
  if (!missing.length) {
    if (!isValidLatitude(values['纬度坐标'] ?? '')) {
      missing.push('纬度坐标（需为 -90 到 90 之间的数字）')
    }
    if (!isValidLongitude(values['经度坐标'] ?? '')) {
      missing.push('经度坐标（需为 -180 到 180 之间的数字）')
    }
  }
  return missing
}

export function actionTarget(action: string): string | undefined {
  return ACTION_RULES[action]
}

export function domainSnapshot(rows: EntryRow[]) {
  return {
    module: MODULE,
    entity: ENTITY,
    artifact: `${ENTITY}状态记录`,
    count: rows.length,
    abnormal: rows.filter((row) => row.abnormal).length,
    byStatus: Object.fromEntries(
      STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]),
    ),
  }
}
