/**
 * 病情复查工作台业务规则测试：
 * 候选发现 / 地块作物归组 / 等级与接单人排序 / 派单幂等 /
 * 同地块同作物合并约束 / 补报交接归属 / 撤回排除 / 东垄端到端场景。
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { SEED_ROWS } from '@/data/seed'
import type { EntryRow } from '@/data/types'
import {
  acceptOrder,
  buildOrderDetail,
  buildWorkbench,
  findValidOrdersForObservation,
  handoverSupplement,
  planDispatch,
  resolvePlotIdentity,
  normalizeCrop,
  type RecheckOrder,
  type RecheckState,
} from '@/domain/recheck'
import * as recheckService from '@/api/recheck-service'
import { listRows } from '@/data/local-store'

function cloneSeed<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function seedState(orders: RecheckOrder[] = []): RecheckState {
  return {
    pestRows: cloneSeed(SEED_ROWS.pest),
    plotRows: cloneSeed(SEED_ROWS.plot),
    taskRows: cloneSeed(SEED_ROWS.task_assign),
    orders,
  }
}

describe('地块 + 作物身份解析', () => {
  it('规范化作物基名（去掉品种后缀）', () => {
    expect(normalizeCrop('水稻-南粳46')).toBe('水稻')
    expect(normalizeCrop('玉米（郑单958）')).toBe('玉米')
    expect(normalizeCrop('小麦')).toBe('小麦')
    expect(normalizeCrop('')).toBe('')
  })

  it('显式地块名「东垄」命中地块档案 PLOT-DL01，作物归一为水稻', () => {
    const pest = SEED_ROWS.pest.find((row) => row['登记编号'] === 'PEST-0006')!
    const identity = resolvePlotIdentity(pest, SEED_ROWS.plot)
    expect(identity.plotName).toBe('东垄')
    expect(identity.plotKey).toBe('plot:PLOT-DL01')
    expect(identity.crop).toBe('水稻')
    expect(identity.matchedPlotId).toBe(6)
  })

  it('备注里的 A01 编码也能归到 PLOT-A01', () => {
    const row: EntryRow = {
      id: 99, status: '已确认', pending: false, abnormal: false,
      '登记编号': 'PEST-9999', '备注说明': 'A01地块东南角新发现', '发生程度': '轻度',
    }
    const identity = resolvePlotIdentity(row, SEED_ROWS.plot)
    expect(identity.plotKey).toBe('plot:PLOT-A01')
    expect(identity.plotName).toBe('南埂')
  })
})

describe('工作台候选发现与排序', () => {
  it('按地块列出候选，已撤回观察不进入候选但单独计数', () => {
    const workbench = buildWorkbench(seedState())
    const donglong = workbench.groups.find((group) => group.plotName === '东垄')!
    expect(donglong).toBeTruthy()
    expect(donglong.candidates.map((c) => c.recordNo)).toEqual(['PEST-0006'])
    expect(workbench.withdrawnRows.map((row) => row['登记编号'])).toContain('PEST-0007')
    expect(workbench.candidates.some((c) => c.recordNo === 'PEST-0007')).toBe(false)
  })

  it('没有任务/接单人的西坡观察被标为尚无人负责', () => {
    const workbench = buildWorkbench(seedState())
    const xipo = workbench.candidates.find((c) => c.recordNo === 'PEST-0008')!
    expect(xipo.plot.plotName).toBe('西坡')
    expect(xipo.unassigned).toBe(true)
    expect(xipo.noDesignatedAssignee).toBe(true)
    expect(workbench.noOwnerCandidates.map((c) => c.recordNo)).toContain('PEST-0008')
  })

  it('组内按等级降序、未接单优先、接单人排序', () => {
    const plots = cloneSeed(SEED_ROWS.plot)
    const rows: EntryRow[] = [
      { id: 1, status: '已确认', pending: false, abnormal: false, '登记编号': 'P1', '地块': '东垄', '种植作物': '水稻', '发生程度': '轻度', '负责人': '甲', '发现日期': '2026-12-01' },
      { id: 2, status: '已确认', pending: false, abnormal: false, '登记编号': 'P2', '地块': '东垄', '种植作物': '水稻', '发生程度': '中度', '负责人': '乙', '发现日期': '2026-12-02' },
      { id: 3, status: '已确认', pending: false, abnormal: false, '登记编号': 'P3', '地块': '东垄', '种植作物': '水稻', '发生程度': '重度', '负责人': '丙', '发现日期': '2026-12-03' },
      { id: 4, status: '已确认', pending: false, abnormal: false, '登记编号': 'P4', '地块': '东垄', '种植作物': '水稻', '发生程度': '中度', '负责人': '', '发现日期': '2026-12-03' },
    ]
    const workbench = buildWorkbench({ pestRows: rows, plotRows: plots, orders: [], taskRows: [] })
    const donglong = workbench.groups.find((g) => g.plotName === '东垄')!
    expect(donglong.candidates.map((c) => c.recordNo)).toEqual(['P3', 'P4', 'P2', 'P1'])
    // 同等级中度里，没有接单人的 P4 排在有拟任人的 P2 之前。
    expect(donglong.candidates[1].recordNo).toBe('P4')
  })
})

describe('派单合并约束与幂等', () => {
  it('同一地块同一作物的多笔观察可以合在一笔复查单', () => {
    const plots = cloneSeed(SEED_ROWS.plot)
    const rows: EntryRow[] = [
      { id: 1, status: '已确认', pending: false, abnormal: false, '登记编号': 'A', '地块': '东垄', '种植作物': '水稻-南粳46', '发生程度': '中度' },
      { id: 2, status: '已确认', pending: false, abnormal: false, '登记编号': 'B', '地块': '东垄', '种植作物': '水稻', '发生程度': '重度' },
    ]
    const plan = planDispatch({ pestRows: rows, plotRows: plots, orders: [] }, { observationIds: [1, 2] })
    expect(plan.ok).toBe(true)
    expect(plan.code).toBe('CREATED')
    expect(plan.order?.plotName).toBe('东垄')
    expect(plan.order?.crop).toBe('水稻')
    expect(plan.order?.observations.map((link) => link.recordNo)).toEqual(['A', 'B'])
  })

  it('东垄水稻与西坡玉米作用域不同，不能合并', () => {
    const plan = planDispatch(seedState(), { observationIds: [6, 8], now: '2026-12-03T08:00:00+08:00' })
    expect(plan.ok).toBe(false)
    expect(plan.code).toBe('INVALID')
    expect(plan.message).toContain('同一地块和同一作物')
  })

  it('同一地块不同作物不能合并', () => {
    const plots = cloneSeed(SEED_ROWS.plot)
    const rows: EntryRow[] = [
      { id: 1, status: '已确认', pending: false, abnormal: false, '登记编号': 'A', '地块': '东垄', '种植作物': '水稻', '发生程度': '中度' },
      { id: 2, status: '已确认', pending: false, abnormal: false, '登记编号': 'B', '地块': '东垄', '种植作物': '玉米', '发生程度': '中度' },
    ]
    const plan = planDispatch({ pestRows: rows, plotRows: plots, orders: [] }, { observationIds: [1, 2] })
    expect(plan.ok).toBe(false)
    expect(plan.message).toContain('同一地块和同一作物')
  })

  it('已撤回观察不能派单', () => {
    const plan = planDispatch(seedState(), { observationIds: [7] })
    expect(plan.ok).toBe(false)
    expect(plan.message).toContain('已撤回')
  })

  it('重复派单不产生第二张有效复查单，返回既有单（DEDUPLICATED）', () => {
    const state = seedState()
    const first = planDispatch(state, { observationIds: [6], taskId: 5, taskNo: 'TASK-0005', actor: '周敏' })
    expect(first.code).toBe('CREATED')
    const order: RecheckOrder = { ...first.order!, id: 1, orderNo: 'RC-20261203-001' }
    state.orders = [order]

    const again = planDispatch(state, { observationIds: [6], taskNo: 'TASK-0005', actor: '林岚' })
    expect(again.code).toBe('DEDUPLICATED')
    expect(again.created).toBe(false)
    expect(again.order?.orderNo).toBe('RC-20261203-001')
    expect(findValidOrdersForObservation(state.orders, 6)).toHaveLength(1)

    // 通过 targetOrderId 重复关联同一观察同样幂等。
    const associate = planDispatch(state, { observationIds: [6], targetOrderId: 1 })
    expect(associate.code).toBe('DEDUPLICATED')
  })
})

describe('东垄端到端：中度接单 → 同地块重度补报 → 交接与单一派单', () => {
  function buildScenario() {
    const state = seedState()
    const generated = planDispatch(state, {
      observationIds: [6],
      taskId: 5,
      taskNo: 'TASK-0005',
      actor: '周敏',
      now: '2026-12-03T08:00:00+08:00',
    })
    expect(generated.ok).toBe(true)
    const created: RecheckOrder = { ...generated.order!, id: 1, orderNo: 'RC-20261203-001' }
    const acceptedResult = acceptOrder(created, { assignee: '林岚', actor: '林岚', now: '2026-12-03T08:05:00+08:00' })
    expect(acceptedResult.changed).toBe(true)
    const accepted = acceptedResult.order!

    const severe: EntryRow = {
      id: 9,
      status: '已确认',
      pending: false,
      abnormal: false,
      发现日期: '2026-12-03',
      病虫种类: '斑点病',
      发生程度: '重度',
      危害部位: '叶片',
      地块: '东垄',
      种植作物: '水稻-南粳46',
      样点: '东垄-3号样点',
      登记编号: 'PEST-0009',
      负责人: '林岚',
      观察来源: '原报',
      备注说明: '出发前在上报页面补报：斑点迅速扩大，中度升重度',
    }
    state.pestRows = [...state.pestRows, severe]
    state.orders = [accepted]
    return { state, accepted, severe }
  }

  it('补报作为「补报」并入已接单的同一复查单，并记录接手任务归属', () => {
    const { state, severe } = buildScenario()
    const handover = handoverSupplement(state, severe, { now: '2026-12-03T08:20:00+08:00', actor: '林岚' })
    expect(handover.attached).toBe(true)
    expect(handover.code).toBe('ATTACHED')

    const order = handover.order!
    expect(order.observations).toHaveLength(2)
    const original = order.observations[0]
    const supplement = order.observations[1]
    expect(original.recordNo).toBe('PEST-0006')
    expect(original.source).toBe('原报')
    expect(original.severity).toBe('中度')
    expect(supplement.recordNo).toBe('PEST-0009')
    expect(supplement.source).toBe('补报')
    expect(supplement.severity).toBe('重度')
    expect(supplement.supplementOf).toBe(6)
    expect(supplement.handoverTaskNo).toBe('TASK-0005')
    expect(supplement.handoverOrderNo).toBe('RC-20261203-001')
    expect(supplement.handoverAssignee).toBe('林岚')

    const detail = buildOrderDetail(order, [order], state.taskRows)
    expect(detail.transition).toEqual({
      from: '中度',
      to: '重度',
      fromRecordNo: 'PEST-0006',
      toRecordNo: 'PEST-0009',
      at: '2026-12-03',
    })
    expect(detail.handover?.taskNo).toBe('TASK-0005')
    expect(detail.handover?.assignee).toBe('林岚')
    expect(detail.integrity.singleDispatch).toBe(true)
  })

  it('重新打开工作台：东垄组按等级把重度补报排在最前，原单显示已接单', () => {
    const { state, severe } = buildScenario()
    const handover = handoverSupplement(state, severe, { now: '2026-12-03T08:20:00+08:00' })
    const order = handover.order!
    const workbench = buildWorkbench({ ...state, orders: [order] })
    const donglong = workbench.groups.find((group) => group.plotName === '东垄')!
    expect(donglong.candidates.map((c) => c.recordNo)).toEqual(['PEST-0009', 'PEST-0006'])
    const original = donglong.candidates.find((c) => c.recordNo === 'PEST-0006')!
    expect(original.accepted).toBe(true)
    expect(original.assignee).toBe('林岚')
    expect(original.orderNo).toBe('RC-20261203-001')
    const supplement = donglong.candidates.find((c) => c.recordNo === 'PEST-0009')!
    expect(supplement.source).toBe('补报')
  })

  it('补报后再次对原观察/补报重复派单与关联，全程只有一张有效复查单', () => {
    const { state, severe } = buildScenario()
    const handover = handoverSupplement(state, severe, { now: '2026-12-03T08:20:00+08:00' })
    const order = handover.order!
    const nextState = { ...state, orders: [order] }

    const repeatOriginal = planDispatch(nextState, { observationIds: [6], now: '2026-12-03T08:25:00+08:00' })
    expect(repeatOriginal.code).toBe('DEDUPLICATED')
    const repeatBoth = planDispatch(nextState, { observationIds: [6, 9], now: '2026-12-03T08:26:00+08:00' })
    expect(repeatBoth.code).toBe('DEDUPLICATED')
    const repeatAssociate = planDispatch(nextState, { observationIds: [6, 9], targetOrderId: order.id })
    expect(repeatAssociate.code).toBe('DEDUPLICATED')

    expect(findValidOrdersForObservation([order], 6)).toHaveLength(1)
    expect(findValidOrdersForObservation([order], 9)).toHaveLength(1)
    expect([order]).toHaveLength(1)
  })

  it('跨作物的重度观察不能借补报名义并入东垄水稻单', () => {
    const { state } = buildScenario()
    const wrongCrop: EntryRow = {
      id: 10, status: '已确认', pending: false, abnormal: false,
      登记编号: 'PEST-0010', 发现日期: '2026-12-03', 病虫种类: '小斑病', 发生程度: '重度',
      地块: '东垄', 种植作物: '玉米-郑单958', 样点: '东垄玉米样点',
    }
    const handover = handoverSupplement(state, wrongCrop, { now: '2026-12-03T08:30:00+08:00' })
    // 作用域键不同（东垄/玉米 vs 东垄/水稻），不会交接进原单。
    expect(handover.attached).toBe(false)
    expect(handover.code).toBe('NO_MATCHING_ORDER')
  })
})

describe('recheck-service 持久化端到端（localStorage）', () => {
  beforeEach(() => {
    recheckService.resetRecheckWorkspace()
  })

  it('完整走通：生成单 → 接单同步任务 → 上报重度补报 → 重开核对 → 重复操作不二次派单', () => {
    const workspace0 = recheckService.getWorkspace()
    expect(workspace0.workbench.groups.some((g) => g.plotName === '东垄')).toBe(true)
    expect(workspace0.workbench.noOwnerCandidates.map((c) => c.recordNo)).toContain('PEST-0008')

    const generated = recheckService.generateRecheckOrder({
      observationIds: [6],
      taskId: 5,
      taskNo: 'TASK-0005',
      actor: '周敏',
      now: '2026-12-03T08:00:00+08:00',
    })
    expect(generated.ok).toBe(true)
    expect(generated.code).toBe('CREATED')
    expect(generated.order?.orderNo).toMatch(/^RC-\d{8}-\d{3}$/)
    const orderId = generated.order!.id

    const accepted = recheckService.acceptRecheckOrder(orderId, {
      assignee: '林岚',
      actor: '林岚',
      now: '2026-12-03T08:05:00+08:00',
    })
    expect(accepted.ok).toBe(true)
    expect(accepted.order?.status).toBe('已接单')

    const taskRow = listRows('task_assign').find((row) => row['登记编号'] === 'TASK-0005')!
    expect(taskRow.status).toBe('已确认')
    expect(taskRow['完成状态']).toBe('进行中')
    expect(taskRow['执行人员']).toBe('林岚')

    // 同一手机的上报页面提交同地块同作物重度观察。
    const report = recheckService.registerPestReport({
      reporter: '林岚',
      plot: '东垄',
      crop: '水稻-南粳46',
      samplePoint: '东垄-3号样点',
      pestType: '斑点病',
      severity: '重度',
      foundDate: '2026-12-03',
      note: '出发前补报：中度斑点升级重度',
      now: '2026-12-03T08:20:00+08:00',
    })
    expect(report.ok).toBe(true)
    expect(report.handoverAttached).toBe(true)
    expect(report.observation?.['登记编号']).toBe('PEST-0009')

    // 重新打开任务/复查单核对。
    const detail = recheckService.getOrderDetail(orderId)!
    expect(detail.reports).toHaveLength(2)
    expect(detail.reports.map((r) => `${r.recordNo}:${r.source}:${r.severity}`)).toEqual([
      'PEST-0006:原报:中度',
      'PEST-0009:补报:重度',
    ])
    expect(detail.transition?.from).toBe('中度')
    expect(detail.transition?.to).toBe('重度')
    expect(detail.supplements[0].handoverTaskNo).toBe('TASK-0005')
    expect(detail.supplements[0].handoverOrderNo).toBe(detail.order.orderNo)
    expect(detail.integrity.singleDispatch).toBe(true)

    const workspace = recheckService.getWorkspace()
    const donglong = workspace.workbench.groups.find((g) => g.plotName === '东垄')!
    expect(donglong.candidates[0].recordNo).toBe('PEST-0009')

    // 重复生成 / 重复关联都幂等。
    const duplicateGenerate = recheckService.generateRecheckOrder({
      observationIds: [6],
      actor: '林岚',
      now: '2026-12-03T08:25:00+08:00',
    })
    expect(duplicateGenerate.code).toBe('DEDUPLICATED')
    const duplicateAssociate = recheckService.associateObservations(orderId, [6, 9], '林岚')
    expect(duplicateAssociate.code).toBe('DEDUPLICATED')

    const orders = recheckService.loadOrders()
    expect(orders).toHaveLength(1)
    expect(orders[0].observations).toHaveLength(2)

    // 任务派发页能按任务找到复查单。
    expect(recheckService.orderForTaskRow(taskRow)?.id).toBe(orderId)
  })

  it('非法等级上报被拒绝', () => {
    const result = recheckService.registerPestReport({
      plot: '东垄',
      crop: '水稻',
      pestType: '斑点病',
      severity: '严重',
    })
    expect(result.ok).toBe(false)
    expect(result.message).toContain('发生程度')
  })

  it('撤回复查单后观察不再被该单占用，可重新派单', () => {
    const generated = recheckService.generateRecheckOrder({ observationIds: [8] })
    const orderId = generated.order!.id
    const withdrawn = recheckService.advanceRecheckOrder(orderId, '已撤回')
    expect(withdrawn.ok).toBe(true)
    const orders = recheckService.loadOrders()
    expect(orders[0].status).toBe('已撤回')
    const again = recheckService.generateRecheckOrder({ observationIds: [8] })
    expect(again.ok).toBe(true)
    expect(again.code).toBe('CREATED')
    expect(recheckService.loadOrders()).toHaveLength(2)
  })
})
