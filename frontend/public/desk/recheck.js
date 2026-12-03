/**
 * 手机端病情复查工作台控制器（原生 JS）。
 * 视图与交互与 Vue 版 RecheckView 对齐，业务规则全部来自 recheck-core.js。
 */
import { notify } from "./client.js";
import * as core from "./recheck-core.js";

const USER_KEY = "field-patrol:current-user";
const TABS = [
  ["groups", "地块任务列表"],
  ["orders", "病情复查单"],
  ["tasks", "任务派发"],
  ["report", "上报观察"],
];

let entries = core.readEntries();
let currentUser = localStorage.getItem(USER_KEY) || "林岚";
const userSelect = document.getElementById("current-user");
userSelect.value = currentUser;
userSelect.addEventListener("change", () => {
  currentUser = userSelect.value;
  localStorage.setItem(USER_KEY, currentUser);
});

const ui = {
  tab: "groups",
  selectedOrderId: null,
  modal: null,
  reportContext: null,
  reportPrefill: null,
  onlyUnassigned: false,
  confirmWithdrawId: null,
};

/* ------------------------------ 工具 ------------------------------ */

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch],
  );
}

function sevClass(severity) {
  if (severity === "重度") return "sev-high";
  if (severity === "中度") return "sev-mid";
  if (severity === "轻度") return "sev-low";
  return "sev-unknown";
}

function sevBadge(severity, testid) {
  return `<span class="rc-sev ${sevClass(severity)}"${testid ? ` data-testid="${testid}"` : ""}>${esc(severity || "—")}</span>`;
}

function today() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function formatTime(value) {
  return value ? String(value).replace("T", " ").slice(0, 16) : "—";
}

function state() {
  return {
    pestRows: entries.pest || [],
    plotRows: entries.plot || [],
    taskRows: entries.task_assign || [],
    orders: core.loadOrders(entries),
  };
}

function workbench() {
  return core.buildWorkbench(state());
}

function persist() {
  core.writeEntries(entries);
}

function upsertOrderRow(order) {
  if (!Array.isArray(entries.recheck)) entries.recheck = [];
  const rows = entries.recheck;
  const index = rows.findIndex((row) => Number(row.id) === order.id);
  const row = core.orderToRow(order);
  if (index >= 0) rows[index] = row;
  else rows.push(row);
}

function orderById(id) {
  return core.loadOrders(entries).find((order) => order.id === Number(id));
}

function orderForTask(task) {
  return core.loadOrders(entries).find(
    (order) =>
      order.status !== "已撤回" &&
      (order.taskNo === String(task["登记编号"] ?? "") ||
        (order.taskId !== undefined && Number(order.taskId) === Number(task.id))),
  );
}

/* ------------------------------ 渲染 ------------------------------ */

function renderTabs() {
  const wb = workbench();
  const counts = {
    groups: wb.groups.reduce((sum, g) => sum + g.candidates.length, 0),
    orders: core.loadOrders(entries).length,
    tasks: (entries.task_assign || []).length,
    report: 0,
  };
  document.getElementById("tabs").innerHTML = TABS.map(
    ([key, label]) => `
    <button type="button" class="rc-tab ${ui.tab === key ? "active" : ""}"
      data-act="tab" data-tab="${key}" data-testid="tab-${key}">
      ${label}<span class="rc-tab-badge">${counts[key]}</span>
    </button>`,
  ).join("");
}

function ownerLine(candidate) {
  if (candidate.accepted) {
    return `<span class="rc-owner ok" data-testid="assignee-${candidate.observationId}">✓ 接单人 ${esc(candidate.assignee || "—")} · ${esc(candidate.taskNo || candidate.orderNo)}</span>`;
  }
  if (candidate.assignee) {
    return `<span class="rc-owner pending" data-testid="assignee-pending-${candidate.observationId}">已派发待接单：${esc(candidate.assignee)}（${esc(candidate.taskNo || candidate.orderNo || "未关联单")}）</span>`;
  }
  return `<span class="rc-owner none" data-testid="unassigned-${candidate.observationId}">⚠ 尚无人负责（无接单人）</span>`;
}

