/**
 * 病情复查工作台的数据服务：
 * 在共享 localStorage 数据层（field-patrol:entries）之上编排
 * 病虫害记录 / 地块档案 / 任务派发 / 复查单四类数据的流转，
 * 所有业务规则都来自 @/domain/recheck 的纯函数，本层只负责落盘与状态同步。
 */
import { listRows, resetRows, saveRows } from '@/data/local-store'
import { SEED_ROWS } from '@/data/seed'
import type { EntryRow } from '@/data/types'
import {
  buildOrderDetail,
  buildWorkbench,
  handoverSupplement,
  nextOrderNo,
  planDispatch,
  acceptOrder as acceptOrderCore,
  progressOrder as progressOrderCore,
  PEST_MODULE,
  PLOT_MODULE,
  RECHECK_MODULE,
  TASK_MODULE,
  ORDER_STATUSES,
  severityTransitionOf,
  latestSeverityOf,
  type DispatchCode,
  type ObservationLink,
  type RecheckOrder,
  type RecheckOrderStatus,
  type RecheckState,
  type RecheckWorkbench,
  type OrderDetail,
} from '@/domain/recheck'
import { validate as validatePest } from '@/domain/pest'

export interface RecheckWorkspaceSnapshot {
  pestRows: EntryRow[]
  plotRows: EntryRow[]
  taskRows: EntryRow[]
  orders: RecheckOrder[]
  workbench: RecheckWorkbench
}

export interface RecheckActionResult {
  ok: boolean
  message: string
  code?: DispatchCode | 'ACCEPTED' | 'PROGRESSED' | 'WITHDRAWN' | 'REPORT_SAVED'
  created?: boolean
  order?: RecheckOrder
  detail?: OrderDetail
}

export interface PestReportInput {
  reporter?: string
  plot?: string
  crop?: string
  samplePoint?: string
  pestType: string
  severity: string
  part?: string
  foundDate?: string
  note?: string
  /** 显式标记本次上报是原报还是补报；默认由交接规则判定。 */
  kind?: '原报' | '补报'
  supplementOfId?: number
  actor?: string
  now?: string
}

export interface PestReportResult extends RecheckActionResult {
  observation?: EntryRow
  handoverAttached?: boolean
}

/* ------------------------------------------------------------------ */
/* 复查单 ↔ EntryRow 序列化                                            */
/* ------------------------------------------------------------------ */

function parseJsonArray<T>(raw: unknown): T[] {
  try {
    const parsed = JSON.parse(String(raw ?? '[]'))
    return Array.isArray(parsed) ? (parsed as T[]) : []
  } catch {
    return []
  }
}

export function orderToRow(order: RecheckOrder): EntryRow {
  const transition = severityTransitionOf(order)
  const supplements = order.observations.filter((link) => link.source === '补报')
  const handoverText = supplements
    .map((link) => {
      const owner = link.handoverAssignee || order.assignee || '待指派'
      return `${link.recordNo} 由任务 ${link.handoverTaskNo ?? order.taskNo ?? '—'} / 复查单 ${link.handoverOrderNo ?? order.orderNo} 接手（接单人 ${owner}）`
    })
    .join('；')
  return {
    id: order.id,
    status: order.status,
    pending: order.status === '待接单',
    abnormal: order.status === '已撤回',
    复查单号: order.orderNo,
    地块: order.plotName,
    地块键: order.plotKey,
    种植作物: order.crop,
    样点: [...new Set(order.observations.map((link) => link.samplePoint))].join('、'),
    任务编号: order.taskNo ?? '',
    任务行id: order.taskId ?? '',
    接单人: order.assignee,
    复查状态: order.status,
    接单时间: order.acceptedAt ?? '',
    最高等级: latestSeverityOf(order),
    等级变化: transition
      ? `${transition.fromRecordNo} ${transition.from} → ${transition.toRecordNo} ${transition.to}`
      : '',
    观察明细: JSON.stringify(order.observations),
    流转记录: JSON.stringify(order.events),
    补报归属: handoverText,
    创建时间: order.createdAt,
    登记编号: order.orderNo,
    负责人: order.assignee,
    创建人: order.createdBy,
    生效版本: 'v1.0',
    备注说明: order.remark ?? '',
  }
}

