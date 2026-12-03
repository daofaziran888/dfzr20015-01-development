/**
 * 病情复查领域核心（纯逻辑，不依赖 localStorage / Vue）。
 *
 * 业务主线：
 * 1. 从病虫害记录（pest）找出待复看样点，按「地块 + 作物」归组；
 * 2. 任务列表按发生等级（重度 > 中度 > 轻度）和接单人排列，无人接单的观察显式标记；
 * 3. 选中样点后从任务派发（task_assign）生成病情复查单（recheck order）；
 * 4. 只有同一地块且同一作物的观察才能合并进同一笔复查单；
 * 5. 一份观察至多关联一张有效（未撤回）复查单：重复派单/重复关联返回既有单，不产生第二张；
 * 6. 接单出发后同地块同作物的等级补报（如中度→重度）自动交接进原复查单，
 *    补报上保留来源与接手任务/复查单归属；
 * 7. 已撤回的观察不进入候选，也不能被派单。
 */
import type { EntryRow } from '@/data/types'

export const PEST_MODULE = 'pest'
export const PLOT_MODULE = 'plot'
export const TASK_MODULE = 'task_assign'
export const RECHECK_MODULE = 'recheck'

/** 发生程度等级，rank 越大越严重。 */
export const SEVERITY_LEVELS = ['轻度', '中度', '重度'] as const
export type SeverityLevel = (typeof SEVERITY_LEVELS)[number]

export const SEVERITY_RANK: Record<string, number> = { 轻度: 1, 中度: 2, 重度: 3 }

export function severityRank(value: unknown): number {
  return SEVERITY_RANK[String(value ?? '').trim()] ?? 0
}

export function highestSeverity(values: Array<string | undefined | null>): SeverityLevel | '' {
  let best: SeverityLevel | '' = ''
  let bestRank = 0
  for (const value of values) {
    const rank = severityRank(value)
    if (rank > bestRank) {
      bestRank = rank
      best = String(value).trim() as SeverityLevel
    }
  }
  return best
}

/** 观察来源：首次上报 / 接单后的补报。 */
export type ObservationSource = '原报' | '补报'

/** 复查单状态机。 */
export type RecheckOrderStatus = '待接单' | '已接单' | '复查中' | '已完成' | '已撤回'
export const ORDER_STATUSES: RecheckOrderStatus[] = ['待接单', '已接单', '复查中', '已完成', '已撤回']
export const ACCEPTED_ORDER_STATUSES: RecheckOrderStatus[] = ['已接单', '复查中', '已完成']
/** 仍在流转、可以承接补报的状态。 */
export const FLOWING_ORDER_STATUSES: RecheckOrderStatus[] = ['待接单', '已接单', '复查中']

/** 地块 + 作物身份，合并复查单的唯一作用域键。 */
export interface PlotIdentity {
  /** 稳定键：优先地块档案编号，其次规范化的地块名称。 */
  plotKey: string
  /** 展示用地块名（如「东垄」）。 */
  plotName: string
  /** 规范化作物基名（水稻 / 小麦 / 玉米 / 大豆……）。 */
  crop: string
  /** 原始作物字段。 */
  cropRaw: string
  /** 命中的地块档案行 id。 */
  matchedPlotId?: number
}

/** 复查单内的一笔观察关联（原报或补报）。 */
export interface ObservationLink {
  observationId: number
  /** 病虫害记录登记编号，如 PEST-0006。 */
  recordNo: string
  source: ObservationSource
  /** 该次上报当时的等级。 */
  severity: SeverityLevel | string
  pestType: string
  samplePoint: string
  plotKey: string
  plotName: string
  crop: string
  reportedAt: string
  reporter: string
  attachedAt: string
  /** 补报指向的原观察 id。 */
  supplementOf?: number
  /** 补报交接：接手这笔补报的复查单号。 */
  handoverOrderNo?: string
  /** 补报交接：接手这笔补报的任务派发编号（TASK-xxxx）。 */
  handoverTaskNo?: string
  /** 补报交接：接单人。 */
  handoverAssignee?: string
  note?: string
}

export type RecheckEventType =
  | 'created'
  | 'accepted'
  | 'progress'
  | 'attached'
  | 'merged'
  | 'deduped'
  | 'completed'
  | 'withdrawn'

export interface RecheckEvent {
  at: string
  type: RecheckEventType
  message: string
  actor?: string
  orderNo?: string
  taskNo?: string
}

/** 病情复查单（领域聚合）。 */
export interface RecheckOrder {
  id: number
  orderNo: string
  status: RecheckOrderStatus
  plotKey: string
  plotName: string
  crop: string
  /** 关联任务派发行 id。 */
  taskId?: number
  /** 关联任务派发登记编号，如 TASK-0005。 */
  taskNo?: string
  taskContent?: string
  /** 接单人（接单后确定；派单时可由任务执行人员预填）。 */
  assignee: string
  acceptedAt?: string
  createdAt: string
  createdBy: string
  observations: ObservationLink[]
  events: RecheckEvent[]
  remark?: string
}