function candidateCard(candidate) {
  const actions = candidate.order
    ? `<button class="btn primary rc-btn-sm" type="button" data-act="open-order" data-id="${candidate.order.id}" data-testid="open-order-${candidate.order.id}">打开复查单 ${esc(candidate.order.orderNo)}</button>
       <button class="btn rc-btn-sm" type="button" data-act="redispatch-candidate" data-id="${candidate.observationId}" data-testid="redispatch-${candidate.observationId}">重复派单校验</button>`
    : `<button class="btn primary rc-btn-sm" type="button" data-act="dispatch-candidate" data-id="${candidate.observationId}" data-testid="dispatch-${candidate.observationId}">选中并生成复查单</button>`;
  return `
  <article class="rc-candidate" data-testid="candidate-${candidate.observationId}" data-status="${esc(candidate.status)}" data-severity="${esc(candidate.severity)}">
    <div class="rc-cand-head">
      ${sevBadge(candidate.severity, `severity-${candidate.observationId}`)}
      <strong class="rc-pest">${esc(candidate.pestType || "未命名病虫害")}</strong>
      <span class="rc-source ${candidate.source === "补报" ? "supp" : ""}" data-testid="source-${candidate.observationId}">${candidate.source}</span>
    </div>
    <dl class="rc-cand-meta">
      <div><dt>记录编号</dt><dd>${esc(candidate.recordNo)}</dd></div>
      <div><dt>样点</dt><dd>${esc(candidate.samplePoint)}</dd></div>
      <div><dt>发现日期</dt><dd>${esc(candidate.reportedAt || "—")}</dd></div>
      <div><dt>上报人</dt><dd>${esc(candidate.reporter || "未填写")}</dd></div>
      <div><dt>记录状态</dt><dd>${esc(candidate.status)}</dd></div>
    </dl>
    <div class="rc-cand-owner">${ownerLine(candidate)}</div>
    <div class="rc-cand-actions">${actions}</div>
  </article>`;
}

function renderGroupsView() {
  const wb = workbench();
  let groups = wb.groups;
  if (ui.onlyUnassigned) {
    groups = groups
      .map((g) => ({ ...g, candidates: g.candidates.filter((c) => c.unassigned) }))
      .filter((g) => g.candidates.length > 0);
  }
  const banner = wb.noOwnerCandidates.length
    ? `<div class="rc-unassigned-banner" data-testid="unassigned-banner">
         <strong>⚠ 进入工作台核对：有 ${wb.noOwnerCandidates.length} 笔观察尚无人负责</strong>
         <span>${wb.noOwnerCandidates.map((c) => `${esc(c.recordNo)}（${esc(c.plot.plotName)}·${esc(c.samplePoint)}）`).join("；")}</span>
         <button class="btn primary rc-btn-sm" type="button" data-act="toggle-unassigned" data-testid="toggle-unassigned">${ui.onlyUnassigned ? "显示全部样点" : "只看无人负责"}</button>
       </div>`
    : "";
  const groupHtml = groups
    .map(
      (group) => `
    <section class="rc-group" data-testid="plot-group-${esc(group.plotName)}" data-plot-key="${esc(group.plotKey)}">
      <header class="rc-group-head">
        <div>
          <h3>${esc(group.plotName)} <span class="rc-crop">作物：${esc(group.crop)}</span></h3>
          <p class="rc-group-meta">${group.candidates.length} 个样点 · 最高等级 ${sevBadge(group.latestSeverity)}
            ${group.unassignedCount ? `<span class="rc-inline-warn">${group.unassignedCount} 笔待接单</span>` : ""}
          </p>
        </div>
        <button class="btn primary rc-btn-sm" type="button" data-act="group-dispatch" data-plot="${esc(group.plotName)}" data-crop="${esc(group.crop)}" data-testid="group-dispatch-${esc(group.plotName)}">整组生成复查单</button>
      </header>
      ${group.candidates.map(candidateCard).join("")}
    </section>`,
    )
    .join("");
  return `${banner}
    ${ui.onlyUnassigned ? '<p class="rc-filter-note">已筛选：只显示尚未接单负责的样点。</p>' : ""}
    ${groupHtml || '<p class="empty-state">没有符合条件的待复看样点。</p>'}`;
}

function renderOrdersView() {
  const orders = core.loadOrders(entries).sort((a, b) => core.severityRank(core.latestSeverityOf(b)) - core.severityRank(core.latestSeverityOf(a)));
  return orders
    .map(
      (order) => `
    <article class="rc-order-card" data-testid="order-card-${order.id}" data-status="${esc(order.status)}">
      <header>
        <div><strong>${esc(order.orderNo)}</strong> <span class="rc-status-pill st-${esc(order.status)}">${esc(order.status)}</span></div>
        <button class="btn primary rc-btn-sm" type="button" data-act="open-order" data-id="${order.id}" data-testid="open-order-list-${order.id}">打开复查单</button>
      </header>
      <dl class="rc-order-meta">
        <div><dt>地块作物</dt><dd>${esc(order.plotName)} · ${esc(order.crop)}</dd></div>
        <div><dt>任务派发</dt><dd>${esc(order.taskNo || "未关联")}${order.taskContent ? `（${esc(order.taskContent)}）` : ""}</dd></div>
        <div><dt>接单人</dt><dd>${esc(order.assignee || "待接单")}</dd></div>
        <div><dt>观察笔数</dt><dd>${order.observations.length}（补报 ${order.observations.filter((l) => l.source === "补报").length}）</dd></div>
        <div><dt>当前最高等级</dt><dd>${sevBadge(core.latestSeverityOf(order))}</dd></div>
      </dl>
    </article>`,
    )
    .join("") || '<p class="empty-state">还没有病情复查单，从地块任务列表选中样点生成。</p>';
}

