/**
 * 手机端 /desk/recheck.html 的病情复查核心逻辑（纯 JS，无 DOM 依赖）。
 * 与 src/domain/recheck.ts 保持同一套业务规则，读写同一份 localStorage
 * 键 field-patrol:entries，因此手机页与 Vue 工作台数据互通。
 */

export const STORAGE_KEY = 'field-patrol:entries'
export const SEVERITY_RANK = { 轻度: 1, 中度: 2, 重度: 3 }
export const ORDER_STATUSES = ['待接单', '已接单', '复查中', '已完成', '已撤回']
export const ACCEPTED_STATUSES = ['已接单', '复查中', '已完成']

export const DESK_SEED = {
  plot: [
    {
      id: 6, status: '已确认', pending: false, abnormal: false,
      地块编号: 'PLOT-DL01', 地块名称: '东垄', 种植作物: '水稻-南粳46',
      播种日期: '2026-06-02', 面积亩数: '9.6', 登记编号: 'PLOT-0006',
      负责人: '周敏', 生效版本: 'v1.0', 备注说明: '东侧垄地，手机端病情复查演示地块；俗称东垄',
    },
    {
      id: 7, status: '已确认', pending: false, abnormal: false,
      地块编号: 'PLOT-XP01', 地块名称: '西坡', 种植作物: '玉米-郑单958',
      播种日期: '2026-05-22', 面积亩数: '7.4', 登记编号: 'PLOT-0007',
      负责人: '王五', 生效版本: 'v1.0', 备注说明: '西侧坡地，玉米叶部病害易发',
    },
    {
      id: 1, status: '已确认', pending: false, abnormal: false,
      地块编号: 'PLOT-A01', 地块名称: '南埂', 种植作物: '水稻-南粳46',
      播种日期: '2026-06-01', 面积亩数: '12.5', 登记编号: 'PLOT-0001',
      负责人: '张三', 生效版本: 'v1.0', 备注说明: '东南角地块，土质肥沃',
    },
  ],
  pest: [
    {
      id: 6, status: '已确认', pending: false, abnormal: false,
      发现日期: '2026-12-02', 病虫种类: '斑点病', 发生程度: '中度', 危害部位: '叶片',
      地块: '东垄', 种植作物: '水稻-南粳46', 样点: '东垄-3号样点',
      登记编号: 'PEST-0006', 负责人: '林岚', 生效版本: 'v1.0', 观察来源: '原报',
      备注说明: '东垄东侧垄地3号样点叶片出现褐色斑点，约20%叶片受累，接单出发前需复看等级变化',
    },
    {
      id: 7, status: '已撤回', pending: false, abnormal: true,
      发现日期: '2026-12-01', 病虫种类: '斑点病', 发生程度: '重度', 危害部位: '叶片',
      地块: '东垄', 种植作物: '水稻-南粳46', 样点: '东垄-3号样点',
      登记编号: 'PEST-0007', 负责人: '林岚', 生效版本: 'v1.0', 观察来源: '原报',
      备注说明: '同一样点的重度误报，经现场核对为施肥灼伤，已撤回；不进入复查候选',
    },
    {
      id: 8, status: '已确认', pending: false, abnormal: false,
      发现日期: '2026-12-02', 病虫种类: '小斑病', 发生程度: '中度', 危害部位: '叶片',
      地块: '西坡', 种植作物: '玉米-郑单958', 样点: '西坡-1号样点',
      登记编号: 'PEST-0008', 负责人: '', 生效版本: 'v1.0', 观察来源: '原报',
      备注说明: '西坡玉米坡地1号样点发现小斑病，尚未派发任务、没有接单人，工作台需标出无人负责',
    },
    {
      id: 2, status: '已确认', pending: false, abnormal: false,
      发现日期: '2026-08-05', 病虫种类: '稻飞虱', 发生程度: '重度', 危害部位: '茎秆、叶片',
      地块: 'A02', 种植作物: '水稻-南粳46', 样点: '西洼洼地样点',
      登记编号: 'PEST-0002', 负责人: '李四', 生效版本: 'v1.0',
      备注说明: 'A02地块低洼处集中爆发，紧急处理',
    },
  ],
  task_assign: [
    {
      id: 5, status: '待确认', pending: true, abnormal: false,
      任务内容: '东垄地块水稻斑点病中度样点病情复查（PEST-0006）', 执行人员: '林岚',
      截止日期: '2026-12-05', 完成状态: '未开始', 登记编号: 'TASK-0005',
      负责人: '周敏', 生效版本: 'v1.0',
      备注说明: '手机端接单后出发复看东垄3号样点；同地块同作物若补报等级变化，并入本笔任务对应的复查单交接，不得重复派单',
    },
  ],
  recheck: [],
}

