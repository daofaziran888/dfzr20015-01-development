import type { EntryRow } from '@/data/types'

export const MODULE = 'draft'
export const ENTITY = '草稿箱'
export const NAME = '离线草稿'
export const OPERATION_TERM = "同步提交"
export const FIELDS = ["草稿类型", "创建时间", "最后编辑", "上传状态", "登记编号", "负责人", "生效版本", "备注说明"]
export const REQUIRED_FIELDS = ["草稿类型", "创建时间", "最后编辑"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"同步提交": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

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