function renderTasksView() {
  const tasks = entries.task_assign || [];
  return `<p class="rc-filter-note">接单人可从任务派发直接打开对应病情复查单，核对原报与补报归属。</p>` +
    tasks
      .map((task) => {
        const linked = orderForTask(task);
        const action = linked
          ? `<button class="btn primary rc-btn-sm" type="button" data-act="open-order" data-id="${linked.id}" data-testid="task-open-order-${task.id}">打开病情复查单 ${esc(linked.orderNo)}</button>`
          : `<button class="btn rc-btn-sm" type="button" data-act="task-dispatch" data-id="${task.id}" data-testid="task-dispatch-${task.id}">从该任务生成复查单</button>`;
        return `
        <article class="rc-task-card" data-testid="task-card-${task.id}">
          <header>
            <strong>${esc(task["登记编号"])}</strong>
            <span class="rc-status-pill ${task.status === "已确认" ? "st-已接单" : "st-待接单"}">${esc(task.status)} · ${esc(task["完成状态"] || "未填写")}</span>
          </header>
          <p class="rc-task-content">${esc(task["任务内容"])}</p>
          <dl class="rc-order-meta">
            <div><dt>执行人员</dt><dd>${esc(task["执行人员"] || "未指派")}</dd></div>
            <div><dt>截止日期</dt><dd>${esc(task["截止日期"] || "—")}</dd></div>
            <div><dt>负责人</dt><dd>${esc(task["负责人"] || "—")}</dd></div>
          </dl>
          <div class="rc-cand-actions">${action}</div>
        </article>`;
      })
      .join("");
}

function renderReportView() {
  const pre = ui.reportPrefill || {};
  const plotOptions = (entries.plot || [])
    .map((p) => `<option value="${esc(p["地块名称"] || p["地块编号"])}">${esc(p["地块编号"])}</option>`)
    .join("");
  const cropSet = new Set(["水稻", "小麦", "玉米", "大豆"]);
  for (const p of entries.plot || []) {
    const crop = core.normalizeCrop(p["种植作物"]);
    if (crop) cropSet.add(crop);
  }
  const cropOptions = [...cropSet].map((c) => `<option value="${esc(c)}"></option>`).join("");
  const pestOptions = ["斑点病", "稻纵卷叶螟", "稻飞虱", "纹枯病", "稻瘟病", "小斑病", "螟虫", "蚜虫", "锈病", "白粉病"]
    .map((n) => `<option value="${n}"></option>`)
    .join("");
  const context = ui.reportContext
    ? `<div class="rc-supp-context" data-testid="supplement-context">补报模式：本次观察将交接并入复查单 <strong>${esc(ui.reportContext.orderNo)}</strong>（任务 ${esc(ui.reportContext.taskNo || "—")}，${esc(ui.reportContext.plotName)}·${esc(ui.reportContext.crop)}）</div>`
    : "";
  return `
  <form class="rc-report-form" data-form="report" data-testid="report-form">
    ${context}
    <div class="rc-form-grid">
      <label><span>上报人（接单人）</span>
        <input data-testid="report-reporter" value="${esc(pre.reporter || currentUser)}" placeholder="例如：林岚" /></label>
      <label><span>地块 *</span>
        <input data-testid="report-plot" list="rc-plot-options-desk" required placeholder="选择或输入地块名称，如：东垄" value="${esc(pre.plot || "")}" />
        <datalist id="rc-plot-options-desk">${plotOptions}</datalist></label>
      <label><span>作物 *</span>
        <input data-testid="report-crop" list="rc-crop-options-desk" required placeholder="如：水稻 / 水稻-南粳46" value="${esc(pre.crop || "")}" />
        <datalist id="rc-crop-options-desk">${cropOptions}</datalist></label>
      <label><span>样点名称</span>
        <input data-testid="report-sample" placeholder="如：东垄-3号样点" value="${esc(pre.samplePoint || "")}" /></label>
      <label><span>病虫种类 *</span>
        <input data-testid="report-pest-type" list="rc-pest-options-desk" required placeholder="如：斑点病" value="${esc(pre.pestType || "")}" />
        <datalist id="rc-pest-options-desk">${pestOptions}</datalist></label>
      <label><span>发生等级 *</span>
        <select data-testid="report-severity" required>
          <option value="" ${pre.severity ? "" : "selected"} disabled>请选择等级</option>
          ${["轻度", "中度", "重度"].map((s) => `<option value="${s}" ${pre.severity === s ? "selected" : ""}>${s}</option>`).join("")}
        </select></label>
      <label><span>发现日期</span>
        <input type="date" data-testid="report-date" value="${esc(pre.foundDate || today())}" /></label>
      <label><span>危害部位</span>
        <input data-testid="report-part" placeholder="如：叶片" value="${esc(pre.part || "")}" /></label>
      <label class="rc-field-full"><span>观察备注</span>
        <textarea rows="3" data-testid="report-note" placeholder="记录等级变化、现场情况；补报中度→重度时请写明">${esc(pre.note || "")}</textarea></label>
    </div>
    <div class="rc-form-actions">
      <button class="btn primary" type="submit" data-testid="submit-report">提交观察上报</button>
      <button class="btn secondary" type="button" data-act="clear-report-context" data-testid="report-clear-context">取消补报关联</button>
    </div>
    <p class="rc-form-hint">提交后系统按「同一地块 + 同一作物」自动交接：若该组已有接单人出发的有效复查单，这笔观察会作为补报并入原单，并记录接手任务；不会重复派单。</p>
  </form>`;
}