/** 工作台候选样点（一笔病虫害观察的视图模型）。 */
export interface RecheckCandidate {
  observation: EntryRow
  observationId: number
  recordNo: string
  plot: PlotIdentity
  samplePoint: string
  severity: SeverityLevel | string
  severityRank: number
  pestType: string
  reportedAt: string
  reporter: string
  status: string
  source: ObservationSource
  isSupplement: boolean
  supplementOf?: number
  /** 关联的有效复查单（若有）。 */
  order?: RecheckOrder
  orderNo?: string
  taskNo?: string
  /** 任务/复查单上的接单人或拟任执行人员。 */
  assignee: string
  /** 是否已经被人接单负责（复查单已接单/进行/完成，或关联任务已领取）。 */
  accepted: boolean
  /** 尚无人负责：还没有完成接单。 */
  unassigned: boolean
  /** 连拟任接单人都没有（任务执行人员为空且复查单无接单人）。 */
  noDesignatedAssignee: boolean
}

export interface PlotGroup {
  plotKey: string
  plotName: string
  crop: string
  candidates: RecheckCandidate[]
  /** 组内当前最高等级。 */
  latestSeverity: SeverityLevel | ''
  /** 尚未接单负责的观察数。 */
  unassignedCount: number
  /** 完全没有拟任接单人的观察数。 */
  noOwnerCount: number
  acceptedCount: number
  orderNos: string[]
}

export interface RecheckWorkbench {
  groups: PlotGroup[]
  candidates: RecheckCandidate[]
  unassignedCandidates: RecheckCandidate[]
  noOwnerCandidates: RecheckCandidate[]
  withdrawnRows: EntryRow[]
  total: number
}

export interface RecheckState {
  pestRows: EntryRow[]
  plotRows: EntryRow[]
  orders: RecheckOrder[]
  taskRows?: EntryRow[]
}

/** 派单/关联请求。 */
export interface DispatchRequest {
  observationIds: number[]
  taskId?: number | string
  taskNo?: string
  assignee?: string
  actor?: string
  now?: string
  /** 显式指定并入某张复查单（关联已有单）。 */
  targetOrderId?: number
  remark?: string
}

export type DispatchCode = 'CREATED' | 'MERGED' | 'DEDUPLICATED' | 'INVALID'

export interface DispatchPlan {
  ok: boolean
  code: DispatchCode
  message: string
  /** 新建或合并后的复查单（CREATED 时 id/orderNo 由持久层分配）。 */
  order: RecheckOrder | null
  created: boolean
  /** 本次新并入的观察 id。 */
  attachedIds: number[]
  /** 因幂等而跳过的已关联观察 id。 */
  dedupedIds: number[]
  scope?: PlotIdentity
  errors: string[]
}

export interface OrderActionResult {
  ok: boolean
  message: string
  order: RecheckOrder | null
  changed: boolean
}

/* ------------------------------------------------------------------ */
/* 基础规范化                                                          */
/* ------------------------------------------------------------------ */

function text(value: unknown): string {
  return value === null || value === undefined ? '' : String(value).trim()
}

