<template>
  <section class="rc-page" data-testid="recheck-workbench" data-module="recheck">
    <header class="rc-head">
      <div>
        <h2>病情复查工作台</h2>
        <p class="rc-desc">
          从已登记病虫害记录中找出待复看样点，按地块与作物归组，按等级和接单人排列；选中样点后从任务派发生成复查单，同地块同作物的补报并入同一笔单交接。
        </p>
      </div>
      <div class="rc-head-actions">
        <label class="rc-user">
          <span>当前手机用户</span>
          <select v-model="currentUser" data-testid="current-user" @change="saveCurrentUser">
            <option v-for="name in userOptions" :key="name" :value="name">{{ name }}</option>
          </select>
        </label>
        <a class="btn" data-testid="open-desk" href="/desk/recheck.html">手机端复查页</a>
        <button class="btn" data-testid="refresh" type="button" @click="reload">刷新</button>
      </div>
    </header>

    <div v-if="message" class="rc-message" :class="message.ok ? 'ok' : 'error'" data-testid="recheck-message" role="status">
      {{ message.text }}
      <button class="rc-message-close" type="button" aria-label="关闭提示" @click="message = null">×</button>
    </div>

    <div v-if="workbench" class="rc-stats">
      <article class="rc-stat" data-testid="stat-candidates">
        <span>待复看样点</span><strong>{{ workbench.total }}</strong>
      </article>
      <article class="rc-stat">
        <span>地块·作物组</span><strong>{{ workbench.groups.length }}</strong>
      </article>
      <article class="rc-stat rc-stat-warn" data-testid="stat-unassigned">
        <span>尚无人接单</span><strong>{{ workbench.unassignedCandidates.length }}</strong>
      </article>
      <article class="rc-stat">
        <span>有效复查单</span><strong>{{ orders.filter((o) => o.status !== '已撤回').length }}</strong>
      </article>
      <article class="rc-stat rc-stat-muted">
        <span>已撤回排除</span><strong>{{ workbench.withdrawnRows.length }}</strong>
      </article>
    </div>

    <div v-if="workbench && workbench.noOwnerCandidates.length" class="rc-unassigned-banner" data-testid="unassigned-banner">
      <strong>⚠ 进入工作台核对：有 {{ workbench.noOwnerCandidates.length }} 笔观察尚无人负责</strong>
      <span>{{ workbench.noOwnerCandidates.map((c) => `${c.recordNo}（${c.plot.plotName}·${c.samplePoint}）`).join('；') }}</span>
      <button class="btn primary" type="button" :class="{ active: onlyUnassigned }" data-testid="toggle-unassigned" @click="onlyUnassigned = !onlyUnassigned">
        {{ onlyUnassigned ? '显示全部样点' : '只看无人负责' }}
      </button>
    </div>

    <nav class="rc-tabs" aria-label="病情复查视图">
      <button type="button" :class="{ active: tab === 'groups' }" data-testid="tab-groups" @click="tab = 'groups'">
        地块任务列表<span class="rc-tab-badge">{{ visibleGroups.reduce((n, g) => n + g.candidates.length, 0) }}</span>
      </button>
      <button type="button" :class="{ active: tab === 'orders' }" data-testid="tab-orders" @click="tab = 'orders'">
        病情复查单<span class="rc-tab-badge">{{ orders.length }}</span>
      </button>
      <button type="button" :class="{ active: tab === 'tasks' }" data-testid="tab-tasks" @click="tab = 'tasks'">
        任务派发<span class="rc-tab-badge">{{ taskRows.length }}</span>
      </button>
      <button type="button" :class="{ active: tab === 'report' }" data-testid="tab-report" @click="openReportTab()">
        上报观察
      </button>
    </nav>

    <!-- 地块分组任务列表 -->
    <section v-if="tab === 'groups'" class="rc-groups" data-testid="groups-tab">
      <p v-if="onlyUnassigned" class="rc-filter-note">已筛选：只显示尚未接单负责的样点（同组其他样点仍可在复查单中核对）。</p>
      <div v-for="group in visibleGroups" :key="group.plotKey + group.crop" class="rc-group" :data-testid="`plot-group-${group.plotName}`" :data-plot-key="group.plotKey">
        <header class="rc-group-head">
          <div>
            <h3>
              {{ group.plotName }}
              <span class="rc-crop">作物：{{ group.crop }}</span>
            </h3>
            <p class="rc-group-meta">
              {{ group.candidates.length }} 个样点 · 最高等级
              <span class="rc-sev" :class="sevClass(group.latestSeverity)">{{ group.latestSeverity || '—' }}</span>
              <span v-if="group.unassignedCount" class="rc-inline-warn">{{ group.unassignedCount }} 笔待接单</span>
            </p>
          </div>
          <button class="btn primary" type="button" :data-testid="`group-dispatch-${group.plotName}`" @click="openGroupDispatch(group)">
            整组生成复查单
          </button>
        </header>

        <article
          v-for="candidate in group.candidates"
          :key="candidate.observationId"
          class="rc-candidate"
          :data-testid="`candidate-${candidate.observationId}`"
          :data-status="candidate.status"
          :data-severity="String(candidate.severity)"
        >
          <div class="rc-cand-head">
            <span class="rc-sev" :class="sevClass(candidate.severity)" :data-testid="`severity-${candidate.observationId}`">{{ candidate.severity }}</span>
            <strong class="rc-pest">{{ candidate.pestType || '未命名病虫害' }}</strong>
            <span class="rc-source" :class="{ supp: candidate.source === '补报' }" :data-testid="`source-${candidate.observationId}`">{{ candidate.source }}</span>
          </div>
          <dl class="rc-cand-meta">
            <div><dt>记录编号</dt><dd>{{ candidate.recordNo }}</dd></div>
            <div><dt>样点</dt><dd>{{ candidate.samplePoint }}</dd></div>
            <div><dt>发现日期</dt><dd>{{ candidate.reportedAt || '—' }}</dd></div>
            <div><dt>上报人</dt><dd>{{ candidate.reporter || '未填写' }}</dd></div>
            <div><dt>记录状态</dt><dd>{{ candidate.status }}</dd></div>
          </dl>
          <div class="rc-cand-owner">
            <span v-if="candidate.accepted" class="rc-owner ok" :data-testid="`assignee-${candidate.observationId}`">
              ✓ 接单人 {{ candidate.assignee || '—' }} · {{ candidate.taskNo || candidate.orderNo }}
            </span>
            <span v-else-if="candidate.assignee" class="rc-owner pending" :data-testid="`assignee-pending-${candidate.observationId}`">
              已派发待接单：{{ candidate.assignee }}（{{ candidate.taskNo || candidate.orderNo || '未关联单' }}）
            </span>
            <span v-else class="rc-owner none" :data-testid="`unassigned-${candidate.observationId}`">
              ⚠ 尚无人负责（无接单人）
            </span>
          </div>
          <div class="rc-cand-actions">
            <button
              v-if="!candidate.order"
              class="btn primary"
              type="button"
              :data-testid="`dispatch-${candidate.observationId}`"
              @click="openCandidateDispatch(candidate)"
            >
              选中并生成复查单
            </button>
            <template v-else>
              <button class="btn primary" type="button" :data-testid="`open-order-${candidate.order.id}`" @click="openOrder(candidate.order!.id)">
                打开复查单 {{ candidate.order.orderNo }}
              </button>
              <button class="btn" type="button" :data-testid="`redispatch-${candidate.observationId}`" @click="redispatchCandidate(candidate)">
                重复派单校验
              </button>
            </template>
          </div>
        </article>
      </div>
      <p v-if="!visibleGroups.length" class="empty-state">没有符合条件的待复看样点。</p>
    </section>

    <!-- 复查单列表 -->
    <section v-else-if="tab === 'orders'" class="rc-orders" data-testid="orders-tab">
      <article v-for="order in sortedOrders" :key="order.id" class="rc-order-card" :data-testid="`order-card-${order.id}`" :data-status="order.status">
        <header>
          <div>
            <strong>{{ order.orderNo }}</strong>
            <span class="rc-status-pill" :class="`st-${order.status}`">{{ order.status }}</span>
          </div>
          <button class="btn primary" type="button" :data-testid="`open-order-list-${order.id}`" @click="openOrder(order.id)">打开复查单</button>
        </header>
        <dl class="rc-order-meta">
          <div><dt>地块作物</dt><dd>{{ order.plotName }} · {{ order.crop }}</dd></div>
          <div><dt>任务派发</dt><dd>{{ order.taskNo || '未关联' }}{{ order.taskContent ? `（${order.taskContent}）` : '' }}</dd></div>
          <div><dt>接单人</dt><dd>{{ order.assignee || '待接单' }}</dd></div>
          <div><dt>观察笔数</dt><dd>{{ order.observations.length }}（补报 {{ supplementCount(order) }}）</dd></div>
          <div><dt>当前最高等级</dt><dd><span class="rc-sev" :class="sevClass(latestSeverityOf(order))">{{ latestSeverityOf(order) || '—' }}</span></dd></div>
        </dl>
      </article>
      <p v-if="!sortedOrders.length" class="empty-state">还没有病情复查单，从地块任务列表选中样点生成。</p>
    </section>

    <!-- 任务派发列表 -->
    <section v-else-if="tab === 'tasks'" class="rc-tasks" data-testid="tasks-tab">
      <p class="rc-filter-note">接单人可从任务派发直接打开对应病情复查单核对原报与补报归属。</p>
      <article v-for="task in taskRows" :key="String(task.id)" class="rc-task-card" :data-testid="`task-card-${task.id}`">
        <header>
          <strong>{{ task['登记编号'] }}</strong>
          <span class="rc-status-pill" :class="task.status === '已确认' ? 'st-已接单' : 'st-待接单'">{{ task.status }} · {{ task['完成状态'] || '未填写' }}</span>
        </header>
        <p class="rc-task-content">{{ task['任务内容'] }}</p>
        <dl class="rc-order-meta">
          <div><dt>执行人员</dt><dd>{{ task['执行人员'] || '未指派' }}</dd></div>
          <div><dt>截止日期</dt><dd>{{ task['截止日期'] || '—' }}</dd></div>
          <div><dt>负责人</dt><dd>{{ task['负责人'] || '—' }}</dd></div>
        </dl>
        <div class="rc-cand-actions">
          <button v-if="orderForTask(task)" class="btn primary" type="button" :data-testid="`task-open-order-${task.id}`" @click="openOrder(orderForTask(task)!.id)">
            打开病情复查单 {{ orderForTask(task)!.orderNo }}
          </button>
          <button v-else class="btn" type="button" :data-testid="`task-dispatch-${task.id}`" @click="openTaskDispatch(task)">
            从该任务生成复查单
          </button>
        </div>
      </article>
    </section>

    <!-- 上报页面 -->
    <section v-else class="rc-report" data-testid="report-tab">
      <form class="rc-report-form" data-testid="report-form" @submit.prevent="submitReport">
        <div v-if="reportContext" class="rc-supp-context" data-testid="supplement-context">
          补报模式：本次观察将交接并入复查单
          <strong>{{ reportContext.orderNo }}</strong>（任务 {{ reportContext.taskNo || '—' }}，{{ reportContext.plotName }}·{{ reportContext.crop }}）
        </div>
        <div class="rc-form-grid">
          <label>
            <span>上报人（接单人）</span>
            <input v-model="reportForm.reporter" data-testid="report-reporter" placeholder="例如：林岚" />
          </label>
          <label>
            <span>地块 *</span>
            <input v-model="reportForm.plot" list="rc-plot-options" data-testid="report-plot" required placeholder="选择或输入地块名称，如：东垄" />
            <datalist id="rc-plot-options">
              <option v-for="plot in plotRows" :key="String(plot.id)" :value="String(plot['地块名称'] || plot['地块编号'])">
                {{ plot['地块编号'] }}
              </option>
            </datalist>
          </label>
          <label>
            <span>作物 *</span>
            <input v-model="reportForm.crop" list="rc-crop-options" data-testid="report-crop" required placeholder="如：水稻 / 水稻-南粳46" />
            <datalist id="rc-crop-options">
              <option v-for="crop in cropOptions" :key="crop" :value="crop" />
            </datalist>
          </label>
          <label>
            <span>样点名称</span>
            <input v-model="reportForm.samplePoint" data-testid="report-sample" placeholder="如：东垄-3号样点" />
          </label>
          <label>
            <span>病虫种类 *</span>
            <input v-model="reportForm.pestType" list="rc-pest-options" data-testid="report-pest-type" required placeholder="如：斑点病" />
            <datalist id="rc-pest-options">
              <option v-for="name in pestTypeOptions" :key="name" :value="name" />
            </datalist>
          </label>
          <label>
            <span>发生等级 *</span>
            <select v-model="reportForm.severity" data-testid="report-severity" required>
              <option value="" disabled>请选择等级</option>
              <option value="轻度">轻度</option>
              <option value="中度">中度</option>
              <option value="重度">重度</option>
            </select>
          </label>
          <label>
            <span>发现日期</span>
            <input v-model="reportForm.foundDate" type="date" data-testid="report-date" />
          </label>
          <label>
            <span>危害部位</span>
            <input v-model="reportForm.part" data-testid="report-part" placeholder="如：叶片" />
          </label>
          <label class="rc-field-full">
            <span>观察备注</span>
            <textarea v-model="reportForm.note" rows="3" data-testid="report-note" placeholder="记录等级变化、现场情况；补报中度→重度时请写明" />
          </label>
        </div>
        <div class="rc-form-actions">
          <button class="btn primary" type="submit" data-testid="submit-report" :disabled="submitting">
            {{ submitting ? '提交中…' : '提交观察上报' }}
          </button>
          <button class="btn ghost" type="button" data-testid="report-clear-context" @click="clearReportContext">取消补报关联</button>
        </div>
        <p class="rc-form-hint">
          提交后系统按「同一地块 + 同一作物」自动交接：若该组已有接单人出发的有效复查单，这笔观察会作为补报并入原单，并记录接手任务；不会重复派单。
        </p>
      </form>
    </section>

    <!-- 派单 / 关联弹窗 -->
    <div v-if="modal" class="modal-backdrop rc-modal-backdrop" data-testid="dispatch-modal" @click.self="closeModal">
      <form class="modal rc-modal" @submit.prevent="confirmModal">
        <h3>{{ modal.mode === 'associate' ? '关联观察到复查单' : '从任务派发生成病情复查单' }}</h3>
        <p class="rc-modal-scope" data-testid="modal-scope">
          作用域：<strong>{{ modalScopeText }}</strong>
          <span v-if="modalScopeMixed" class="rc-error-text">⚠ 所选观察跨地块/作物，提交将被拒绝：只有同一地块和同一作物才能合并</span>
        </p>

        <div class="rc-modal-obs">
          <span class="rc-modal-label">纳入本笔复查单的观察（勾选同组样点可合并）</span>
          <label v-for="candidate in modal.groupCandidates" :key="candidate.observationId" class="rc-check-row" :data-testid="`modal-obs-${candidate.observationId}`">
            <input type="checkbox" :value="candidate.observationId" v-model="modal.selectedIds" />
            <span class="rc-sev" :class="sevClass(candidate.severity)">{{ candidate.severity }}</span>
            <span>{{ candidate.recordNo }} · {{ candidate.plot.plotName }}·{{ candidate.plot.crop }} · {{ candidate.pestType }}</span>
            <span v-if="candidate.orderNo" class="rc-already">已在 {{ candidate.orderNo }}</span>
          </label>
        </div>

        <template v-if="modal.mode === 'create'">
          <label class="create-field">
            <span>关联任务派发</span>
            <select v-model="modal.taskId" data-testid="modal-task-select">
              <option value="">不关联已有任务（直接建单）</option>
              <option v-for="task in taskRows" :key="String(task.id)" :value="String(task.id)">
                {{ task['登记编号'] }}｜{{ task['任务内容'] }}｜执行：{{ task['执行人员'] || '未指派' }}
              </option>
            </select>
          </label>
          <label class="create-field">
            <span>接单人（留空则取任务执行人员）</span>
            <input v-model="modal.assignee" data-testid="modal-assignee" placeholder="如：林岚" />
          </label>
          <label class="create-field">
            <span>操作人</span>
            <input v-model="modal.actor" data-testid="modal-actor" />
          </label>
        </template>

        <div class="page-actions">
          <button class="btn" type="button" data-testid="modal-cancel" @click="closeModal">取消</button>
          <button class="btn primary" type="submit" data-testid="confirm-dispatch" :disabled="busy">
            {{ busy ? '处理中…' : modal.mode === 'associate' ? '确认关联（幂等）' : '生成复查单' }}
          </button>
        </div>
      </form>
    </div>

    <!-- 复查单详情抽屉：核对每次上报来源与补报归属 -->
    <div v-if="detail" class="rc-drawer-backdrop" data-testid="order-detail-backdrop" @click.self="closeOrder">
      <aside class="rc-drawer" role="dialog" aria-label="病情复查单详情" data-testid="order-detail">
        <header class="rc-drawer-head">
          <div>
            <h3 data-testid="detail-order-no">{{ detail.order.orderNo }}</h3>
            <span class="rc-status-pill" :class="`st-${detail.order.status}`" data-testid="detail-status">{{ detail.order.status }}</span>
          </div>
          <button class="rc-drawer-close" type="button" aria-label="关闭复查单" data-testid="close-order" @click="closeOrder">×</button>
        </header>

        <div class="rc-drawer-body">
          <section class="rc-detail-scope">
            <p><strong>地块：</strong>{{ detail.order.plotName }}　<strong>作物：</strong>{{ detail.order.crop }}</p>
            <p><strong>任务派发：</strong>
              <span data-testid="detail-task-no">{{ detail.order.taskNo || '未关联' }}</span>
              <template v-if="detail.order.taskContent">（{{ detail.order.taskContent }}）</template>
            </p>
            <p><strong>接单人：</strong><span data-testid="detail-assignee">{{ detail.order.assignee || '待接单' }}</span>
              <span v-if="detail.order.acceptedAt">　接单时间：{{ formatTime(detail.order.acceptedAt) }}</span>
            </p>
          </section>

          <section v-if="detail.transition" class="rc-transition" data-testid="severity-transition">
            <span class="rc-sev" :class="sevClass(detail.transition.from)">{{ detail.transition.from }}</span>
            <span class="rc-arrow">{{ detail.transition.fromRecordNo }} →</span>
            <span class="rc-sev" :class="sevClass(detail.transition.to)">{{ detail.transition.to }}</span>
            <strong>{{ detail.transition.from }}升级为{{ detail.transition.to }}</strong>
            <small>补报时间：{{ detail.transition.at }}</small>
          </section>

          <section>
            <h4>每次上报来源与补报归属</h4>
            <div class="rc-report-trace" data-testid="report-trace">
              <article
                v-for="report in detail.reports"
                :key="`${report.observationId}-${report.recordNo}`"
                class="rc-trace-item"
                :class="{ supplement: report.source === '补报' }"
                :data-testid="`report-${report.recordNo}`"
              >
                <header>
                  <span class="rc-source" :class="{ supp: report.source === '补报' }" :data-testid="`trace-source-${report.recordNo}`">{{ report.source }}</span>
                  <strong>{{ report.recordNo }}</strong>
                  <span class="rc-sev" :class="sevClass(report.severity)">{{ report.severity }}</span>
                  <span>{{ report.pestType }}</span>
                </header>
                <dl class="rc-order-meta">
                  <div><dt>样点</dt><dd>{{ report.samplePoint }}</dd></div>
                  <div><dt>上报时间</dt><dd>{{ report.reportedAt }}</dd></div>
                  <div><dt>上报人</dt><dd>{{ report.reporter || '—' }}</dd></div>
                  <div><dt>来源</dt><dd>{{ report.source === '原报' ? '病虫害记录首次上报' : '接单出发后的等级补报' }}</dd></div>
                </dl>
                <div v-if="report.source === '补报'" class="rc-handover" :data-testid="`handover-${report.recordNo}`">
                  <strong>补报归属 / 交接：</strong>
                  本笔补报由任务
                  <code data-testid="handover-task">{{ report.handoverTaskNo || detail.order.taskNo || '—' }}</code>
                  对应的复查单
                  <code data-testid="handover-order">{{ report.handoverOrderNo || detail.order.orderNo }}</code>
                  接手，接单人
                  <strong data-testid="handover-assignee">{{ report.handoverAssignee || detail.order.assignee || '待指派' }}</strong>
                  ；补报指向原观察 #{{ report.supplementOf }}。
                </div>
              </article>
            </div>
          </section>

          <section class="rc-integrity" data-testid="dispatch-integrity">
            <template v-if="detail.integrity.singleDispatch">
              ✓ 派单核对：本单 {{ detail.order.observations.length }} 笔观察每份都只关联 1 张有效复查单，补报交接未触发两次有效派单。
            </template>
            <template v-else>
              ✗ 派单异常：观察 {{ detail.integrity.duplicatedObservationIds.join('、') }} 关联了多张有效复查单，请处理。
            </template>
          </section>

          <section>
            <h4>流转记录</h4>
            <ol class="rc-timeline" data-testid="order-timeline">
              <li v-for="(event, index) in detail.order.events" :key="index" :data-testid="`event-${index}`">
                <time>{{ formatTime(event.at) }}</time>
                <span>{{ event.message }}</span>
              </li>
            </ol>
          </section>
        </div>

        <footer class="rc-drawer-foot">
          <button v-if="detail.order.status === '待接单'" class="btn primary" type="button" :data-testid="`accept-order-${detail.order.id}`" @click="acceptOrderDetail">
            接单（{{ detail.order.assignee || currentUser }}）
          </button>
          <button v-if="detail.order.status === '已接单'" class="btn primary" type="button" :data-testid="`start-progress-${detail.order.id}`" @click="advanceDetail('复查中')">
            开始现场复查
          </button>
          <button v-if="detail.order.status === '复查中'" class="btn primary" type="button" :data-testid="`complete-order-${detail.order.id}`" @click="advanceDetail('已完成')">
            完成复查
          </button>
          <button class="btn" type="button" :data-testid="`report-supplement-${detail.order.id}`" @click="startSupplementReport">
            补报等级变化
          </button>
          <button class="btn" type="button" :data-testid="`associate-check-${detail.order.id}`" @click="checkAssociation">
            重复关联校验
          </button>
          <button v-if="detail.order.status !== '已撤回' && !confirmWithdraw" class="btn ghost rc-danger" type="button" :data-testid="`withdraw-order-${detail.order.id}`" @click="confirmWithdraw = true">
            撤回复查单
          </button>
          <template v-if="confirmWithdraw">
            <button class="btn rc-danger-solid" type="button" data-testid="confirm-withdraw" @click="doWithdraw">确认撤回</button>
            <button class="btn" type="button" @click="confirmWithdraw = false">取消</button>
          </template>
        </footer>
      </aside>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { EntryRow } from '@/data/types'