function renderView() {
  const view = document.getElementById("view");
  if (ui.tab === "groups") view.innerHTML = renderGroupsView();
  else if (ui.tab === "orders") view.innerHTML = renderOrdersView();
  else if (ui.tab === "tasks") view.innerHTML = renderTasksView();
  else view.innerHTML = renderReportView();
}

function renderDetail() {
  const root = document.getElementById("detail-root");
  if (ui.selectedOrderId === null) {
    root.innerHTML = "";
    return;
  }
  const order = orderById(ui.selectedOrderId);
  if (!order) {
    ui.selectedOrderId = null;
    root.innerHTML = "";
    return;
  }
  const orders = core.loadOrders(entries);
  const detail = core.buildOrderDetail(order, orders, entries.task_assign || []);
  const confirmWithdraw = ui.confirmWithdrawId === order.id;
  root.innerHTML = `
  <div class="rc-drawer-backdrop" data-testid="order-detail-backdrop">
    <aside class="rc-drawer" role="dialog" aria-label="病情复查单详情" data-testid="order-detail">
      <header class="rc-drawer-head">
        <div>
          <h3 data-testid="detail-order-no">${esc(order.orderNo)}</h3>
          <span class="rc-status-pill st-${esc(order.status)}" data-testid="detail-status">${esc(order.status)}</span>
        </div>
        <button class="rc-drawer-close" type="button" aria-label="关闭复查单" data-act="close-order" data-testid="close-order">×</button>
      </header>
      <div class="rc-drawer-body">
        <section class="rc-detail-scope">
          <p><strong>地块：</strong>${esc(order.plotName)}　<strong>作物：</strong>${esc(order.crop)}</p>
          <p><strong>任务派发：</strong><span data-testid="detail-task-no">${esc(order.taskNo || "未关联")}</span>${order.taskContent ? `（${esc(order.taskContent)}）` : ""}</p>
          <p><strong>接单人：</strong><span data-testid="detail-assignee">${esc(order.assignee || "待接单")}</span>${order.acceptedAt ? `　接单时间：${formatTime(order.acceptedAt)}` : ""}</p>
        </section>
        ${
          detail.transition
            ? `<section class="rc-transition" data-testid="severity-transition">
                 ${sevBadge(detail.transition.from)}
                 <span class="rc-arrow">${esc(detail.transition.fromRecordNo)} →</span>
                 ${sevBadge(detail.transition.to)}
                 <strong>${esc(detail.transition.from)}升级为${esc(detail.transition.to)}</strong>
                 <small>补报时间：${esc(detail.transition.at)}</small>
               </section>`
            : ""
        }
        <section>
          <h4>每次上报来源与补报归属</h4>
          <div class="rc-report-trace" data-testid="report-trace">
            ${detail.reports
              .map(
                (report) => `
              <article class="rc-trace-item ${report.source === "补报" ? "supplement" : ""}" data-testid="report-${esc(report.recordNo)}">
                <header>
                  <span class="rc-source ${report.source === "补报" ? "supp" : ""}" data-testid="trace-source-${esc(report.recordNo)}">${report.source}</span>
                  <strong>${esc(report.recordNo)}</strong>
                  ${sevBadge(report.severity)}
                  <span>${esc(report.pestType)}</span>
                </header>
                <dl class="rc-order-meta">
                  <div><dt>样点</dt><dd>${esc(report.samplePoint)}</dd></div>
                  <div><dt>上报时间</dt><dd>${esc(report.reportedAt)}</dd></div>
                  <div><dt>上报人</dt><dd>${esc(report.reporter || "—")}</dd></div>
                  <div><dt>来源</dt><dd>${report.source === "原报" ? "病虫害记录首次上报" : "接单出发后的等级补报"}</dd></div>
                </dl>
                ${
                  report.source === "补报"
                    ? `<div class="rc-handover" data-testid="handover-${esc(report.recordNo)}">
                         <strong>补报归属 / 交接：</strong>本笔补报由任务
                         <code data-testid="handover-task">${esc(report.handoverTaskNo || order.taskNo || "—")}</code>
                         对应的复查单 <code data-testid="handover-order">${esc(report.handoverOrderNo || order.orderNo)}</code>
                         接手，接单人 <strong data-testid="handover-assignee">${esc(report.handoverAssignee || order.assignee || "待指派")}</strong>
                         ；补报指向原观察 #${esc(report.supplementOf)}。
                       </div>`
                    : ""
                }
              </article>`,
              )
              .join("")}
          </div>
        </section>
        <section class="rc-integrity" data-testid="dispatch-integrity">
          ${
            detail.integrity.singleDispatch
              ? `✓ 派单核对：本单 ${order.observations.length} 笔观察每份都只关联 1 张有效复查单，补报交接未触发两次有效派单。`
              : `✗ 派单异常：观察 ${detail.integrity.duplicatedObservationIds.join("、")} 关联了多张有效复查单，请处理。`
          }
        </section>
        <section>
          <h4>流转记录</h4>
          <ol class="rc-timeline" data-testid="order-timeline">
            ${order.events.map((event, index) => `<li data-testid="event-${index}"><time>${formatTime(event.at)}</time><span>${esc(event.message)}</span></li>`).join("")}
          </ol>
        </section>
      </div>
      <footer class="rc-drawer-foot">
        ${order.status === "待接单" ? `<button class="btn primary" type="button" data-act="accept-order" data-id="${order.id}" data-testid="accept-order-${order.id}">接单（${esc(order.assignee || currentUser)}）</button>` : ""}
        ${order.status === "已接单" ? `<button class="btn primary" type="button" data-act="advance" data-id="${order.id}" data-status="复查中" data-testid="start-progress-${order.id}">开始现场复查</button>` : ""}
        ${order.status === "复查中" ? `<button class="btn primary" type="button" data-act="advance" data-id="${order.id}" data-status="已完成" data-testid="complete-order-${order.id}">完成复查</button>` : ""}
        <button class="btn" type="button" data-act="supplement-report" data-id="${order.id}" data-testid="report-supplement-${order.id}">补报等级变化</button>
        <button class="btn" type="button" data-act="associate-check" data-id="${order.id}" data-testid="associate-check-${order.id}">重复关联校验</button>
        ${order.status !== "已撤回" && !confirmWithdraw ? `<button class="btn rc-danger" type="button" data-act="withdraw" data-id="${order.id}" data-testid="withdraw-order-${order.id}">撤回复查单</button>` : ""}
        ${
          confirmWithdraw
            ? `<button class="btn rc-danger-solid" type="button" data-act="confirm-withdraw" data-id="${order.id}" data-testid="confirm-withdraw">确认撤回</button>
               <button class="btn" type="button" data-act="cancel-withdraw">取消</button>`
            : ""
        }
      </footer>
    </aside>
  </div>`;
}

