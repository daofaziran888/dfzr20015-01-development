import type { EntryRow } from '@/data/types'
import { evaluateSoil } from '@/services/business-rules'

export const MODULE = 'soil'
export const ENTITY = '检测报告'
export const NAME = '土壤检测'
export const OPERATION_TERM = "提交检测"
export const FIELDS = ["取样地点", "pH值", "有机质", "取样日期", "登记编号", "负责人", "生效版本", "备注说明"]
export const REQUIRED_FIELDS = ["取样地点", "pH值", "有机质"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"提交检测": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  const missing = REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
  if (!missing.length) {
    const ph = parseFloat(values['pH值'] ?? '')
    if (isNaN(ph) || ph < 0 || ph > 14) {
      missing.push('pH值（需为 0-14 之间的数字）')
    }
    const organic = parseFloat(values['有机质'] ?? '')
    if (isNaN(organic) || organic < 0) {
      missing.push('有机质（需为非负数字）')
    }
  }
  return missing
}

export function actionTarget(action: string): string | undefined {
  return ACTION_RULES[action]
}

/**
 * 土壤检测预警分析
 */
export function analyzeSoil(values: Record<string, string>) {
  const ph = parseFloat(values['pH值'] ?? '0')
  const organic = parseFloat(values['有机质'] ?? '0')
  return evaluateSoil(ph, organic)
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