export function rowToOrder(row: EntryRow): RecheckOrder {
  const status = (ORDER_STATUSES as string[]).includes(String(row.status))
    ? (String(row.status) as RecheckOrderStatus)
    : (String(row['复查状态'] || '待接单') as RecheckOrderStatus)
  return {
    id: Number(row.id),
    orderNo: String(row['复查单号'] || row['登记编号'] || `RC-${row.id}`),
    status,
    plotKey: String(row['地块键'] ?? ''),
    plotName: String(row['地块'] ?? ''),
    crop: String(row['种植作物'] ?? ''),
    taskId: row['任务行id'] ? Number(row['任务行id']) : undefined,
    taskNo: String(row['任务编号'] ?? '') || undefined,
    assignee: String(row['接单人'] ?? row['负责人'] ?? ''),
    acceptedAt: String(row['接单时间'] ?? '') || undefined,
    createdAt: String(row['创建时间'] ?? ''),
    createdBy: String(row['创建人'] ?? '农技员'),
    observations: parseJsonArray<ObservationLink>(row['观察明细']),
    events: parseJsonArray<RecheckOrder['events'][number]>(row['流转记录']),
    remark: String(row['备注说明'] ?? '') || undefined,
  }
}

export function loadOrders(): RecheckOrder[] {
  return listRows(RECHECK_MODULE)
    .map(rowToOrder)
    .sort((a, b) => a.id - b.id)
}

function maxId(rows: EntryRow[]): number {
  return Math.max(0, ...rows.map((row) => Number(row.id) || 0))
}

