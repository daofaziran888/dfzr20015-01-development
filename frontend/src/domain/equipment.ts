import type { EntryRow } from '@/data/types'

export const MODULE = 'equipment'
export const ENTITY = '设备档案'
export const NAME = '设备管理'
export const OPERATION_TERM = "登记设备"
export const FIELDS = ["设备名称", "设备型号", "购置日期", "维护周期", "登记编号", "负责人", "生效版本", "备注说明"]
export const REQUIRED_FIELDS = ["设备名称", "设备型号", "购置日期"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"登记设备": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  return REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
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