function renderModal() {
  const root = document.getElementById("modal-root");
  const modal = ui.modal;
  if (!modal) {
    root.innerHTML = "";
    return;
  }
  const taskOptions = (entries.task_assign || [])
    .map(
      (task) =>
        `<option value="${task.id}" ${String(task.id) === String(modal.taskId) ? "selected" : ""}>${esc(task["登记编号"])}｜${esc(task["任务内容"])}｜执行：${esc(task["执行人员"] || "未指派")}</option>`,
    )
    .join("");
  root.innerHTML = `
  <div class="modal-backdrop rc-modal-backdrop" data-testid="dispatch-modal">
    <form class="modal rc-modal" data-form="dispatch">
      <h3>${modal.mode === "associate" ? "关联观察到复查单" : "从任务派发生成病情复查单"}</h3>
      <p class="rc-modal-scope">作用域：<strong id="modal-scope-text">${esc(modalScopeText())}</strong><span id="modal-scope-mixed" class="rc-error-text" ${modalScopeMixed() ? "" : "hidden"}>⚠ 所选观察跨地块/作物，提交将被拒绝</span></p>
      <div class="rc-modal-obs">
        <span class="rc-modal-label">纳入本笔复查单的观察（勾选同组样点可合并）</span>
        ${modal.groupCandidates
          .map(
            (candidate) => `
          <label class="rc-check-row" data-testid="modal-obs-${candidate.observationId}">
            <input type="checkbox" data-obs-id="${candidate.observationId}" ${modal.selectedIds.includes(candidate.observationId) ? "checked" : ""} />
            ${sevBadge(candidate.severity)}
            <span>${esc(candidate.recordNo)} · ${esc(candidate.plot.plotName)}·${esc(candidate.plot.crop)} · ${esc(candidate.pestType)}</span>
            ${candidate.orderNo ? `<span class="rc-already">已在 ${esc(candidate.orderNo)}</span>` : ""}
          </label>`,
          )
          .join("")}
      </div>
      ${
        modal.mode === "create"
          ? `<label class="create-field"><span>关联任务派发</span>
               <select data-testid="modal-task-select"><option value="">不关联已有任务（直接建单）</option>${taskOptions}</select></label>
             <label class="create-field"><span>接单人（留空则取任务执行人员）</span>
               <input data-testid="modal-assignee" placeholder="如：林岚" value="${esc(modal.assignee || "")}" /></label>
             <label class="create-field"><span>操作人</span>
               <input data-testid="modal-actor" value="${esc(modal.actor || currentUser)}" /></label>`
          : ""
      }
      <div class="page-actions">
        <button class="btn" type="button" data-act="close-modal" data-testid="modal-cancel">取消</button>
        <button class="btn primary" type="submit" data-testid="confirm-dispatch">${modal.mode === "associate" ? "确认关联（幂等）" : "生成复查单"}</button>
      </div>
    </form>
  </div>`;
}

