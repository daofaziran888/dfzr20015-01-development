import type { EntryRow } from '@/data/types'
import { recommendTreatment, threatLevel } from '@/services/business-rules'
import type { PestSeverity } from '@/services/business-rules'

export const MODULE = 'pest'
export const ENTITY = '虫害记录'
export const NAME = '病虫害记录'
export const OPERATION_TERM = "上报虫情"
export const FIELDS = ["发现日期", "病虫种类", "发生程度", "危害部位", "登记编号", "负责人", "生效版本", "备注说明"]
export const REQUIRED_FIELDS = ["发现日期", "病虫种类", "发生程度"]
export const VALID_SEVERITIES = ["轻度", "中度", "重度"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"上报虫情": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  const missing = REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
  if (!missing.length && values['发生程度'] && !VALID_SEVERITIES.includes(values['发生程度'])) {
    missing.push('发生程度（需为：轻度、中度、重度）')
  }
  return missing
}

export function actionTarget(action: string): string | undefined {
  return ACTION_RULES[action]
}

/**
 * 病虫害→植保联动：上报警情后自动推荐防治措施
 */
export function getTreatmentRecommendation(values: Record<string, string>): {
  threat: string
  severity: string
  recommendations: string[]
} {
  const severity = (values['发生程度'] ?? '轻度') as PestSeverity
  const pestType = values['病虫种类'] ?? ''
  return {
    threat: threatLevel(pestType, severity),
    severity,
    recommendations: recommendTreatment(severity),
  }
}

export function domainSnapshot(rows: EntryRow[]) {
  const severityCounts: Record<string, number> = {}
  for (const row of rows) {
    const sev = String(row['发生程度'] ?? '')
    severityCounts[sev] = (severityCounts[sev] ?? 0) + 1
  }
  return {
    module: MODULE,
    entity: ENTITY,
    artifact: `${ENTITY}状态记录`,
    count: rows.length,
    abnormal: rows.filter((row) => row.abnormal).length,
    severityCounts,
    byStatus: Object.fromEntries(
      STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]),
    ),
  }
}