import { ensureScenarioSeed, getOrderDetail, getWorkspace, registerPestReport, generateRecheckOrder, associateObservations, acceptRecheckOrder, advanceRecheckOrder, type RecheckWorkspaceSnapshot, type PestReportInput } from '@/api/recheck-service'
import {
  compareCandidates,
  latestSeverityOf,
  type OrderDetail,
  type PlotGroup,
  type RecheckCandidate,
  type RecheckOrder,
  type SeverityLevel,
} from '@/domain/recheck'

type TabKey = 'groups' | 'orders' | 'tasks' | 'report'

interface ModalState {
  open: boolean
  mode: 'create' | 'associate'
  targetOrderId?: number
  groupCandidates: RecheckCandidate[]
  selectedIds: number[]
  taskId: string
  assignee: string
  actor: string
}

interface ReportContext {
  orderId: number
  orderNo: string
  taskNo?: string
  plotName: string
  crop: string
  samplePoint: string
  kind: '补报'
  supplementOfId?: number
}

const USER_KEY = 'field-patrol:current-user'
const userOptions = ['林岚', '张三', '李四', '王五', '赵六', '周敏']

function today(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

function emptyReportForm() {
  return {
    reporter: localStorage.getItem(USER_KEY) || '林岚',
    plot: '',
    crop: '',
    samplePoint: '',
    pestType: '',
    severity: '',
    foundDate: today(),
    part: '',
    note: '',
  }
}

const tab = ref<TabKey>('groups')
const currentUser = ref(localStorage.getItem(USER_KEY) || '林岚')
const snapshot = ref<RecheckWorkspaceSnapshot | null>(null)
const detail = ref<OrderDetail | null>(null)
const selectedOrderId = ref<number | null>(null)
const message = ref<{ ok: boolean; text: string } | null>(null)
const busy = ref(false)
const submitting = ref(false)
const onlyUnassigned = ref(false)
const confirmWithdraw = ref(false)
const modal = ref<ModalState | null>(null)
const reportContext = ref<ReportContext | null>(null)
const reportForm = ref(emptyReportForm())

const workbench = computed(() => snapshot.value?.workbench ?? null)
const orders = computed<RecheckOrder[]>(() => snapshot.value?.orders ?? [])
const taskRows = computed<EntryRow[]>(() => snapshot.value?.taskRows ?? [])
const plotRows = computed<EntryRow[]>(() => snapshot.value?.plotRows ?? [])

const cropOptions = computed(() => {
  const set = new Set<string>(['水稻', '小麦', '玉米', '大豆'])
  for (const plot of plotRows.value) {
    const crop = String(plot['种植作物'] ?? '').split(/[-–—_/／(（]/)[0].trim()
    if (crop) set.add(crop)
  }
  return [...set]
})

const pestTypeOptions = ['斑点病', '稻纵卷叶螟', '稻飞虱', '纹枯病', '稻瘟病', '小斑病', '螟虫', '蚜虫', '锈病', '白粉病']

const visibleGroups = computed<PlotGroup[]>(() => {
  const groups = workbench.value?.groups ?? []
  if (!onlyUnassigned.value) return groups
  return groups
    .map((group) => ({ ...group, candidates: group.candidates.filter((c) => c.unassigned) }))
    .filter((group) => group.candidates.length > 0)
})

const sortedOrders = computed<RecheckOrder[]>(() =>
  [...orders.value].sort((a, b) => {
    const rank = (severity: string) => ({ 轻度: 1, 中度: 2, 重度: 3 }[severity] ?? 0)
    const diff = rank(latestSeverityOf(b)) - rank(latestSeverityOf(a))
    if (diff !== 0) return diff
    return (a.assignee || '￿').localeCompare(b.assignee || '￿', 'zh-Hans-CN')
  }),
)

const orderIndexByTask = computed(() => {
  const map = new Map<string, RecheckOrder>()
  for (const order of orders.value) {
    if (order.status === '已撤回') continue
    if (order.taskNo) map.set(`no:${order.taskNo}`, order)
    if (order.taskId !== undefined) map.set(`id:${order.taskId}`, order)
  }
  return map
})

function orderForTask(task: EntryRow): RecheckOrder | undefined {
  return (
    orderIndexByTask.value.get(`no:${String(task['登记编号'] ?? '')}`) ??
    orderIndexByTask.value.get(`id:${Number(task.id)}`)
  )
}

const modalScopeCandidates = computed<RecheckCandidate[]>(() => {
  if (!modal.value) return []
  return modal.value.groupCandidates.filter((c) => modal.value!.selectedIds.includes(c.observationId))
})

const modalScopeText = computed(() => {
  const selected = modalScopeCandidates.value
  if (!selected.length) return '未选择观察'
  const first = selected[0].plot
  const mixed = selected.some((c) => c.plot.plotKey !== first.plotKey || c.plot.crop !== first.crop)
  return mixed ? '跨地块/作物（不可合并）' : `${first.plotName} · ${first.crop}`
})

const modalScopeMixed = computed(() => {
  const selected = modalScopeCandidates.value
  if (selected.length < 2) return false
  const first = selected[0].plot
  return selected.some((c) => c.plot.plotKey !== first.plotKey || c.plot.crop !== first.crop)
})

function sevClass(severity: string | SeverityLevel | undefined): string {
  if (severity === '重度') return 'sev-high'
  if (severity === '中度') return 'sev-mid'
  if (severity === '轻度') return 'sev-low'
  return 'sev-unknown'
}

function supplementCount(order: RecheckOrder): number {
  return order.observations.filter((link) => link.source === '补报').length
}

function formatTime(value: string): string {
  if (!value) return '—'
  return value.replace('T', ' ').slice(0, 16)
}

function saveCurrentUser(): void {
  try {
    localStorage.setItem(USER_KEY, currentUser.value)
  } catch {
    /* 隐私模式下忽略 */
  }
}

function flash(ok: boolean, text: string): void {
  message.value = { ok, text }
}

function reload(): void {
  snapshot.value = getWorkspace()
  if (selectedOrderId.value !== null) {
    detail.value = getOrderDetail(selectedOrderId.value) ?? null
  }
}

function openOrder(id: number): void {
  selectedOrderId.value = id
  confirmWithdraw.value = false
  detail.value = getOrderDetail(id) ?? null
}

function closeOrder(): void {
  detail.value = null
  selectedOrderId.value = null
  confirmWithdraw.value = false
}

function openReportTab(): void {
  tab.value = 'report'
}

function clearReportContext(): void {
  reportContext.value = null
  reportForm.value = emptyReportForm()
}

/* ---------------- 派单弹窗 ---------------- */

function openCandidateDispatch(candidate: RecheckCandidate): void {
  const group = workbench.value?.groups.find((g) => g.plotKey === candidate.plot.plotKey && g.crop === candidate.plot.crop)
  const groupCandidates = group?.candidates ?? [candidate]
  const matchingTask = taskRows.value.find(
    (task) =>
      String(task['任务内容'] ?? '').includes(candidate.recordNo) ||
      String(task['任务内容'] ?? '').includes(candidate.plot.plotName),
  )
  modal.value = {
    open: true,
    mode: 'create',
    groupCandidates: [...groupCandidates].sort(compareCandidates),
    selectedIds: [candidate.observationId],
    taskId: matchingTask ? String(matchingTask.id) : '',
    assignee: matchingTask ? String(matchingTask['执行人员'] ?? '') : candidate.assignee,
    actor: currentUser.value,
  }
}

function openGroupDispatch(group: PlotGroup): void {
  modal.value = {
    open: true,
    mode: 'create',
    groupCandidates: [...group.candidates].sort(compareCandidates),
    selectedIds: group.candidates.map((c) => c.observationId),
    taskId: '',
    assignee: '',
    actor: currentUser.value,
  }
}

function openTaskDispatch(task: EntryRow): void {
  const content = String(task['任务内容'] ?? '')
  const matched = workbench.value?.candidates.find(
    (c) => content.includes(c.recordNo) || content.includes(c.plot.plotName),
  )
  const group = matched
    ? workbench.value?.groups.find((g) => g.plotKey === matched.plot.plotKey && g.crop === matched.plot.crop)
    : undefined
  modal.value = {
    open: true,
    mode: 'create',
    groupCandidates: group ? [...group.candidates].sort(compareCandidates) : workbench.value?.candidates ?? [],
    selectedIds: matched ? [matched.observationId] : [],
    taskId: String(task.id),
    assignee: String(task['执行人员'] ?? ''),
    actor: currentUser.value,
  }
}

function closeModal(): void {
  modal.value = null
}

function confirmModal(): void {
  const state = modal.value
  if (!state) return
  if (!state.selectedIds.length) {
    flash(false, '请至少勾选一笔观察')
    return
  }
  busy.value = true
  try {
    if (state.mode === 'associate' && state.targetOrderId !== undefined) {
      const result = associateObservations(state.targetOrderId, state.selectedIds, state.actor)
      flash(result.ok, result.message)
      if (result.ok && result.order) {
        modal.value = null
        reload()
        openOrder(result.order.id)
      }
      return
    }
    const input: Parameters<typeof generateRecheckOrder>[0] = {
      observationIds: state.selectedIds,
      taskId: state.taskId ? Number(state.taskId) : undefined,
      assignee: state.assignee || undefined,
      actor: state.actor || currentUser.value,
    }
    const result = generateRecheckOrder(input)
    flash(result.ok, result.message)
    if (result.ok && result.order) {
      modal.value = null
      reload()
      tab.value = 'orders'
      openOrder(result.order.id)
    }
  } catch (error) {
    flash(false, error instanceof Error ? error.message : '派单失败')
  } finally {
    busy.value = false
  }
}

function redispatchCandidate(candidate: RecheckCandidate): void {
  const result = generateRecheckOrder({ observationIds: [candidate.observationId], actor: currentUser.value })
  flash(result.ok, result.message)
  reload()
  if (result.ok && result.order) openOrder(result.order.id)
}

/* ---------------- 复查单流转 ---------------- */

function acceptOrderDetail(): void {
  if (!detail.value) return
  const id = detail.value.order.id
  const assignee = detail.value.order.assignee || currentUser.value
  const result = acceptRecheckOrder(id, { assignee, actor: currentUser.value })
  flash(result.ok, result.message)
  reload()
}

function advanceDetail(status: '复查中' | '已完成'): void {
  if (!detail.value) return
  const result = advanceRecheckOrder(detail.value.order.id, status, { actor: currentUser.value })
  flash(result.ok, result.message)
  reload()
}

function doWithdraw(): void {
  if (!detail.value) return
  const result = advanceRecheckOrder(detail.value.order.id, '已撤回', { actor: currentUser.value })
  flash(result.ok, result.message)
  confirmWithdraw.value = false
  reload()
}

function checkAssociation(): void {
  if (!detail.value) return
  const ids = detail.value.order.observations.map((link) => link.observationId)
  const result = associateObservations(detail.value.order.id, ids, currentUser.value)
  flash(result.ok, result.message)
  reload()
}

function startSupplementReport(): void {
  if (!detail.value) return
  const order = detail.value.order
  const original = order.observations.find((link) => link.source === '原报') ?? order.observations[0]
  reportContext.value = {
    orderId: order.id,
    orderNo: order.orderNo,
    taskNo: order.taskNo,
    plotName: order.plotName,
    crop: order.crop,
    samplePoint: original?.samplePoint ?? '',
    kind: '补报',
    supplementOfId: original?.observationId,
  }
  reportForm.value = {
    ...emptyReportForm(),
    reporter: currentUser.value,
    plot: order.plotName,
    crop: order.crop,
    samplePoint: original?.samplePoint ?? order.observations[0]?.samplePoint ?? '',
    pestType: original?.pestType ?? '',
    severity: '',
    note: '',
  }
  tab.value = 'report'
  flash(true, `已进入补报模式：提交的同地块同作物观察将交接给 ${order.orderNo}（任务 ${order.taskNo ?? '—'}）`)
}

/* ---------------- 上报 ---------------- */

function submitReport(): void {
  const form = reportForm.value
  if (!form.plot.trim() || !form.crop.trim() || !form.pestType.trim() || !form.severity) {
    flash(false, '请完整填写地块、作物、病虫种类和发生等级')
    return
  }
  submitting.value = true
  try {
    const input: PestReportInput = {
      reporter: form.reporter,
      plot: form.plot,
      crop: form.crop,
      samplePoint: form.samplePoint,
      pestType: form.pestType,
      severity: form.severity,
      part: form.part,
      foundDate: form.foundDate,
      note: form.note,
      kind: reportContext.value?.kind,
      supplementOfId: reportContext.value?.supplementOfId,
      actor: form.reporter || currentUser.value,
    }
    const result = registerPestReport(input)
    flash(result.ok, result.message)
    if (result.ok) {
      const attachedOrderId = result.order?.id
      const keptPlot = form.plot
      const keptCrop = form.crop
      reportForm.value = { ...emptyReportForm(), reporter: form.reporter || currentUser.value, plot: keptPlot, crop: keptCrop }
      reportContext.value = null
      reload()
      if (attachedOrderId !== undefined) openOrder(attachedOrderId)
    }
  } catch (error) {
    flash(false, error instanceof Error ? error.message : '上报失败')
  } finally {
    submitting.value = false
  }
}

onMounted(() => {
  ensureScenarioSeed()
  reload()
  const queryId = new URLSearchParams(window.location.search).get('order')
  if (queryId && /^\d+$/.test(queryId)) openOrder(Number(queryId))
})
</script>

<style scoped>
.rc-page { --rc-green: #175849; --rc-green-dark: #103f34; --rc-line: #cfdbd5; --rc-bg: #f2f5f0; }
.rc-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 14px; flex-wrap: wrap; }
.rc-head h2 { margin: 0 0 6px; }
.rc-desc { color: #50665e; font-size: 13px; max-width: 720px; margin: 0; line-height: 1.7; }
.rc-head-actions { display: flex; align-items: flex-end; gap: 10px; flex-wrap: wrap; }
.rc-user { display: grid; gap: 4px; font-size: 12px; color: #50665e; font-weight: 600; }
.rc-user select { min-height: 40px; border: 1px solid #9eafa4; border-radius: 6px; padding: 6px 8px; font: inherit; background: #fff; }
.rc-message { margin: 12px 0; padding: 10px 14px; border-radius: 8px; font-size: 13px; line-height: 1.6; display: flex; justify-content: space-between; gap: 10px; align-items: flex-start; }
.rc-message.ok { background: #e4f1e8; border: 1px solid #9cc7ab; color: #1d5c3a; }
.rc-message.error { background: #fdeceb; border: 1px solid #e0a39f; color: #9b1c14; }
.rc-message-close { border: 0; background: transparent; font-size: 18px; line-height: 1; cursor: pointer; color: inherit; }
.rc-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 10px; margin: 14px 0; }
.rc-stat { background: #fff; border: 1px solid var(--rc-line); border-top: 3px solid #708c70; border-radius: 10px; padding: 12px 14px; }
.rc-stat span { display: block; font-size: 12px; color: #50665e; }
.rc-stat strong { font-size: 24px; font-family: "IBM Plex Mono", monospace; }
.rc-stat-warn { border-top-color: #c2702c; }
.rc-stat-warn strong { color: #b45309; }
.rc-stat-muted { border-top-color: #94a3b8; }
.rc-stat-muted strong { color: #64748b; }
.rc-unassigned-banner { display: grid; gap: 6px; background: #fff4e5; border: 1px solid #e6b37a; border-radius: 10px; padding: 12px 14px; margin-bottom: 12px; font-size: 13px; color: #7c3f0d; }
.rc-unassigned-banner .btn { justify-self: start; min-height: 36px; padding: 4px 14px; font-size: 13px; }
.rc-unassigned-banner .btn.active { outline: 2px solid #b45309; }
.rc-tabs { display: flex; gap: 6px; overflow-x: auto; background: #fff; border: 1px solid var(--rc-line); border-radius: 10px; padding: 6px; margin-bottom: 14px; position: sticky; top: 0; z-index: 5; }
.rc-tabs button { flex: none; border: 0; background: transparent; border-radius: 8px; padding: 9px 14px; font: inherit; font-weight: 600; font-size: 14px; color: #40564d; cursor: pointer; min-height: 42px; display: inline-flex; align-items: center; gap: 6px; }
.rc-tabs button.active { background: var(--rc-green); color: #fff; }
.rc-tab-badge { background: rgba(0, 0, 0, 0.12); border-radius: 999px; font-size: 12px; padding: 0 8px; line-height: 19px; }
.rc-tabs button.active .rc-tab-badge { background: rgba(255, 255, 255, 0.25); }
.rc-filter-note { font-size: 12px; color: #50665e; background: #e9efe9; border-radius: 8px; padding: 8px 12px; }
.rc-group { background: #fff; border: 1px solid var(--rc-line); border-radius: 14px; padding: 14px; margin-bottom: 16px; box-shadow: 0 1px 2px rgba(23, 88, 73, 0.05); }
.rc-group-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; border-bottom: 2px solid #e6ede7; padding-bottom: 10px; margin-bottom: 10px; }
.rc-group-head h3 { margin: 0; font-size: 19px; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.rc-crop { font-size: 13px; font-weight: 500; color: #50665e; background: #eef3ee; border-radius: 999px; padding: 2px 10px; }
.rc-group-meta { margin: 6px 0 0; font-size: 12px; color: #50665e; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.rc-inline-warn { color: #b45309; font-weight: 700; }
.rc-candidate { border: 1px solid #e2e9e3; border-radius: 12px; padding: 12px; margin-bottom: 10px; background: #fcfdfc; }
.rc-candidate:last-child { margin-bottom: 0; }
.rc-cand-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 8px; }
.rc-pest { font-size: 15px; }
.rc-sev { display: inline-block; border-radius: 6px; padding: 2px 10px; font-size: 12px; font-weight: 700; white-space: nowrap; }
.sev-high { background: #fde2e0; color: #a22b28; border: 1px solid #f0b4b0; }
.sev-mid { background: #fdeed3; color: #9a5b06; border: 1px solid #f0cf94; }
.sev-low { background: #e2f0e4; color: #1d5c3a; border: 1px solid #a9cfb2; }
.sev-unknown { background: #eef2f7; color: #475569; border: 1px solid #cbd5e1; }
.rc-source { font-size: 12px; font-weight: 700; border-radius: 999px; padding: 2px 10px; background: #e6ede7; color: #344e40; }
.rc-source.supp { background: #f3e8ff; color: #6b21a8; border: 1px solid #d8b4fe; }
.rc-cand-meta, .rc-order-meta { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 6px 14px; margin: 0 0 8px; }
.rc-cand-meta div, .rc-order-meta div { min-width: 0; }
.rc-cand-meta dt, .rc-order-meta dt { font-size: 11px; color: #6b8077; margin: 0; }
.rc-cand-meta dd, .rc-order-meta dd { margin: 0; font-size: 13px; overflow-wrap: anywhere; }
.rc-cand-owner { margin: 6px 0 10px; }
.rc-owner { display: inline-block; font-size: 12.5px; font-weight: 600; border-radius: 8px; padding: 5px 10px; }
.rc-owner.ok { background: #e4f1e8; color: #1d5c3a; }
.rc-owner.pending { background: #e8f0fe; color: #1d4ed8; }
.rc-owner.none { background: #fdeceb; color: #9b1c14; border: 1px dashed #e0a39f; }
.rc-cand-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.rc-cand-actions .btn { min-height: 38px; padding: 6px 14px; font-size: 13px; }
.rc-order-card, .rc-task-card { background: #fff; border: 1px solid var(--rc-line); border-radius: 12px; padding: 14px; margin-bottom: 12px; }
.rc-order-card header, .rc-task-card header { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 8px; }
.rc-order-card header strong, .rc-task-card header strong { font-size: 15px; }
.rc-status-pill { font-size: 12px; font-weight: 700; border-radius: 999px; padding: 2px 10px; background: #eef2f7; color: #475569; }
.st-待接单 { background: #fdeed3; color: #9a5b06; }
.st-已接单, .st-复查中 { background: #e8f0fe; color: #1d4ed8; }
.st-已完成 { background: #e2f0e4; color: #1d5c3a; }
.st-已撤回 { background: #fdeceb; color: #9b1c14; }
.rc-task-content { font-size: 14px; font-weight: 600; margin: 4px 0 8px; }
.rc-report-form { background: #fff; border: 1px solid var(--rc-line); border-radius: 14px; padding: 16px; }
.rc-supp-context { background: #f3e8ff; border: 1px solid #d8b4fe; color: #581c87; border-radius: 10px; padding: 10px 14px; font-size: 13px; margin-bottom: 14px; line-height: 1.7; }
.rc-form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.rc-form-grid label { display: grid; gap: 5px; font-size: 12px; font-weight: 700; color: #40564d; }
.rc-form-grid input, .rc-form-grid select, .rc-form-grid textarea { width: 100%; border: 1px solid #9eafa4; border-radius: 8px; padding: 10px 12px; font: inherit; font-weight: 400; background: #fff; color: #192e27; }
.rc-field-full { grid-column: 1 / -1; }
.rc-form-actions { display: flex; gap: 10px; margin-top: 14px; flex-wrap: wrap; }
.rc-form-hint { font-size: 12px; color: #6b8077; line-height: 1.7; margin: 12px 0 0; }
.rc-modal-backdrop { z-index: 30; }
.rc-modal { width: min(640px, 100%); }
.rc-modal h3 { margin: 0 0 10px; }
.rc-modal-scope { font-size: 13px; background: #eef3ee; border-radius: 8px; padding: 8px 12px; margin: 0 0 12px; display: grid; gap: 4px; }
.rc-modal-obs { max-height: 260px; overflow-y: auto; border: 1px solid var(--rc-line); border-radius: 8px; padding: 8px 12px; margin-bottom: 12px; }
.rc-modal-label { display: block; font-size: 12px; color: #50665e; font-weight: 700; margin-bottom: 6px; }
.rc-check-row { display: flex; align-items: center; gap: 8px; font-size: 13px; padding: 7px 0; border-bottom: 1px solid #f0f2f5; cursor: pointer; }
.rc-check-row:last-child { border-bottom: 0; }
.rc-check-row input { width: auto; min-width: 18px; min-height: 18px; }
.rc-already { margin-left: auto; font-size: 11px; color: #1d5c3a; background: #e2f0e4; border-radius: 999px; padding: 1px 8px; white-space: nowrap; }
.rc-drawer-backdrop { position: fixed; inset: 0; background: rgb(16 32 26 / 45%); z-index: 40; display: flex; justify-content: flex-end; }
.rc-drawer { width: min(680px, 100%); height: 100dvh; background: var(--rc-bg); display: flex; flex-direction: column; box-shadow: -20px 0 50px rgb(0 0 0 / 18%); }
.rc-drawer-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 16px 20px; background: var(--rc-green); color: #fff; }
.rc-drawer-head h3 { margin: 0 0 4px; font-size: 20px; }
.rc-drawer-head .rc-status-pill { background: rgba(255, 255, 255, 0.2); color: #fff; }
.rc-drawer-close { border: 0; background: rgba(255, 255, 255, 0.15); color: #fff; font-size: 22px; width: 40px; height: 40px; border-radius: 8px; cursor: pointer; }
.rc-drawer-body { flex: 1; overflow-y: auto; padding: 16px 20px; display: grid; gap: 14px; align-content: start; }
.rc-detail-scope { background: #fff; border: 1px solid var(--rc-line); border-radius: 12px; padding: 12px 14px; font-size: 13px; line-height: 1.9; }
.rc-detail-scope p { margin: 0; overflow-wrap: anywhere; }
.rc-transition { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; background: #fff7ed; border: 1px solid #f0cf94; border-radius: 12px; padding: 12px 14px; font-size: 13px; }
.rc-arrow { font-family: monospace; color: #9a5b06; font-weight: 700; }
.rc-transition small { color: #9a5b06; width: 100%; }
.rc-drawer-body h4 { margin: 0 0 8px; font-size: 15px; }
.rc-report-trace { display: grid; gap: 10px; }
.rc-trace-item { background: #fff; border: 1px solid var(--rc-line); border-radius: 12px; padding: 12px 14px; }
.rc-trace-item.supplement { border-color: #d8b4fe; background: #fcfaff; }
.rc-trace-item header { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 8px; font-size: 13px; }
.rc-handover { margin-top: 8px; background: #f3e8ff; border: 1px solid #d8b4fe; color: #4c1d95; border-radius: 8px; padding: 9px 12px; font-size: 12.5px; line-height: 1.8; }
.rc-handover code { background: rgba(88, 28, 135, 0.12); border-radius: 4px; padding: 0 5px; font-family: "IBM Plex Mono", monospace; }
.rc-integrity { background: #e4f1e8; border: 1px solid #9cc7ab; color: #1d5c3a; border-radius: 10px; padding: 10px 14px; font-size: 13px; line-height: 1.7; }
.rc-timeline { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.rc-timeline li { display: grid; grid-template-columns: 132px 1fr; gap: 10px; background: #fff; border: 1px solid var(--rc-line); border-radius: 8px; padding: 8px 12px; font-size: 12.5px; line-height: 1.6; }
.rc-timeline time { color: #6b8077; font-family: "IBM Plex Mono", monospace; }
.rc-drawer-foot { display: flex; gap: 8px; flex-wrap: wrap; padding: 12px 20px calc(16px + env(safe-area-inset-bottom)); background: #fff; border-top: 1px solid var(--rc-line); }
.rc-drawer-foot .btn { min-height: 42px; }
.rc-danger { color: #a22b28; border-color: #e0a39f; }
.rc-danger-solid { background: #a22b28; border-color: #a22b28; color: #fff; }
@media (max-width: 720px) {
  .rc-form-grid { grid-template-columns: 1fr; }
  .rc-drawer { width: 100%; }
  .rc-timeline li { grid-template-columns: 1fr; gap: 2px; }
  .rc-head-actions { width: 100%; }
  .rc-user { flex: 1; }
  .rc-tabs { position: static; }
}
</style>