function modalScopeSelected() {
  if (!ui.modal) return [];
  return ui.modal.groupCandidates.filter((c) => ui.modal.selectedIds.includes(c.observationId));
}
function modalScopeText() {
  const selected = modalScopeSelected();
  if (!selected.length) return "未选择观察";
  const first = selected[0].plot;
  const mixed = selected.some((c) => c.plot.plotKey !== first.plotKey || c.plot.crop !== first.crop);
  return mixed ? "跨地块/作物（不可合并）" : `${first.plotName} · ${first.crop}`;
}
function modalScopeMixed() {
  const selected = modalScopeSelected();
  if (selected.length < 2) return false;
  const first = selected[0].plot;
  return selected.some((c) => c.plot.plotKey !== first.plotKey || c.plot.crop !== first.crop);
}

function renderAll() {
  renderTabs();
  renderView();
  renderDetail();
  renderModal();
}

/* ------------------------------ 动作 ------------------------------ */

function openCandidateDispatch(id) {
  const wb = workbench();
  const candidate = wb.candidates.find((c) => c.observationId === id);
  if (!candidate) return notify("未找到该观察", true);
  const group = wb.groups.find((g) => g.plotKey === candidate.plot.plotKey && g.crop === candidate.plot.crop);
  const matchingTask = (entries.task_assign || []).find(
    (task) => core.text(task["任务内容"]).includes(candidate.recordNo) || core.text(task["任务内容"]).includes(candidate.plot.plotName),
  );
  ui.modal = {
    mode: "create",
    groupCandidates: group ? group.candidates : [candidate],
    selectedIds: [id],
    taskId: matchingTask ? String(matchingTask.id) : "",
    assignee: matchingTask ? core.text(matchingTask["执行人员"]) : candidate.assignee,
    actor: currentUser,
  };
  renderModal();
}

function openGroupDispatch(plotName, crop) {
  const group = workbench().groups.find((g) => g.plotName === plotName && g.crop === crop);
  if (!group) return;
  ui.modal = {
    mode: "create",
    groupCandidates: [...group.candidates].sort(core.compareCandidates),
    selectedIds: group.candidates.map((c) => c.observationId),
    taskId: "",
    assignee: "",
    actor: currentUser,
  };
  renderModal();
}

function openTaskDispatch(taskId) {
  const task = (entries.task_assign || []).find((t) => Number(t.id) === Number(taskId));
  if (!task) return;
  const content = core.text(task["任务内容"]);
  const matched = workbench().candidates.find((c) => content.includes(c.recordNo) || content.includes(c.plot.plotName));
  const group = matched
    ? workbench().groups.find((g) => g.plotKey === matched.plot.plotKey && g.crop === matched.plot.crop)
    : null;
  ui.modal = {
    mode: "create",
    groupCandidates: group ? [...group.candidates].sort(core.compareCandidates) : workbench().candidates,
    selectedIds: matched ? [matched.observationId] : [],
    taskId: String(task.id),
    assignee: core.text(task["执行人员"]),
    actor: currentUser,
  };
  renderModal();
}

function applyDispatchPlan(plan, form) {
  if (!plan.ok || !plan.order) {
    notify(plan.message, true);
    return false;
  }
  let order = plan.order;
  if (plan.created) {
    const id = core.maxId(entries.recheck || []) + 1;
    order = { ...order, id, orderNo: core.nextOrderNo(core.loadOrders(entries)) };
    if (!Array.isArray(entries.recheck)) entries.recheck = [];
    entries.recheck.push(core.orderToRow(order));
  } else if (plan.code === "MERGED") {
    upsertOrderRow(order);
  }
  persist();
  ui.modal = null;
  renderAll();
  notify(plan.message);
  ui.selectedOrderId = order.id;
  renderDetail();
  return true;
}