export function text(value) {
  return value === null || value === undefined ? '' : String(value).trim()
}

export function severityRank(value) {
  return SEVERITY_RANK[String(value ?? '').trim()] ?? 0
}

export function highestSeverity(values) {
  let best = ''
  let bestRank = 0
  for (const value of values) {
    const rank = severityRank(value)
    if (rank > bestRank) {
      bestRank = rank
      best = String(value).trim()
    }
  }
  return best
}

export function normalizeCrop(raw) {
  const value = text(raw)
  if (!value) return ''
  return value.split(/[-–—_/／(（]/)[0].trim().replace(/\s+/g, '')
}

export function plotKeyOf(raw) {
  return text(raw).toUpperCase().replace(/[\s\-_·.]/g, '')
}

export function extractPlotCode(value) {
  const raw = text(value)
  if (!raw) return null
  const full = raw.match(/PLOT[-_]?([A-Za-z]?\d{2,})/i)
  if (full) return `PLOT-${full[1].toUpperCase()}`
  const short = raw.match(/(?<![A-Za-z0-9])([A-Z]\d{2})(?![0-9])/)
  if (short) return short[1].toUpperCase()
  return null
}

function buildPlotDirectory(plots) {
  const directory = new Map()
  for (const plot of plots) {
    const keys = new Set()
    for (const candidate of [plot['地块编号'], plot['地块名称'], plot['地块'], plot['编号'], extractPlotCode(plot['地块编号'])]) {
      const value = text(candidate)
      if (!value) continue
      keys.add(plotKeyOf(value))
      const code = extractPlotCode(value)
      if (code) {
        keys.add(plotKeyOf(code))
        keys.add(plotKeyOf(code.replace(/^PLOT-/, '')))
      }
    }
    const alias = { plot, keys }
    for (const key of keys) if (!directory.has(key)) directory.set(key, alias)
  }
  return directory
}

function matchPlot(token, directory) {
  const rawToken = text(token)
  if (!rawToken) return null
  const direct = directory.get(plotKeyOf(rawToken))
  if (direct) return direct
  const code = extractPlotCode(rawToken)
  if (code) {
    const byCode = directory.get(plotKeyOf(code)) ?? directory.get(plotKeyOf(code.replace(/^PLOT-/, '')))
    if (byCode) return byCode
  }
  if (/[一-龥]{2,}/.test(rawToken)) {
    for (const alias of directory.values()) {
      const name = text(alias.plot['地块名称'] || alias.plot['地块编号'])
      if (name && (rawToken.includes(name) || name.includes(rawToken))) return alias
    }
  }
  return null
}

export function resolvePlotIdentity(pestRow, plots) {
  const directory = buildPlotDirectory(plots)
  const explicitPlot = text(pestRow['地块']) || text(pestRow['地块编号']) || text(pestRow['地块名称'])
  const cropRaw = text(pestRow['种植作物'] || pestRow['作物'])
  let alias = explicitPlot ? matchPlot(explicitPlot, directory) : null
  if (!alias) {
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

export const isWithdrawnRow = (row) => text(row.status) === '已撤回'
export const isValidOrder = (order) => !!order && order.status !== '已撤回'

export function findOrderForObservation(orders, observationId) {
  return orders.find((order) => isValidOrder(order) && order.observations.some((l) => l.observationId === observationId))
}

export function findValidOrdersForObservation(orders, observationId) {
  return orders.filter((order) => isValidOrder(order) && order.observations.some((l) => l.observationId === observationId))
}

export function findTaskForOrder(order, taskRows = []) {
  if (order.taskId !== undefined) {
    const byId = taskRows.find((row) => Number(row.id) === Number(order.taskId))
    if (byId) return byId
  }
  if (order.taskNo) return taskRows.find((row) => text(row['登记编号']) === order.taskNo)
  return undefined
}

export function isOrderAccepted(order, taskRows = []) {
  if (ACCEPTED_STATUSES.includes(order.status)) return true
  const task = findTaskForOrder(order, taskRows)
  return !!task && text(task.status) === '已确认'
}

export function latestSeverityOf(order) {
  return highestSeverity(order.observations.map((link) => link.severity))
}

export function severityTransitionOf(order) {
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

function sourceOfRow(row, order) {
  if (text(row['观察来源']) === '补报') return '补报'
  const link = order?.observations.find((l) => l.observationId === Number(row.id))
  return link?.source ?? '原报'
}

export function toCandidate(row, plots, orders, taskRows) {
  const observationId = Number(row.id)
  const plot = resolvePlotIdentity(row, plots)
  const order = findOrderForObservation(orders, observationId)
  const accepted = order ? isOrderAccepted(order, taskRows) : false
  const task = order ? findTaskForOrder(order, taskRows) : undefined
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

export function compareAssignee(a, b) {
  if (!a && !b) return 0
  if (!a) return -1
  if (!b) return 1
  return a.localeCompare(b, 'zh-Hans-CN')
}

export function compareCandidates(a, b) {
  return (
    b.severityRank - a.severityRank ||
    Number(a.accepted) - Number(b.accepted) ||
    compareAssignee(a.assignee, b.assignee) ||
    b.reportedAt.localeCompare(a.reportedAt) ||
    a.observationId - b.observationId
  )
}

export function comparePlotGroups(a, b) {
  return (
    severityRank(b.latestSeverity) - severityRank(a.latestSeverity) ||
    b.unassignedCount - a.unassignedCount ||
    b.noOwnerCount - a.noOwnerCount ||
    a.plotName.localeCompare(b.plotName, 'zh-Hans-CN') ||
    a.plotKey.localeCompare(b.plotKey)
  )
}

export function buildWorkbench(state) {
  const { pestRows = [], plotRows = [], orders = [], taskRows = [] } = state
  const candidates = []
  const withdrawnRows = []
  for (const row of pestRows) {
    if (isWithdrawnRow(row)) {
      withdrawnRows.push(row)
      continue
    }
    candidates.push(toCandidate(row, plotRows, orders, taskRows))
  }
  const groupMap = new Map()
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
  for (const group of groupMap.values()) group.candidates.sort(compareCandidates)
  const groups = [...groupMap.values()].sort(comparePlotGroups)
  return {
    groups,
    candidates: [...candidates].sort(compareCandidates),
    unassignedCandidates: candidates.filter((c) => c.unassigned),
    noOwnerCandidates: candidates.filter((c) => c.noDesignatedAssignee),
    withdrawnRows,
    total: candidates.length,
  }
}

export function linkFromRow(row, plot, options = {}) {
  const now = options.now || new Date().toISOString()
  const source = options.source || (text(row['观察来源']) === '补报' ? '补报' : '原报')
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

function resolveTaskRef(request, taskRows) {
  let task
  if (request.taskId !== undefined && request.taskId !== '') {
    task = taskRows.find((row) => Number(row.id) === Number(request.taskId))
  }
  if (!task && request.taskNo) task = taskRows.find((row) => text(row['登记编号']) === request.taskNo)
  return {
    taskId: task ? Number(task.id) : request.taskId !== undefined && request.taskId !== '' ? Number(request.taskId) : undefined,
    taskNo: request.taskNo || (task ? text(task['登记编号']) : undefined),
    taskContent: task ? text(task['任务内容']) : undefined,
    assignee: request.assignee || (task ? text(task['执行人员']) : ''),
  }
}

export function planDispatch(state, request) {
  const now = request.now || new Date().toISOString()
  const ids = [...new Set((request.observationIds || []).map(Number))].filter((id) => Number.isFinite(id))
  const fail = (message) => ({ ok: false, code: 'INVALID', message, order: null, created: false, attachedIds: [], dedupedIds: [], scope: null, errors: [message] })
  if (!ids.length) return fail('请至少选择一笔待复看观察')

  const rowsById = new Map((state.pestRows || []).map((row) => [Number(row.id), row]))
  const selectedRows = []
  for (const id of ids) {
    const row = rowsById.get(id)
    if (!row) return fail(`没有找到编号为 ${id} 的病虫害观察`)
    if (isWithdrawnRow(row)) return fail(`观察 ${text(row['登记编号']) || `#${id}`} 已撤回，不能进入复查派单`)
    selectedRows.push(row)
  }

  const identities = selectedRows.map((row) => resolvePlotIdentity(row, state.plotRows || []))
  const scope = identities[0]
  const conflict = identities.find((item) => item.plotKey !== scope.plotKey || item.crop !== scope.crop)
  if (conflict) {
    return fail(`只有同一地块和同一作物的观察才能合在一笔复查里：「${scope.plotName}·${scope.crop}」与「${conflict.plotName}·${conflict.crop}」不能合并`)
  }

  const validOrders = (state.orders || []).filter(isValidOrder)
  const linkedOrders = validOrders.filter((order) => ids.some((id) => order.observations.some((l) => l.observationId === id)))

  if (request.targetOrderId !== undefined) {
    const target = validOrders.find((order) => order.id === Number(request.targetOrderId))
    if (!target) return fail('指定的复查单不存在或已撤回')
    if (target.plotKey !== scope.plotKey || target.crop !== scope.crop) return fail('目标复查单的地块/作物与所选观察不一致，不能关联')
    const onOther = ids.filter((id) => {
      const owner = findOrderForObservation(state.orders || [], id)
      return owner && owner.id !== target.id
    })
    if (onOther.length) return fail(`部分观察已关联其他有效复查单，不能重复派单：${onOther.join('、')}`)
    const already = ids.filter((id) => target.observations.some((l) => l.observationId === id))
    const missingRows = selectedRows.filter((row) => !already.includes(Number(row.id)))
    if (!missingRows.length) {
      return { ok: true, code: 'DEDUPLICATED', message: `所选观察均已关联复查单 ${target.orderNo}，重复操作未再派有效复查单`, order: target, created: false, attachedIds: [], dedupedIds: ids, scope, errors: [] }
    }
    const newLinks = missingRows.map((row) => linkFromRow(row, scope, { now }))
    const merged = {
      ...target,
      observations: [...target.observations, ...newLinks],
      events: [...target.events, { at: now, type: 'merged', message: `关联并入 ${newLinks.length} 笔同地块同作物观察（${newLinks.map((l) => l.recordNo).join('、')}），未新增派单`, actor: request.actor, orderNo: target.orderNo, taskNo: target.taskNo }],
    }
    return { ok: true, code: 'MERGED', message: `已把 ${newLinks.length} 笔观察并入复查单 ${target.orderNo}，同一观察不会产生第二张有效复查单`, order: merged, created: false, attachedIds: newLinks.map((l) => l.observationId), dedupedIds: already, scope, errors: [] }
  }

  if (linkedOrders.length > 0) {
    const distinct = [...new Map(linkedOrders.map((order) => [order.id, order])).values()]
    if (distinct.length > 1) return fail('所选观察分别关联了不同的有效复查单，无法合并为一次操作，请逐单核对')
    const target = distinct[0]
    const already = ids.filter((id) => target.observations.some((l) => l.observationId === id))
    const missingRows = selectedRows.filter((row) => !already.includes(Number(row.id)))
    if (!missingRows.length) {
      return { ok: true, code: 'DEDUPLICATED', message: `该观察已关联复查单 ${target.orderNo}${target.taskNo ? `（任务 ${target.taskNo}）` : ''}，重复操作未重复派单`, order: target, created: false, attachedIds: [], dedupedIds: ids, scope, errors: [] }
    }
    const newLinks = missingRows.map((row) => linkFromRow(row, scope, { now }))
    const merged = {
      ...target,
      observations: [...target.observations, ...newLinks],
      events: [...target.events, { at: now, type: 'merged', message: `重复关联操作把 ${newLinks.length} 笔同组观察并入既有复查单 ${target.orderNo}，保持单一有效派单`, actor: request.actor, orderNo: target.orderNo, taskNo: target.taskNo }],
    }
    return { ok: true, code: 'MERGED', message: `观察已在复查单 ${target.orderNo} 中，新增 ${newLinks.length} 笔同组观察并入，未重复派单`, order: merged, created: false, attachedIds: newLinks.map((l) => l.observationId), dedupedIds: already, scope, errors: [] }
  }

  const taskRef = resolveTaskRef(request, state.taskRows || [])
  const links = selectedRows.map((row) => linkFromRow(row, scope, { now }))
  const order = {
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
    events: [{ at: now, type: 'created', message: `从任务派发${taskRef.taskNo ? ` ${taskRef.taskNo}` : ''}生成病情复查单，覆盖 ${links.length} 笔观察（${links.map((l) => l.recordNo).join('、')}）`, actor: request.actor, taskNo: taskRef.taskNo }],
    remark: request.remark,
  }
  return { ok: true, code: 'CREATED', message: `已生成「${scope.plotName}·${scope.crop}」病情复查单，等待接单人接单`, order, created: true, attachedIds: ids, dedupedIds: [], scope, errors: [] }
}

export function handoverSupplement(state, pestRow, options = {}) {
  const now = options.now || new Date().toISOString()
  const observationId = Number(pestRow.id)
  if (isWithdrawnRow(pestRow)) return { attached: false, code: 'INVALID_SCOPE', message: '撤回的观察不能作为补报交接', order: null, link: null }
  const scope = resolvePlotIdentity(pestRow, state.plotRows || [])
  const existing = findOrderForObservation(state.orders || [], observationId)
  if (existing) return { attached: false, code: 'ALREADY_LINKED', message: '该观察已在复查单中，无需重复交接', order: existing, link: null }

  const matching = (state.orders || []).filter((order) => isValidOrder(order) && order.plotKey === scope.plotKey && order.crop === scope.crop)
  if (!matching.length) {
    return { attached: false, code: 'NO_MATCHING_ORDER', message: `「${scope.plotName}·${scope.crop}」暂无有效复查单，这笔观察已作为候选样点进入工作台`, order: null, link: null }
  }
  const accepted = matching.filter((order) => isOrderAccepted(order, state.taskRows)).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const target = accepted[0] || [...matching].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
  const original =
    target.observations.find((link) => link.observationId === options.supplementOfId) ||
    target.observations.filter((link) => link.source === '原报').sort((a, b) => a.reportedAt.localeCompare(b.reportedAt))[0] ||
    target.observations[0]

  const link = linkFromRow(pestRow, scope, { source: '补报', now, supplementOf: original?.observationId })
  const handoverAssignee = target.assignee || text(findTaskForOrder(target, state.taskRows)?.['执行人员'])
  link.handoverOrderNo = target.orderNo
  link.handoverTaskNo = target.taskNo
  link.handoverAssignee = handoverAssignee || undefined

  const beforeSeverity = original?.severity || ''
  const upgraded = severityRank(link.severity) > severityRank(beforeSeverity)
  const changeText = upgraded ? `等级由${beforeSeverity}升级为${link.severity}` : `等级为${link.severity}`
  const eventMessage = `补报 ${link.recordNo}（${link.pestType}，${changeText}）已交接给任务 ${target.taskNo ?? '—'} / 复查单 ${target.orderNo} 接手，接单人 ${link.handoverAssignee || '待指派'}`
  const order = { ...target, observations: [...target.observations, link], events: [...target.events, { at: now, type: 'attached', message: eventMessage, actor: options.actor, orderNo: target.orderNo, taskNo: target.taskNo }] }
  return { attached: true, code: 'ATTACHED', message: `补报 ${link.recordNo} 已并入复查单 ${target.orderNo}，由任务 ${target.taskNo ?? '未关联任务'}（接单人 ${link.handoverAssignee || '待指派'}）接手，未产生第二张派单`, order, link }
}

export function acceptOrder(order, options = {}) {
  const now = options.now || new Date().toISOString()
  if (order.status === '已撤回') return { ok: false, message: `复查单 ${order.orderNo} 已撤回，不能接单`, order, changed: false }
  if (ACCEPTED_STATUSES.includes(order.status)) return { ok: true, message: `复查单 ${order.orderNo} 已由 ${order.assignee || '接单人'} 接单，重复接单不改变派单`, order, changed: false }
  const assignee = text(options.assignee) || order.assignee
  const next = { ...order, status: '已接单', assignee, acceptedAt: order.acceptedAt || now, events: [...order.events, { at: now, type: 'accepted', message: `接单人 ${assignee || '当前用户'} 领取复查单 ${order.orderNo}（关联任务 ${order.taskNo ?? '—'}），准备出发复看`, actor: options.actor ?? assignee, orderNo: order.orderNo, taskNo: order.taskNo }] }
  return { ok: true, message: `已接单：${assignee || '当前接单人'} 负责「${order.plotName}·${order.crop}」复查单 ${order.orderNo}`, order: next, changed: true }
}

export function advanceOrder(order, status, options = {}) {
  const now = options.now || new Date().toISOString()
  if (order.status === '已撤回') return { ok: false, message: `复查单 ${order.orderNo} 已撤回`, order, changed: false }
  if (order.status === status) return { ok: true, message: `复查单 ${order.orderNo} 当前已是「${status}」`, order, changed: false }
  const type = status === '复查中' ? 'progress' : status === '已完成' ? 'completed' : 'withdrawn'
  const label = status === '复查中' ? '开始现场复查' : status === '已完成' ? '复查完成' : '撤回复查单'
  const next = { ...order, status, events: [...order.events, { at: now, type, message: options.message ?? `复查单 ${order.orderNo} ${label}`, actor: options.actor, orderNo: order.orderNo, taskNo: order.taskNo }] }
  return { ok: true, message: `复查单 ${order.orderNo} 已流转为「${status}」`, order: next, changed: true }
}

export function buildOrderDetail(order, allOrders = [], taskRows = []) {
  const taskRow = findTaskForOrder(order, taskRows)
  const reports = [...order.observations].sort((a, b) => (a.reportedAt || a.attachedAt).localeCompare(b.reportedAt || b.attachedAt))
  const supplements = reports.filter((link) => link.source === '补报')
  const transition = severityTransitionOf(order)
  const observationCounts = {}
  const duplicated = []
  for (const link of order.observations) {
    const count = findValidOrdersForObservation(allOrders, link.observationId).length
    observationCounts[link.observationId] = count
    if (count !== 1) duplicated.push(link.observationId)
  }
  return {
    order,
    taskRow,
    reports,
    supplements,
    transition,
    handover: supplements.length ? { orderNo: order.orderNo, taskNo: order.taskNo, assignee: order.assignee, supplementCount: supplements.length } : null,
    integrity: { observationCounts, singleDispatch: duplicated.length === 0, duplicatedObservationIds: duplicated },
  }
}

export function nextOrderNo(orders, now = new Date()) {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  const prefix = `RC-${y}${m}${d}-`
  let maxSeq = 0
  for (const order of orders) {
    const match = order.orderNo && order.orderNo.match(/^RC-\d{8}-(\d+)$/)
    if (match) maxSeq = Math.max(maxSeq, Number(match[1]))
  }
  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`
}

/* ---------------- 存储（与 Vue 本地数据层共用 key） ---------------- */

export function readEntries() {
  if (typeof localStorage === 'undefined') return structuredCloneSafe(DESK_SEED)
  const raw = localStorage.getItem(STORAGE_KEY)
  if (!raw) {
    const seed = structuredCloneSafe(DESK_SEED)
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(seed))
    } catch { /* 存储不可用时仅内存运行 */ }
    return seed
  }
  try {
    const parsed = JSON.parse(raw)
    return { ...DESK_SEED, ...parsed }
  } catch {
    return structuredCloneSafe(DESK_SEED)
  }
}

export function writeEntries(entries) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries))
  } catch (error) {
    throw new Error('本机存储写入失败：' + (error?.message || error))
  }
}

export function structuredCloneSafe(value) {
  return JSON.parse(JSON.stringify(value))
}

export function loadOrders(entries) {
  return (entries.recheck || [])
    .map(rowToOrder)
    .sort((a, b) => a.id - b.id)
}

export function orderToRow(order) {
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
    等级变化: transition ? `${transition.fromRecordNo} ${transition.from} → ${transition.toRecordNo} ${transition.to}` : '',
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

export function rowToOrder(row) {
  let observations = []
  let events = []
  try { observations = JSON.parse(String(row['观察明细'] || '[]')) } catch { /* ignore */ }
  try { events = JSON.parse(String(row['流转记录'] || '[]')) } catch { /* ignore */ }
  return {
    id: Number(row.id),
    orderNo: String(row['复查单号'] || row['登记编号'] || `RC-${row.id}`),
    status: ORDER_STATUSES.includes(row.status) ? row.status : String(row['复查状态'] || '待接单'),
    plotKey: String(row['地块键'] ?? ''),
    plotName: String(row['地块'] ?? ''),
    crop: String(row['种植作物'] ?? ''),
    taskId: row['任务行id'] ? Number(row['任务行id']) : undefined,
    taskNo: String(row['任务编号'] ?? '') || undefined,
    assignee: String(row['接单人'] ?? row['负责人'] ?? ''),
    acceptedAt: String(row['接单时间'] ?? '') || undefined,
    createdAt: String(row['创建时间'] ?? ''),
    createdBy: String(row['创建人'] ?? '农技员'),
    observations,
    events,
    remark: String(row['备注说明'] ?? '') || undefined,
  }
}

export function maxId(rows) {
  return Math.max(0, ...(rows || []).map((row) => Number(row.id) || 0))
}

export function nextRecordNo(rows, prefix) {
  let maxSeq = 0
  for (const row of rows || []) {
    const match = String(row['登记编号'] ?? '').match(new RegExp(`^${prefix}-(\\d+)$`))
    if (match) maxSeq = Math.max(maxSeq, Number(match[1]))
  }
  return `${prefix}-${String(maxSeq + 1).padStart(4, '0')}`
}
