/**
 * 业务规则单元测试
 */
import { describe, it, expect } from 'vitest'
import {
  recommendTreatment,
  threatLevel,
  evaluateYield,
  evaluateSoil,
  evaluateGrowthVigor,
  checkSafetyInterval,
} from '@/services/business-rules'

describe('recommendTreatment - 病虫害→植保联动', () => {
  it('轻度虫害推荐物理/生物防治', () => {
    const result = recommendTreatment('轻度')
    expect(result).toContain('物理防治')
    expect(result).toContain('生物防治')
  })

  it('中度虫害推荐低毒化学药剂', () => {
    const result = recommendTreatment('中度')
    expect(result).toContain('低毒化学药剂')
    expect(result).toContain('生物农药')
  })

  it('重度虫害推荐高效化学药剂和应急处理', () => {
    const result = recommendTreatment('重度')
    expect(result).toContain('高效化学药剂')
    expect(result).toContain('应急处理')
    expect(result).toContain('隔离处理')
  })
})

describe('threatLevel - 威胁等级评估', () => {
  it('稻飞虱重度为紧急', () => {
    expect(threatLevel('稻飞虱', '重度')).toBe('紧急')
  })

  it('稻瘟病重度为紧急', () => {
    expect(threatLevel('稻瘟病', '重度')).toBe('紧急')
  })

  it('一般虫害重度为高', () => {
    expect(threatLevel('蚜虫', '重度')).toBe('高')
  })

  it('高危害虫中度也为高', () => {
    expect(threatLevel('稻飞虱', '中度')).toBe('高')
  })

  it('普通虫害中度为中', () => {
    expect(threatLevel('蚜虫', '中度')).toBe('中')
  })

  it('轻度始终为低', () => {
    expect(threatLevel('稻飞虱', '轻度')).toBe('低')
    expect(threatLevel('蚜虫', '轻度')).toBe('低')
  })
})

describe('evaluateYield - 收割测产比较', () => {
  it('实际亩产低于理论85%判定为欠产', () => {
    const result = evaluateYield(400, 500)
    expect(result.status).toBe('欠产')
    expect(result.deltaPercent).toBe(-20) // 400/500 = 0.8, -20%
    expect(result.recommendation).toContain('复盘')
  })

  it('实际亩产在85%-110%之间判定为持平', () => {
    expect(evaluateYield(500, 500).status).toBe('持平')
    expect(evaluateYield(450, 500).status).toBe('持平')
    expect(evaluateYield(540, 500).status).toBe('持平')
  })

  it('实际亩产超过理论110%判定为超产', () => {
    const result = evaluateYield(600, 500)
    expect(result.status).toBe('超产')
    expect(result.deltaPercent).toBe(20)
    expect(result.recommendation).toContain('提炼')
  })

  it('理论亩产为0时ratio为0', () => {
    const result = evaluateYield(500, 0)
    expect(result.ratio).toBe(0)
    expect(result.status).toBe('欠产')
  })
})

describe('evaluateSoil - 土壤检测预警', () => {
  it('pH 4.8 为预警级别', () => {
    const result = evaluateSoil(4.8, 2.5)
    expect(result.level).toBe('预警')
    expect(result.phWarning).not.toBeNull()
  })

  it('pH 8.5 为预警级别', () => {
    const result = evaluateSoil(8.5, 3.0)
    expect(result.level).toBe('预警')
  })

  it('有机质 0.6 为预警', () => {
    const result = evaluateSoil(6.5, 0.6)
    expect(result.level).toBe('预警')
    expect(result.organicWarning).not.toBeNull()
  })

  it('正常指标为正常级别', () => {
    const result = evaluateSoil(6.5, 3.0)
    expect(result.level).toBe('正常')
    expect(result.phWarning).toBeNull()
    expect(result.organicWarning).toBeNull()
  })
})

describe('evaluateGrowthVigor - 长势评估', () => {
  it('拔节期株高60cm、8叶为良', () => {
    const result = evaluateGrowthVigor(60, 8, '拔节期')
    expect(result.score).toBe('良')
  })

  it('拔节期株高75cm、10叶为优', () => {
    const result = evaluateGrowthVigor(75, 10, '拔节期')
    expect(result.score).toBe('优')
  })

  it('拔节期株高30cm、5叶为差', () => {
    const result = evaluateGrowthVigor(30, 5, '拔节期')
    expect(result.score).toBe('差')
  })

  it('成熟期株高115cm、12叶为优', () => {
    const result = evaluateGrowthVigor(115, 12, '成熟期')
    expect(result.score).toBe('优')
  })
})

describe('checkSafetyInterval - 安全间隔检查', () => {
  it('施药后21天收割满足安全间隔', () => {
    expect(checkSafetyInterval('2026-09-01', '2026-09-22', 21)).toBe(true)
  })

  it('施药后7天收割不满足14天安全间隔', () => {
    expect(checkSafetyInterval('2026-09-15', '2026-09-22', 14)).toBe(false)
  })
})