function submitDispatch(form) {
  const modal = ui.modal;
  if (!modal) return;
  if (!modal.selectedIds.length) return notify("请至少勾选一笔观察", true);
  const taskSelect = form.querySelector('[data-testid="modal-task-select"]');
  const assigneeInput = form.querySelector('[data-testid="modal-assignee"]');
  const actorInput = form.querySelector('[data-testid="modal-actor"]');
  const taskId = taskSelect ? taskSelect.value : "";
  const assignee = assigneeInput ? assigneeInput.value.trim() : "";
  const actor = actorInput ? actorInput.value.trim() || currentUser : currentUser;
  const now = new Date().toISOString();
  let plan;
  if (modal.mode === "associate" && modal.targetOrderId !== undefined) {
    plan = core.planDispatch(state(), { observationIds: modal.selectedIds, targetOrderId: modal.targetOrderId, actor, now });
  } else {
    plan = core.planDispatch(state(), {
      observationIds: modal.selectedIds,
      taskId: taskId ? Number(taskId) : undefined,
      assignee: assignee || undefined,
      actor,
      now,
    });
  }
  applyDispatchPlan(plan, form);
}

function doAccept(id) {
  const order = orderById(id);
  if (!order) return notify("未找到复查单", true);
  const result = core.acceptOrder(order, { assignee: order.assignee || currentUser, actor: currentUser });
  if (!result.ok) return notify(result.message, true);
  if (result.changed) {
    upsertOrderRow(result.order);
    const taskRows = entries.task_assign || [];
    const index = taskRows.findIndex(
      (task) =>
        (result.order.taskId !== undefined && Number(task.id) === Number(result.order.taskId)) ||
        (result.order.taskNo && core.text(task["登记编号"]) === result.order.taskNo),
    );
    if (index >= 0) {
      const task = taskRows[index];
      taskRows[index] = {
        ...task,
        status: "已确认",
        pending: false,
        "完成状态": core.text(task["完成状态"]) === "未开始" ? "进行中" : core.text(task["完成状态"] || "进行中"),
        执行人员: result.order.assignee || core.text(task["执行人员"]),
      };
    }
    persist();
  }
  renderAll();
  notify(result.message);
}

function doAdvance(id, status) {
  const order = orderById(id);
  if (!order) return notify("未找到复查单", true);
  const result = core.advanceOrder(order, status, { actor: currentUser });
  if (!result.ok) return notify(result.message, true);
  if (result.changed) {
    upsertOrderRow(result.order);
    persist();
  }
  ui.confirmWithdrawId = null;
  renderAll();
  notify(result.message);
}

function doAssociateCheck(id) {
  const order = orderById(id);
  if (!order) return;
  const ids = order.observations.map((link) => link.observationId);
  const plan = core.planDispatch(state(), { observationIds: ids, targetOrderId: id, actor: currentUser });
  if (!plan.ok) return notify(plan.message, true);
  if (plan.code === "MERGED" && plan.order) upsertOrderRow(plan.order);
  persist();
  renderAll();
  notify(plan.message);
}

function startSupplement(id) {
  const order = orderById(id);
  if (!order) return;
  const original = order.observations.find((link) => link.source === "原报") || order.observations[0];
  ui.reportContext = {
    orderId: order.id,
    orderNo: order.orderNo,
    taskNo: order.taskNo,
    plotName: order.plotName,
    crop: order.crop,
    kind: "补报",
    supplementOfId: original?.observationId,
  };
  ui.reportPrefill = {
    reporter: currentUser,
    plot: order.plotName,
    crop: order.crop,
    samplePoint: original?.samplePoint ?? order.observations[0]?.samplePoint ?? "",
    pestType: original?.pestType ?? "",
    severity: "",
    foundDate: today(),
    part: "",
    note: "",
  };
  ui.tab = "report";
  renderAll();
  notify(`已进入补报模式：提交的同地块同作物观察将交接给 ${order.orderNo}（任务 ${order.taskNo ?? "—"}）`);
}

