import type { EntryRow } from '@/data/types'

export const MODULE = 'inspection'
export const ENTITY = '巡检记录'
export const NAME = '田间巡检'
export const OPERATION_TERM = "提交巡检"
export const FIELDS = ["巡检日期", "作物阶段", "长势评分", "现场照片", "登记编号", "负责人", "生效版本", "备注说明"]
export const REQUIRED_FIELDS = ["巡检日期", "作物阶段", "长势评分"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"提交巡检": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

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