/** 作物基名：「水稻-南粳46」→「水稻」；「玉米（郑单958）」→「玉米」。 */
export function normalizeCrop(raw: unknown): string {
  const value = text(raw)
  if (!value) return ''
  return value
    .split(/[-–—_/／(（]/)[0]
    .trim()
    .replace(/\s+/g, '')
}

/** 地块名/编号比对键：去空白、连字符并大写。 */
export function plotKeyOf(raw: unknown): string {
  return text(raw).toUpperCase().replace(/[\s\-_·.]/g, '')
}

/** 从自由文本里提取地块编码，如「A01地块东南角」「PLOT-A02 洼地」。 */
export function extractPlotCode(value: unknown): string | null {
  const raw = text(value)
  if (!raw) return null
  const full = raw.match(/PLOT[-_]?([A-Za-z]?\d{2,})/i)
  if (full) return `PLOT-${full[1].toUpperCase()}`
  const short = raw.match(/(?<![A-Za-z0-9])([A-Z]\d{2})(?![0-9])/)
  if (short) return short[1].toUpperCase()
  return null
}

interface PlotAlias {
  plot: EntryRow
  keys: Set<string>
}

function buildPlotDirectory(plots: EntryRow[]): Map<string, PlotAlias> {
  const directory = new Map<string, PlotAlias>()
  for (const plot of plots) {
    const keys = new Set<string>()
    const candidates = [
      plot['地块编号'],
      plot['地块名称'],
      plot['地块'],
      plot['编号'],
      extractPlotCode(plot['地块编号']),
    ]
    for (const candidate of candidates) {
      const value = text(candidate)
      if (!value) continue
      keys.add(plotKeyOf(value))
      const code = extractPlotCode(value)
      if (code) {
        keys.add(plotKeyOf(code))
        keys.add(plotKeyOf(code.replace(/^PLOT-/, '')))
      }
    }
    const alias: PlotAlias = { plot, keys }
    for (const key of keys) {
      const existing = directory.get(key)
      // 第一个命中的档案优先；编号键通常唯一。
      if (!existing) directory.set(key, alias)
    }
  }
  return directory
}

function matchPlot(rawToken: string, directory: Map<string, PlotAlias>): PlotAlias | null {
  const token = text(rawToken)
  if (!token) return null
  const direct = directory.get(plotKeyOf(token))
  if (direct) return direct
  const code = extractPlotCode(token)
  if (code) {
    const byCode = directory.get(plotKeyOf(code)) ?? directory.get(plotKeyOf(code.replace(/^PLOT-/, '')))
    if (byCode) return byCode
  }
  // 中文名包含匹配，如「东垄地块」命中档案名「东垄」。
  if (/[一-龥]{2,}/.test(token)) {
    for (const alias of directory.values()) {
      const name = text(alias.plot['地块名称'] || alias.plot['地块编号'])
      if (name && (token.includes(name) || name.includes(token))) return alias
    }
  }
  return null
}

/**
 * 解析一笔病虫害观察所属的地块 + 作物身份。
 * 优先使用记录上的显式「地块 / 地块编号 / 种植作物」字段，
 * 其次用地块档案目录与备注中的地块编码兜底。
 */
export function resolvePlotIdentity(pestRow: EntryRow, plots: EntryRow[]): PlotIdentity {
  const directory = buildPlotDirectory(plots)
  const explicitPlot =
    text(pestRow['地块']) || text(pestRow['地块编号']) || text(pestRow['地块名称'])
  const cropRaw = text(pestRow['种植作物'] || pestRow['作物'])

  let alias = explicitPlot ? matchPlot(explicitPlot, directory) : null
  if (!alias) {
    // 从备注、样点等自由文本里找地块编码/名称。
    for (const field of ['备注说明', '样点', '危害部位', '病虫种类']) {
      const found = matchPlot(text(pestRow[field]), directory)
      if (found) {
        alias = found
        break
      }
    }
  }

  if (alias) {
    const plot = alias.plot
    const plotCode = text(plot['地块编号']) || `PLOT-ID-${plot.id}`
    const plotName = text(plot['地块名称']) || plotCode
    const resolvedCropRaw = cropRaw || text(plot['种植作物'])
    return {
      plotKey: `plot:${plotCode}`,
      plotName,
      crop: normalizeCrop(resolvedCropRaw) || '未知作物',
      cropRaw: resolvedCropRaw,
      matchedPlotId: Number(plot.id) || undefined,
    }
  }

  const fallbackName = explicitPlot || extractPlotCode(JSON.stringify(pestRow)) || '未识别地块'
  return {
    plotKey: `name:${plotKeyOf(fallbackName) || 'unknown'}`,
    plotName: fallbackName,
    crop: normalizeCrop(cropRaw) || '未知作物',
    cropRaw,
  }
}

export function isWithdrawnRow(row: EntryRow): boolean {
  return text(row.status) === '已撤回'
}

/* ------------------------------------------------------------------ */
/* 复查单查询                                                          */
/* ------------------------------------------------------------------ */

/** 有效复查单：未撤回（已完成的单仍是有效历史单，观察不可再派新单）。 */
export function isValidOrder(order: RecheckOrder | null | undefined): order is RecheckOrder {
  return !!order && order.status !== '已撤回'
}

export function orderObservationIds(order: RecheckOrder): number[] {
  return order.observations.map((link) => link.observationId)
}

export function findOrderForObservation(
  orders: RecheckOrder[],
  observationId: number,
): RecheckOrder | undefined {
  return orders.find((order) => isValidOrder(order) && order.observations.some((l) => l.observationId === observationId))
}

export function findValidOrdersForObservation(
  orders: RecheckOrder[],
  observationId: number,
): RecheckOrder[] {
  return orders.filter(
    (order) => isValidOrder(order) && order.observations.some((l) => l.observationId === observationId),
  )
}

export function findTaskForOrder(order: RecheckOrder, taskRows: EntryRow[] = []): EntryRow | undefined {
  if (order.taskId !== undefined) {
    const byId = taskRows.find((row) => Number(row.id) === Number(order.taskId))
    if (byId) return byId
  }
  if (order.taskNo) {
    return taskRows.find((row) => text(row['登记编号']) === order.taskNo)
  }
  return undefined
}

/** 复查单是否已被接单人负责（单状态已接单/流转，或关联任务已执行「领取任务」）。 */
export function isOrderAccepted(order: RecheckOrder, taskRows: EntryRow[] = []): boolean {
  if (ACCEPTED_ORDER_STATUSES.includes(order.status)) return true
  const task = findTaskForOrder(order, taskRows)
  return !!task && text(task.status) === '已确认'
}

export function latestSeverityOf(order: RecheckOrder): SeverityLevel | '' {
  return highestSeverity(order.observations.map((link) => link.severity))
}

/** 等级变化轨迹：按上报时间排序后，相邻不同等级的升级链（取首次原报与最新补报）。 */
export function severityTransitionOf(order: RecheckOrder): {
  from: SeverityLevel | string
  to: SeverityLevel | string
  fromRecordNo: string
  toRecordNo: string
  at: string
} | null {
  const sorted = [...order.observations].sort((a, b) =>
    (a.reportedAt || a.attachedAt).localeCompare(b.reportedAt || b.attachedAt),
  )
  if (sorted.length < 2) return null
  const first = sorted[0]
  const last = sorted[sorted.length - 1]
  if (severityRank(last.severity) <= severityRank(first.severity)) return null
  return {
    from: first.severity,
    to: last.severity,
    fromRecordNo: first.recordNo,
    toRecordNo: last.recordNo,
    at: last.reportedAt || last.attachedAt,
  }
}

/* ------------------------------------------------------------------ */
/* 候选工作台                                                          */
/* ------------------------------------------------------------------ */

function sourceOfRow(row: EntryRow, order?: RecheckOrder): ObservationSource {
  const marker = text(row['观察来源'])
  if (marker === '补报') return '补报'
  const link = order?.observations.find((l) => l.observationId === Number(row.id))
  return link?.source ?? '原报'
}

export function toCandidate(
  row: EntryRow,
  plots: EntryRow[],
  orders: RecheckOrder[],
  taskRows: EntryRow[],
): RecheckCandidate {
  const observationId = Number(row.id)
  const plot = resolvePlotIdentity(row, plots)
  const order = findOrderForObservation(orders, observationId)
  const task = order ? findTaskForOrder(order, taskRows) : undefined
  const accepted = order ? isOrderAccepted(order, taskRows) : false
  const assignee = text(order?.assignee) || text(task?.['执行人员'])
  const source = sourceOfRow(row, order)
  const link = order?.observations.find((l) => l.observationId === observationId)
  const severity = text(row['发生程度']) || link?.severity || ''
  return {
    observation: row,
    observationId,
    recordNo: text(row['登记编号']) || `PEST-ID-${observationId}`,
    plot,
    samplePoint: text(row['样点']) || text(row['危害部位']) || '未命名样点',
    severity,
    severityRank: severityRank(severity),
    pestType: text(row['病虫种类']),
    reportedAt: text(row['发现日期']) || text(row['上报时间']) || '',
    reporter: text(row['负责人']),
    status: text(row.status),
    source,
    isSupplement: source === '补报' || !!row['补报原记录'],
    supplementOf: link?.supplementOf,
    order,
    orderNo: order?.orderNo,
    taskNo: order?.taskNo || text(task?.['登记编号']) || undefined,
    assignee,
    accepted,
    unassigned: !accepted,
    noDesignatedAssignee: !assignee,
  }
}

/** 候选排序：等级降序 → 未接单优先 → 接单人（空值最先）→ 上报时间新 → id。 */
export function compareCandidates(a: RecheckCandidate, b: RecheckCandidate): number {
  return (
    b.severityRank - a.severityRank ||
    Number(a.accepted) - Number(b.accepted) ||
    compareAssignee(a.assignee, b.assignee) ||
    b.reportedAt.localeCompare(a.reportedAt) ||
    a.observationId - b.observationId
  )
}

export function compareAssignee(a: string, b: string): number {
  if (!a && !b) return 0
  if (!a) return -1
  if (!b) return 1
  return a.localeCompare(b, 'zh-Hans-CN')
}

/** 地块组排序：组内最高等级降序 → 未负责数量降序 → 地块名。 */
export function comparePlotGroups(a: PlotGroup, b: PlotGroup): number {
  return (
    severityRank(b.latestSeverity) - severityRank(a.latestSeverity) ||
    b.unassignedCount - a.unassignedCount ||
    b.noOwnerCount - a.noOwnerCount ||
    a.plotName.localeCompare(b.plotName, 'zh-Hans-CN') ||
    a.plotKey.localeCompare(b.plotKey)
  )
}

export function buildWorkbench(state: RecheckState): RecheckWorkbench {
  const { pestRows, plotRows, orders, taskRows = [] } = state
  const candidates: RecheckCandidate[] = []
  const withdrawnRows: EntryRow[] = []

  for (const row of pestRows) {
    if (isWithdrawnRow(row)) {
      withdrawnRows.push(row)
      continue
    }
    candidates.push(toCandidate(row, plotRows, orders, taskRows))
  }

  const groupMap = new Map<string, PlotGroup>()
  for (const candidate of candidates) {
    const key = `${candidate.plot.plotKey}@@${candidate.plot.crop}`
    let group = groupMap.get(key)
    if (!group) {
      group = {
        plotKey: candidate.plot.plotKey,
        plotName: candidate.plot.plotName,
        crop: candidate.plot.crop,
        candidates: [],
        latestSeverity: '',
        unassignedCount: 0,
        noOwnerCount: 0,
        acceptedCount: 0,
        orderNos: [],
      }
      groupMap.set(key, group)
    }
    group.candidates.push(candidate)
    group.latestSeverity = highestSeverity([group.latestSeverity, candidate.severity])
    if (candidate.unassigned) group.unassignedCount += 1
    if (candidate.noDesignatedAssignee) group.noOwnerCount += 1
    if (candidate.accepted) group.acceptedCount += 1
    if (candidate.orderNo && !group.orderNos.includes(candidate.orderNo)) group.orderNos.push(candidate.orderNo)
  }

  for (const group of groupMap.values()) {
    group.candidates.sort(compareCandidates)
  }
  const groups = [...groupMap.values()].sort(comparePlotGroups)
  const sortedCandidates = [...candidates].sort(compareCandidates)

  return {
    groups,
    candidates: sortedCandidates,
    unassignedCandidates: candidates.filter((c) => c.unassigned),
    noOwnerCandidates: candidates.filter((c) => c.noDesignatedAssignee),
    withdrawnRows,
    total: candidates.length,
  }
}

/* ------------------------------------------------------------------ */
/* 观察链接与复查单构造                                                 */
/* ------------------------------------------------------------------ */

export function linkFromRow(
  row: EntryRow,
  plot: PlotIdentity,
  options: { source?: ObservationSource; now?: string; supplementOf?: number } = {},
): ObservationLink {
  const now = options.now ?? new Date().toISOString()
  const source: ObservationSource =
    options.source ?? (text(row['观察来源']) === '补报' ? '补报' : '原报')
  return {
    observationId: Number(row.id),
    recordNo: text(row['登记编号']) || `PEST-ID-${row.id}`,
    source,
    severity: text(row['发生程度']) || '未知等级',
    pestType: text(row['病虫种类']),
    samplePoint: text(row['样点']) || text(row['危害部位']) || '未命名样点',
    plotKey: plot.plotKey,
    plotName: plot.plotName,
    crop: plot.crop,
    reportedAt: text(row['发现日期']) || text(row['上报时间']) || now.slice(0, 10),
    reporter: text(row['负责人']),
    attachedAt: now,
    supplementOf: options.supplementOf,
    note: text(row['备注说明']) || undefined,
  }
}

function resolveTaskRef(
  request: DispatchRequest,
  taskRows: EntryRow[],
): { taskId?: number; taskNo?: string; taskContent?: string; assignee?: string } {
  let task: EntryRow | undefined
  if (request.taskId !== undefined && request.taskId !== '') {
    task = taskRows.find((row) => Number(row.id) === Number(request.taskId))
  }
  if (!task && request.taskNo) {
    task = taskRows.find((row) => text(row['登记编号']) === request.taskNo)
  }
  return {
    taskId: task ? Number(task.id) : request.taskId !== undefined && request.taskId !== '' ? Number(request.taskId) : undefined,
    taskNo: request.taskNo || (task ? text(task['登记编号']) : undefined),
    taskContent: task ? text(task['任务内容']) : undefined,
    assignee: request.assignee || (task ? text(task['执行人员']) : ''),
  }
}

function scopeOfLinks(links: ObservationLink[]): PlotIdentity | null {
  if (!links.length) return null
  const first = links[0]
  return { plotKey: first.plotKey, plotName: first.plotName, crop: first.crop, cropRaw: first.crop }
}

/**
 * 派单/关联的纯决策核心：
 * - 校验观察存在、未撤回、同地块同作物；
 * - 已在有效单上的观察走幂等分支（DEDUPLICATED），缺失的同组观察并入（MERGED）；
 * - 完全未关联时创建新单计划（CREATED）。
 * 持久层拿到 plan 后负责分配 id/单号并落盘。
 */
export function planDispatch(state: RecheckState, request: DispatchRequest): DispatchPlan {
  const now = request.now ?? new Date().toISOString()
  const ids = [...new Set(request.observationIds.map(Number))].filter((id) => Number.isFinite(id))
  const fail = (message: string, errors: string[] = [message]): DispatchPlan => ({
    ok: false,
    code: 'INVALID',
    message,
    order: null,
    created: false,
    attachedIds: [],
    dedupedIds: [],
    errors,
  })

  if (!ids.length) return fail('请至少选择一笔待复看观察')

  const rowsById = new Map(state.pestRows.map((row) => [Number(row.id), row]))
  const selectedRows: EntryRow[] = []
  for (const id of ids) {
    const row = rowsById.get(id)
    if (!row) return fail(`没有找到编号为 ${id} 的病虫害观察`)
    if (isWithdrawnRow(row)) {
      return fail(`观察 ${text(row['登记编号']) || `#${id}`} 已撤回，不能进入复查派单`)
    }
    selectedRows.push(row)
  }

  const identities = selectedRows.map((row) => resolvePlotIdentity(row, state.plotRows))
  const scope = identities[0]
  const scopeConflict = identities.find(
    (item) => item.plotKey !== scope.plotKey || item.crop !== scope.crop,
  )
  if (scopeConflict) {
    return fail(
      `只有同一地块和同一作物的观察才能合在一笔复查里：「${scope.plotName}·${scope.crop}」与「${scopeConflict.plotName}·${scopeConflict.crop}」不能合并`,
    )
  }

  const validOrders = state.orders.filter(isValidOrder)
  const linkedOrders = validOrders.filter((order) =>
    ids.some((id) => order.observations.some((link) => link.observationId === id)),
  )

  // 显式指定目标单（在复查单内关联观察）。
  if (request.targetOrderId !== undefined) {
    const target = validOrders.find((order) => order.id === Number(request.targetOrderId))
    if (!target) return fail('指定的复查单不存在或已撤回')
    if (target.plotKey !== scope.plotKey || target.crop !== scope.crop) {
      return fail('目标复查单的地块/作物与所选观察不一致，不能关联')
    }
    const onOther = ids.filter((id) => {
      const owner = findOrderForObservation(state.orders, id)
      return owner && owner.id !== target.id
    })
    if (onOther.length) {
      return fail(`部分观察已关联其他有效复查单，不能重复派单：${onOther.join('、')}`)
    }
    const already = ids.filter((id) => target.observations.some((l) => l.observationId === id))
    const missingRows = selectedRows.filter((row) => !already.includes(Number(row.id)))
    if (!missingRows.length) {
      return {
        ok: true,
        code: 'DEDUPLICATED',
        message: `所选观察均已关联复查单 ${target.orderNo}，重复操作未再派有效复查单`,
        order: target,
        created: false,
        attachedIds: [],
        dedupedIds: ids,
        scope,
        errors: [],
      }
    }
    const newLinks = missingRows.map((row) => linkFromRow(row, scope, { now }))
    const merged: RecheckOrder = {
      ...target,
      observations: [...target.observations, ...newLinks],
      events: [
        ...target.events,
        {
          at: now,
          type: 'merged' as const,
          message: `关联并入 ${newLinks.length} 笔同地块同作物观察（${newLinks.map((l) => l.recordNo).join('、')}），未新增派单`,
          actor: request.actor,
          orderNo: target.orderNo,
          taskNo: target.taskNo,
        },
      ],
    }
    return {
      ok: true,
      code: 'MERGED',
      message: `已把 ${newLinks.length} 笔观察并入复查单 ${target.orderNo}，同一观察不会产生第二张有效复查单`,
      order: merged,
      created: false,
      attachedIds: newLinks.map((l) => l.observationId),
      dedupedIds: already,
      scope,
      errors: [],
    }
  }

  if (linkedOrders.length > 0) {
    const distinct = [...new Map(linkedOrders.map((order) => [order.id, order])).values()]
    if (distinct.length > 1) {
      return fail('所选观察分别关联了不同的有效复查单，无法合并为一次操作，请逐单核对')
    }
    const target = distinct[0]
    const already = ids.filter((id) => target.observations.some((l) => l.observationId === id))
    const missingRows = selectedRows.filter((row) => !already.includes(Number(row.id)))
    if (!missingRows.length) {
      return {
        ok: true,
        code: 'DEDUPLICATED',
        message: `该观察已关联复查单 ${target.orderNo}${target.taskNo ? `（任务 ${target.taskNo}）` : ''}，重复操作未重复派单`,
        order: target,
        created: false,
        attachedIds: [],
        dedupedIds: ids,
        scope,
        errors: [],
      }
    }
    const newLinks = missingRows.map((row) => linkFromRow(row, scope, { now }))
    const merged: RecheckOrder = {
      ...target,
      observations: [...target.observations, ...newLinks],
      events: [
        ...target.events,
        {
          at: now,
          type: 'merged' as const,
          message: `重复关联操作把 ${newLinks.length} 笔同组观察并入既有复查单 ${target.orderNo}，保持单一有效派单`,
          actor: request.actor,
          orderNo: target.orderNo,
          taskNo: target.taskNo,
        },
      ],
    }
    return {
      ok: true,
      code: 'MERGED',
      message: `观察已在复查单 ${target.orderNo} 中，新增 ${newLinks.length} 笔同组观察并入，未重复派单`,
      order: merged,
      created: false,
      attachedIds: newLinks.map((l) => l.observationId),
      dedupedIds: already,
      scope,
      errors: [],
    }
  }

  // 全新派单。
  const taskRef = resolveTaskRef(request, state.taskRows ?? [])
  const links = selectedRows.map((row) => linkFromRow(row, scope, { now }))
  const order: RecheckOrder = {
    id: 0,
    orderNo: '',
    status: '待接单',
    plotKey: scope.plotKey,
    plotName: scope.plotName,
    crop: scope.crop,
    taskId: taskRef.taskId,
    taskNo: taskRef.taskNo,
    taskContent: taskRef.taskContent,
    assignee: taskRef.assignee ?? '',
    createdAt: now,
    createdBy: request.actor || '农技员',
    observations: links,
    events: [
      {
        at: now,
        type: 'created',
        message: `从任务派发${taskRef.taskNo ? ` ${taskRef.taskNo}` : ''}生成病情复查单，覆盖 ${links.length} 笔观察（${links.map((l) => l.recordNo).join('、')}）`,
        actor: request.actor,
        taskNo: taskRef.taskNo,
      },
    ],
    remark: request.remark,
  }
  return {
    ok: true,
    code: 'CREATED',
    message: `已生成「${scope.plotName}·${scope.crop}」病情复查单，等待接单人接单`,
    order,
    created: true,
    attachedIds: ids,
    dedupedIds: [],
    scope,
    errors: [],
  }
}

/* ------------------------------------------------------------------ */
/* 补报交接                                                            */
/* ------------------------------------------------------------------ */

export interface SupplementHandoverResult {
  attached: boolean
  code: 'ATTACHED' | 'NO_MATCHING_ORDER' | 'ALREADY_LINKED' | 'INVALID_SCOPE'
  message: string
  order: RecheckOrder | null
  link: ObservationLink | null
}

/**
 * 新观察上报后的自动交接：
 * 同地块同作物存在有效复查单（尤其已接单出发的单）时，把这笔观察作为「补报」
 * 并入该单，并记录接手任务/复查单与接单人；绝不新建第二张派单。
 */
export function handoverSupplement(
  state: RecheckState,
  pestRow: EntryRow,
  options: { now?: string; actor?: string; supplementOfId?: number } = {},
): SupplementHandoverResult {
  const now = options.now ?? new Date().toISOString()
  const observationId = Number(pestRow.id)
  if (isWithdrawnRow(pestRow)) {
    return {
      attached: false,
      code: 'INVALID_SCOPE',
      message: '撤回的观察不能作为补报交接',
      order: null,
      link: null,
    }
  }
  const scope = resolvePlotIdentity(pestRow, state.plotRows)
  if (findOrderForObservation(state.orders, observationId)) {
    return {
      attached: false,
      code: 'ALREADY_LINKED',
      message: '该观察已在复查单中，无需重复交接',
      order: findOrderForObservation(state.orders, observationId) ?? null,
      link: null,
    }
  }

  const matching = state.orders.filter(
    (order) => isValidOrder(order) && order.plotKey === scope.plotKey && order.crop === scope.crop,
  )
  if (!matching.length) {
    return {
      attached: false,
      code: 'NO_MATCHING_ORDER',
      message: `「${scope.plotName}·${scope.crop}」暂无有效复查单，这笔观察已作为候选样点进入工作台`,
      order: null,
      link: null,
    }
  }

  // 优先已接单/流转中的单；否则取最近创建的单。
  const accepted = matching
    .filter((order) => isOrderAccepted(order, state.taskRows))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const target = accepted[0] ?? [...matching].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]

  const original =
    target.observations.find((link) => link.observationId === options.supplementOfId) ??
    target.observations
      .filter((link) => link.source === '原报')
      .sort((a, b) => a.reportedAt.localeCompare(b.reportedAt))[0] ??
    target.observations[0]

  const link = linkFromRow(pestRow, scope, {
    source: '补报',
    now,
    supplementOf: original?.observationId,
  })
  const handoverAssignee =
    target.assignee || text(findTaskForOrder(target, state.taskRows)?.['执行人员'])
  link.handoverOrderNo = target.orderNo
  link.handoverTaskNo = target.taskNo
  link.handoverAssignee = handoverAssignee || undefined

  const beforeSeverity = original?.severity || ''
  const upgraded = severityRank(link.severity) > severityRank(beforeSeverity)
  const changeText = upgraded ? `等级由${beforeSeverity}升级为${link.severity}` : `等级为${link.severity}`
  const eventMessage = `补报 ${link.recordNo}（${link.pestType}，${changeText}）已交接给任务 ${target.taskNo ?? '—'} / 复查单 ${target.orderNo} 接手，接单人 ${link.handoverAssignee || '待指派'}`

  const order: RecheckOrder = {
    ...target,
    observations: [...target.observations, link],
    events: [
      ...target.events,
      {
        at: now,
        type: 'attached',
        message: eventMessage,
        actor: options.actor,
        orderNo: target.orderNo,
        taskNo: target.taskNo,
      },
    ],
  }

  return {
    attached: true,
    code: 'ATTACHED',
    message: `补报 ${link.recordNo} 已并入复查单 ${target.orderNo}，由任务 ${target.taskNo ?? '未关联任务'}（接单人 ${link.handoverAssignee || '待指派'}）接手，未产生第二张派单`,
    order,
    link,
  }
}

/* ------------------------------------------------------------------ */
/* 复查单状态流转                                                      */
/* ------------------------------------------------------------------ */

export function acceptOrder(
  order: RecheckOrder,
  options: { assignee?: string; actor?: string; now?: string } = {},
): OrderActionResult {
  const now = options.now ?? new Date().toISOString()
  if (order.status === '已撤回') {
    return { ok: false, message: `复查单 ${order.orderNo} 已撤回，不能接单`, order, changed: false }
  }
  if (ACCEPTED_ORDER_STATUSES.includes(order.status)) {
    return {
      ok: true,
      message: `复查单 ${order.orderNo} 已由 ${order.assignee || '接单人'} 接单，重复接单不改变派单`,
      order,
      changed: false,
    }
  }
  const assignee = text(options.assignee) || order.assignee
  const next: RecheckOrder = {
    ...order,
    status: '已接单',
    assignee,
    acceptedAt: order.acceptedAt ?? now,
    events: [
      ...order.events,
      {
        at: now,
        type: 'accepted',
        message: `接单人 ${assignee || '当前用户'} 领取复查单 ${order.orderNo}（关联任务 ${order.taskNo ?? '—'}），准备出发复看`,
        actor: options.actor ?? assignee,
        orderNo: order.orderNo,
        taskNo: order.taskNo,
      },
    ],
  }
  return { ok: true, message: `已接单：${assignee || '当前接单人'} 负责「${order.plotName}·${order.crop}」复查单 ${order.orderNo}`, order: next, changed: true }
}

export function progressOrder(
  order: RecheckOrder,
  nextStatus: '复查中' | '已完成' | '已撤回',
  options: { actor?: string; now?: string; message?: string } = {},
): OrderActionResult {
  const now = options.now ?? new Date().toISOString()
  if (order.status === '已撤回') {
    return { ok: false, message: `复查单 ${order.orderNo} 已撤回`, order, changed: false }
  }
  if (order.status === nextStatus) {
    return { ok: true, message: `复查单 ${order.orderNo} 当前已是「${nextStatus}」`, order, changed: false }
  }
  const eventType: RecheckEventType =
    nextStatus === '复查中' ? 'progress' : nextStatus === '已完成' ? 'completed' : 'withdrawn'
  const label = nextStatus === '复查中' ? '开始现场复查' : nextStatus === '已完成' ? '复查完成' : '撤回复查单'
  const next: RecheckOrder = {
    ...order,
    status: nextStatus,
    events: [
      ...order.events,
      {
        at: now,
        type: eventType,
        message: options.message ?? `复查单 ${order.orderNo} ${label}`,
        actor: options.actor,
        orderNo: order.orderNo,
        taskNo: order.taskNo,
      },
    ],
  }
  return { ok: true, message: `复查单 ${order.orderNo} 已流转为「${nextStatus}」`, order: next, changed: true }
}

/* ------------------------------------------------------------------ */
/* 复查单详情视图模型（供手机端核对来源与补报归属）                     */
/* ------------------------------------------------------------------ */

export interface SeverityTransition {
  from: string
  to: string
  fromRecordNo: string
  toRecordNo: string
  at: string
}

export interface OrderDetail {
  order: RecheckOrder
  taskRow?: EntryRow
  reports: ObservationLink[]
  originals: ObservationLink[]
  supplements: ObservationLink[]
  transition: SeverityTransition | null
  handover: {
    orderNo: string
    taskNo?: string
    assignee: string
    supplementCount: number
  } | null
  /** 派单完整性：每张观察关联的有效单数量，必须全部为 1。 */
  integrity: {
    observationCounts: Record<number, number>
    singleDispatch: boolean
    duplicatedObservationIds: number[]
  }
}

export function buildOrderDetail(order: RecheckOrder, allOrders: RecheckOrder[] = [], taskRows: EntryRow[] = []): OrderDetail {
  const taskRow = findTaskForOrder(order, taskRows)
  const reports = [...order.observations].sort((a, b) =>
    (a.reportedAt || a.attachedAt).localeCompare(b.reportedAt || b.attachedAt),
  )
  const originals = reports.filter((link) => link.source === '原报')
  const supplements = reports.filter((link) => link.source === '补报')
  const rawTransition = severityTransitionOf(order)
  const transition: SeverityTransition | null = rawTransition
    ? { ...rawTransition }
    : null

  const observationCounts: Record<number, number> = {}
  const duplicatedObservationIds: number[] = []
  for (const link of order.observations) {
    const count = findValidOrdersForObservation(allOrders, link.observationId).length
    observationCounts[link.observationId] = count
    if (count !== 1) duplicatedObservationIds.push(link.observationId)
  }

  return {
    order,
    taskRow,
    reports,
    originals,
    supplements,
    transition,
    handover: supplements.length
      ? {
          orderNo: order.orderNo,
          taskNo: order.taskNo,
          assignee: order.assignee,
          supplementCount: supplements.length,
        }
      : null,
    integrity: {
      observationCounts,
      singleDispatch: duplicatedObservationIds.length === 0,
      duplicatedObservationIds,
    },
  }
}

/** 生成复查单号：RC-YYYYMMDD-序号。 */
export function nextOrderNo(orders: RecheckOrder[], now: Date = new Date()): string {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  const prefix = `RC-${y}${m}${d}-`
  let maxSeq = 0
  for (const order of orders) {
    const match = order.orderNo.match(/^RC-\d{8}-(\d+)$/)
    if (match) maxSeq = Math.max(maxSeq, Number(match[1]))
  }
  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`
}

/** 兼容共享工作台的领域元数据约定。 */
export const FIELDS = [
  '复查单号', '地块', '种植作物', '样点', '任务编号', '接单人', '复查状态',
  '最高等级', '等级变化', '观察明细', '补报归属', '创建时间', '备注说明',
]
export const REQUIRED_FIELDS = ['地块', '种植作物']
export const STATUS_ORDER = ORDER_STATUSES
export const ACTION_RULES: Record<string, RecheckOrderStatus> = {
  接单: '已接单',
  开始复查: '复查中',
  完成复查: '已完成',
  撤回复查单: '已撤回',
}

export function validate(values: Record<string, string>): string[] {
  return REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
}

export function actionTarget(action: string): string | undefined {
  return ACTION_RULES[action]
}

export function domainSnapshot(rows: EntryRow[]) {
  return {
    module: RECHECK_MODULE,
    entity: '复查单',
    artifact: '病情复查单状态记录',
    count: rows.length,
    abnormal: rows.filter((row) => row.abnormal).length,
    byStatus: Object.fromEntries(ORDER_STATUSES.map((status) => [status, rows.filter((row) => row.status === status).length])),
  }
}