function submitReport(form) {
  const value = (testid) => form.querySelector(`[data-testid="${testid}"]`)?.value?.trim() ?? "";
  const reporter = value("report-reporter") || currentUser;
  const plot = value("report-plot");
  const crop = value("report-crop");
  const samplePoint = value("report-sample");
  const pestType = value("report-pest-type");
  const severity = value("report-severity");
  const foundDate = value("report-date") || today();
  const part = value("report-part");
  const note = form.querySelector('[data-testid="report-note"]')?.value ?? "";
  if (!plot || !crop || !pestType || !severity) return notify("请完整填写地块、作物、病虫种类和发生等级", true);
  if (!["轻度", "中度", "重度"].includes(severity)) return notify("发生等级需为：轻度、中度、重度", true);

  const pestRows = entries.pest || (entries.pest = []);
  const id = core.maxId(pestRows) + 1;
  const recordNo = core.nextRecordNo(pestRows, "PEST");
  const nowIso = new Date().toISOString();
  const row = {
    id,
    status: "已确认",
    pending: false,
    abnormal: false,
    发现日期: foundDate,
    病虫种类: pestType,
    发生程度: severity,
    危害部位: part,
    地块: plot,
    种植作物: crop,
    样点: samplePoint,
    登记编号: recordNo,
    负责人: reporter,
    生效版本: "v1.0",
    观察来源: ui.reportContext?.kind === "补报" ? "补报" : "原报",
    ...(ui.reportContext?.supplementOfId ? { 补报原记录: String(ui.reportContext.supplementOfId) } : {}),
    上报时间: nowIso,
    备注说明: note.trim(),
  };
  pestRows.push(row);

  const handover = core.handoverSupplement(state(), row, {
    now: nowIso,
    actor: reporter,
    supplementOfId: ui.reportContext?.supplementOfId,
  });
  let attachedOrderId = null;
  if (handover.attached && handover.order) {
    upsertOrderRow(handover.order);
    attachedOrderId = handover.order.id;
    const index = pestRows.findIndex((item) => Number(item.id) === id);
    if (index >= 0) {
      pestRows[index] = {
        ...pestRows[index],
        观察来源: "补报",
        补报归属任务: handover.link?.handoverTaskNo || "",
        补报归属复查单: handover.link?.handoverOrderNo || handover.order.orderNo,
      };
    }
  }
  persist();
  ui.reportContext = null;
  ui.reportPrefill = null;
  renderAll();
  notify(`${recordNo} 已上报（${severity}）。${handover.message}`);
  if (attachedOrderId !== null) {
    ui.selectedOrderId = attachedOrderId;
    ui.confirmWithdrawId = null;
    renderDetail();
  }
}

/* ------------------------------ 事件委托 ------------------------------ */

document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-act]");
  if (!button) return;
  const act = button.dataset.act;
  try {
    switch (act) {
      case "tab":
        ui.tab = button.dataset.tab;
        renderAll();
        break;
      case "toggle-unassigned":
        ui.onlyUnassigned = !ui.onlyUnassigned;
        renderView();
        renderTabs();
        break;
      case "close-order":
        ui.selectedOrderId = null;
        ui.confirmWithdrawId = null;
        renderDetail();
        break;
      case "close-modal":
        ui.modal = null;
        renderModal();
        break;
      case "clear-report-context":
        ui.reportContext = null;
        ui.reportPrefill = null;
        renderView();
        break;
      case "dispatch-candidate":
        openCandidateDispatch(Number(button.dataset.id));
        break;
      case "group-dispatch":
        openGroupDispatch(button.dataset.plot, button.dataset.crop);
        break;
      case "task-dispatch":
        openTaskDispatch(Number(button.dataset.id));
        break;
      case "open-order":
        ui.selectedOrderId = Number(button.dataset.id);
        ui.confirmWithdrawId = null;
        renderDetail();
        break;
      case "redispatch-candidate": {
        const candidateId = Number(button.dataset.id);
        const plan = core.planDispatch(state(), { observationIds: [candidateId], actor: currentUser });
        applyDispatchPlan(plan);
        break;
      }
      case "accept-order":
        doAccept(Number(button.dataset.id));
        break;
      case "advance":
        doAdvance(Number(button.dataset.id), button.dataset.status);
        break;
      case "withdraw":
        ui.confirmWithdrawId = Number(button.dataset.id);
        renderDetail();
        break;
      case "confirm-withdraw":
        doAdvance(Number(button.dataset.id), "已撤回");
        break;
      case "cancel-withdraw":
        ui.confirmWithdrawId = null;
        renderDetail();
        break;
      case "supplement-report":
        startSupplement(Number(button.dataset.id));
        break;
      case "associate-check":
        doAssociateCheck(Number(button.dataset.id));
        break;
      default:
        break;
    }
  } catch (error) {
    notify(error instanceof Error ? error.message : "操作失败", true);
  }
});

document.addEventListener("submit", (event) => {
  const form = event.target.closest("form[data-form]");
  if (!form) return;
  event.preventDefault();
  if (form.dataset.form === "report") submitReport(form);
  else if (form.dataset.form === "dispatch") submitDispatch(form);
});

document.addEventListener("change", (event) => {
  const checkbox = event.target.closest('input[data-obs-id]');
  if (checkbox && ui.modal) {
    const id = Number(checkbox.dataset.obsId);
    if (checkbox.checked) {
      if (!ui.modal.selectedIds.includes(id)) ui.modal.selectedIds.push(id);
    } else {
      ui.modal.selectedIds = ui.modal.selectedIds.filter((item) => item !== id);
    }
    const scopeText = document.getElementById("modal-scope-text");
    const mixed = document.getElementById("modal-scope-mixed");
    if (scopeText) scopeText.textContent = modalScopeText();
    if (mixed) mixed.hidden = !modalScopeMixed();
  }
});

renderAll();

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {
    /* 离线启动未就绪时不影响在线使用 */
  });
}