function todayText(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

function nextRecordNo(rows: EntryRow[], prefix: string): string {
  let maxSeq = 0
  for (const row of rows) {
    const match = String(row['登记编号'] ?? '').match(new RegExp(`^${prefix}-(\\d+)$`))
    if (match) maxSeq = Math.max(maxSeq, Number(match[1]))
  }
  return `${prefix}-${String(maxSeq + 1).padStart(4, '0')}`
}

function currentState(): RecheckState {
  return {
    pestRows: listRows(PEST_MODULE),
    plotRows: listRows(PLOT_MODULE),
    taskRows: listRows(TASK_MODULE),
    orders: loadOrders(),
  }
}

function persistOrder(order: RecheckOrder): RecheckOrder {
  const rows = listRows(RECHECK_MODULE)
  const index = rows.findIndex((row) => Number(row.id) === order.id)
  const row = orderToRow(order)
  if (index >= 0) {
    rows[index] = row
  } else {
    rows.push(row)
  }
  saveRows(RECHECK_MODULE, rows)
  return order
}

/* ------------------------------------------------------------------ */
/* 首次进入 / 旧数据补救：保证东垄演示场景的标准夹具存在                 */
/* ------------------------------------------------------------------ */

const SCENARIO_RECORD_NOS: Record<string, string[]> = {
  [PLOT_MODULE]: ['PLOT-0006', 'PLOT-0007'],
  [PEST_MODULE]: ['PEST-0006', 'PEST-0007', 'PEST-0008'],
  [TASK_MODULE]: ['TASK-0005'],
}

/**
 * 新浏览器首次打开时 local-store 已用 seed 播种；这里再按登记编号幂等补齐
 * 病情复查场景夹具，兼容之前版本留下的 localStorage。重复调用不会产生重复行。
 */
export function ensureScenarioSeed(): void {
  for (const [moduleKey, recordNos] of Object.entries(SCENARIO_RECORD_NOS)) {
    const rows = listRows(moduleKey)
    let changed = false
    for (const seedRow of SEED_ROWS[moduleKey] ?? []) {
      const recordNo = String(seedRow['登记编号'] ?? '')
      if (!recordNos.includes(recordNo)) continue
      if (rows.some((row) => String(row['登记编号'] ?? '') === recordNo)) continue
      const id = maxId(rows) + 1
      rows.push({ ...seedRow, id })
      changed = true
    }
    if (changed) saveRows(moduleKey, rows)
  }
}

export function resetRecheckWorkspace(): void {
  resetRows(PLOT_MODULE)
  resetRows(PEST_MODULE)
  resetRows(TASK_MODULE)
  saveRows(RECHECK_MODULE, [])
}

/* ------------------------------------------------------------------ */
/* 工作台读取                                                          */
/* ------------------------------------------------------------------ */

export function getWorkspace(): RecheckWorkspaceSnapshot {
  const state = currentState()
  return {
    pestRows: state.pestRows,
    plotRows: state.plotRows,
    taskRows: state.taskRows ?? [],
    orders: state.orders,
    workbench: buildWorkbench(state),
  }
}

export function getOrder(id: number): RecheckOrder | undefined {
  return loadOrders().find((order) => order.id === Number(id))
}

export function getOrderDetail(id: number): OrderDetail | undefined {
  const orders = loadOrders()
  const order = orders.find((item) => item.id === Number(id))
  if (!order) return undefined
  return buildOrderDetail(order, orders, listRows(TASK_MODULE))
}

/** 任务派发行 → 关联的有效复查单（任务派发页「打开复查单」用）。 */
export function orderForTaskRow(taskRow: EntryRow): RecheckOrder | undefined {
  const orders = loadOrders()
  const taskNo = String(taskRow['登记编号'] ?? '')
  return orders.find(
    (order) =>
      order.status !== '已撤回' &&
      (order.taskNo === taskNo || (order.taskId !== undefined && Number(order.taskId) === Number(taskRow.id))),
  )
}

/* ------------------------------------------------------------------ */
/* 派单 / 关联（幂等）                                                 */
/* ------------------------------------------------------------------ */

export interface GenerateOrderInput {
  observationIds: number[]
  taskId?: number | string
  taskNo?: string
  assignee?: string
  actor?: string
  now?: string
  remark?: string
}

function resultFromPlan(plan: ReturnType<typeof planDispatch>, persisted?: RecheckOrder): RecheckActionResult {
  if (!plan.ok || !plan.order) {
    return { ok: false, message: plan.message, code: plan.code }
  }
  return {
    ok: true,
    message: plan.message,
    code: plan.code,
    created: plan.created,
    order: persisted ?? plan.order,
  }
}

/** 选中样点后从任务派发生成复查单；重复操作命中既有单时幂等返回。 */
export function generateRecheckOrder(input: GenerateOrderInput): RecheckActionResult {
  const state = currentState()
  const plan = planDispatch(state, { ...input })
  if (!plan.ok || !plan.order) return resultFromPlan(plan)

  let order = plan.order
  if (plan.created) {
    const id = maxId(listRows(RECHECK_MODULE)) + 1
    const nowDate = input.now ? new Date(input.now) : new Date()
    order = { ...order, id, orderNo: nextOrderNo(loadOrders(), Number.isNaN(nowDate.getTime()) ? new Date() : nowDate) }
  }
  persistOrder(order)
  return resultFromPlan(plan, order)
}

/** 在已有复查单内关联更多观察；已关联的观察跳过，绝不重复派单。 */
export function associateObservations(
  orderId: number,
  observationIds: number[],
  actor?: string,
  now?: string,
): RecheckActionResult {
  const state = currentState()
  const plan = planDispatch(state, { observationIds, targetOrderId: orderId, actor, now })
  if (!plan.ok || !plan.order) return resultFromPlan(plan)
  if (plan.code === 'MERGED') persistOrder(plan.order)
  const detail = getOrderDetail(orderId)
  return { ...resultFromPlan(plan, plan.order), detail }
}

/* ------------------------------------------------------------------ */
/* 接单 / 流转                                                         */
/* ------------------------------------------------------------------ */

/**
 * 接单人接单：复查单进入「已接单」，同时把关联的任务派发标记为已领取、进行中，
 * 保证「从任务派发打开复查单」两侧状态一致。重复接单幂等。
 */
export function acceptRecheckOrder(
  orderId: number,
  options: { assignee?: string; actor?: string; now?: string } = {},
): RecheckActionResult {
  const orders = loadOrders()
  const order = orders.find((item) => item.id === Number(orderId))
  if (!order) return { ok: false, message: `没有找到编号为 ${orderId} 的复查单` }

  const result = acceptOrderCore(order, options)
  if (!result.ok || !result.order) return { ok: false, message: result.message }

  let persisted = result.order
  if (result.changed) {
    persisted = persistOrder(result.order)
    // 同步任务派发状态。
    const taskRows = listRows(TASK_MODULE)
    const taskIndex = taskRows.findIndex(
      (row) =>
        (persisted.taskId !== undefined && Number(row.id) === Number(persisted.taskId)) ||
        (persisted.taskNo && String(row['登记编号']) === persisted.taskNo),
    )
    if (taskIndex >= 0) {
      const task = taskRows[taskIndex]
      taskRows[taskIndex] = {
        ...task,
        status: '已确认',
        pending: false,
        '完成状态': String(task['完成状态'] || '') === '未开始' ? '进行中' : String(task['完成状态'] || '进行中'),
        执行人员: persisted.assignee || String(task['执行人员'] ?? ''),
      }
      saveRows(TASK_MODULE, taskRows)
    }
  }
  return {
    ok: true,
    message: result.message,
    code: 'ACCEPTED',
    order: persisted,
    detail: getOrderDetail(persisted.id),
  }
}

export function advanceRecheckOrder(
  orderId: number,
  status: '复查中' | '已完成' | '已撤回',
  options: { actor?: string; now?: string; message?: string } = {},
): RecheckActionResult {
  const order = loadOrders().find((item) => item.id === Number(orderId))
  if (!order) return { ok: false, message: `没有找到编号为 ${orderId} 的复查单` }
  const result = progressOrderCore(order, status, options)
  if (!result.ok || !result.order) return { ok: false, message: result.message }
  const persisted = result.changed ? persistOrder(result.order) : order
  return {
    ok: true,
    message: result.message,
    code: status === '复查中' ? 'PROGRESSED' : status === '已完成' ? 'PROGRESSED' : 'WITHDRAWN',
    order: persisted,
    detail: getOrderDetail(persisted.id),
  }
}

/* ------------------------------------------------------------------ */
/* 手机上报页面：登记新观察并自动交接补报                               */
/* ------------------------------------------------------------------ */

export function registerPestReport(input: PestReportInput): PestReportResult {
  const foundDate = input.foundDate?.trim() || todayText()
  const validation = validatePest({
    发现日期: foundDate,
    病虫种类: input.pestType ?? '',
    发生程度: input.severity ?? '',
  })
  if (validation.length) {
    return { ok: false, message: `上报信息不完整：${validation.join('、')}` }
  }

  const pestRows = listRows(PEST_MODULE)
  const id = maxId(pestRows) + 1
  const recordNo = nextRecordNo(pestRows, 'PEST')
  const nowIso = input.now ?? new Date().toISOString()
  const row: EntryRow = {
    id,
    status: '已确认',
    pending: false,
    abnormal: false,
    发现日期: foundDate,
    病虫种类: input.pestType.trim(),
    发生程度: input.severity.trim(),
    危害部位: input.part?.trim() ?? '',
    地块: input.plot?.trim() ?? '',
    种植作物: input.crop?.trim() ?? '',
    样点: input.samplePoint?.trim() ?? '',
    登记编号: recordNo,
    负责人: input.reporter?.trim() ?? '',
    生效版本: 'v1.0',
    观察来源: input.kind === '补报' ? '补报' : '原报',
    ...(input.supplementOfId ? { 补报原记录: String(input.supplementOfId) } : {}),
    上报时间: nowIso,
    备注说明: input.note?.trim() ?? '',
  }
  saveRows(PEST_MODULE, [...pestRows, row])

  // 用包含新行的状态执行补报交接。
  const state = currentState()
  const handover = handoverSupplement(state, row, {
    now: nowIso,
    actor: input.actor || input.reporter,
    supplementOfId: input.supplementOfId,
  })

  let savedOrder: RecheckOrder | undefined
  if (handover.attached && handover.order) {
    savedOrder = persistOrder(handover.order)
    // 把交接归属回写到病虫害记录，上报页/病虫害列表也能看到补报去向。
    const latestPestRows = listRows(PEST_MODULE)
    const idx = latestPestRows.findIndex((item) => Number(item.id) === id)
    if (idx >= 0) {
      latestPestRows[idx] = {
        ...latestPestRows[idx],
        观察来源: '补报',
        补报归属任务: handover.link?.handoverTaskNo ?? '',
        补报归属复查单: handover.link?.handoverOrderNo ?? savedOrder.orderNo,
      }
      saveRows(PEST_MODULE, latestPestRows)
    }
  }

  return {
    ok: true,
    message: handover.attached
      ? `${recordNo} 已上报（${input.severity}）。${handover.message}`
      : `${recordNo} 已登记（${input.severity}）。${handover.message}`,
    code: 'REPORT_SAVED',
    observation: listRows(PEST_MODULE).find((item) => Number(item.id) === id),
    handoverAttached: handover.attached,
    order: savedOrder,
    detail: savedOrder ? getOrderDetail(savedOrder.id) : undefined,
  }
}
