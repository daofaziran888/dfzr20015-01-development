/**
 * RecheckView 组件级场景测试：
 * 挂载真实工作台视图，按「东垄中度斑点接单 → 上报同地块重度观察 → 重开复查单核对
 * 来源/补报归属 → 重复操作幂等」的用户路径驱动 DOM。
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import RecheckView from '@/views/RecheckView.vue'
import * as recheckService from '@/api/recheck-service'

describe('RecheckView 东垄手机场景', () => {
  beforeEach(() => {
    recheckService.resetRecheckWorkspace()
    localStorage.removeItem('field-patrol:current-user')
  })

  it('完成接单、重度补报交接与幂等核对的完整界面路径', async () => {
    const wrapper = mount(RecheckView)
    await flushPromises()

    // 进入工作台：东垄中度样点与西坡无人负责样点都可见。
    expect(wrapper.find('[data-testid="recheck-workbench"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('东垄')
    expect(wrapper.find('[data-testid="candidate-6"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="unassigned-8"]').text()).toContain('无人负责')
    expect(wrapper.find('[data-testid="unassigned-banner"]').text()).toContain('PEST-0008')

    // 选中东垄中度斑点 → 生成复查单（弹窗已自动选中 TASK-0005）。
    await wrapper.find('[data-testid="dispatch-6"]').trigger('click')
    await flushPromises()
    const modal = wrapper.find('[data-testid="dispatch-modal"]')
    expect(modal.exists()).toBe(true)
    expect((modal.find('[data-testid="modal-task-select"]').element as HTMLSelectElement).value).toBe('5')
    await modal.find('form').trigger('submit')
    await flushPromises()

    // 生成后自动打开复查单详情，状态待接单，单号已生成。
    const detail = wrapper.find('[data-testid="order-detail"]')
    expect(detail.exists()).toBe(true)
    expect(detail.find('[data-testid="detail-order-no"]').text()).toMatch(/^RC-\d{8}-\d{3}$/)
    expect(detail.find('[data-testid="detail-task-no"]').text()).toBe('TASK-0005')
    expect(wrapper.find('[data-testid="accept-order-1"]').exists()).toBe(true)

    // 手机端接单。
    await wrapper.find('[data-testid="accept-order-1"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="detail-status"]').text()).toBe('已接单')
    expect(wrapper.find('[data-testid="start-progress-1"]').exists()).toBe(true)

    // 切到同一手机的上报页面，提交同地块同作物的重度观察。
    await wrapper.find('[data-testid="tab-report"]').trigger('click')
    await flushPromises()
    await wrapper.find('[data-testid="report-plot"]').setValue('东垄')
    await wrapper.find('[data-testid="report-crop"]').setValue('水稻-南粳46')
    await wrapper.find('[data-testid="report-sample"]').setValue('东垄-3号样点')
    await wrapper.find('[data-testid="report-pest-type"]').setValue('斑点病')
    await wrapper.find('[data-testid="report-severity"]').setValue('重度')
    await wrapper.find('[data-testid="report-note"]').setValue('出发前补报：中度升重度')
    await wrapper.find('[data-testid="report-form"]').trigger('submit')
    await flushPromises()

    // 提交后自动回到复查单详情：两笔上报、等级变化、补报归属齐全。
    const reopened = wrapper.find('[data-testid="order-detail"]')
    expect(reopened.exists()).toBe(true)
    const originalTrace = reopened.find('[data-testid="report-PEST-0006"]')
    const supplementTrace = reopened.find('[data-testid="report-PEST-0009"]')
    expect(originalTrace.exists()).toBe(true)
    expect(originalTrace.text()).toContain('原报')
    expect(originalTrace.text()).toContain('中度')
    expect(supplementTrace.exists()).toBe(true)
    expect(supplementTrace.text()).toContain('补报')
    expect(supplementTrace.text()).toContain('重度')
    expect(reopened.find('[data-testid="severity-transition"]').text()).toContain('中度升级为重度')
    expect(reopened.find('[data-testid="handover-task"]').text()).toBe('TASK-0005')
    expect(reopened.find('[data-testid="handover-assignee"]').text()).toBe('林岚')
    expect(reopened.find('[data-testid="dispatch-integrity"]').text()).toContain('只关联 1 张有效复查单')

    // 重新打开任务列表页签，东垄组按等级把重度补报排到最前。
    await wrapper.find('[data-testid="tab-groups"]').trigger('click')
    await flushPromises()
    const donglongGroup = wrapper.find('[data-testid="plot-group-东垄"]')
    const cards = donglongGroup.findAll('[data-testid^="candidate-"]')
    expect(cards[0].attributes('data-testid')).toBe('candidate-9')
    expect(donglongGroup.find('[data-testid="assignee-6"]').text()).toContain('林岚')

    // 重复派单校验（候选卡片按钮）不产生第二张单。
    await wrapper.find('[data-testid="redispatch-6"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="recheck-message"]').text()).toContain('重复操作未重复派单')

    // 详情内重复关联校验同样幂等。
    await wrapper.find('[data-testid="tab-orders"]').trigger('click')
    await flushPromises()
    await wrapper.find('[data-testid="open-order-list-1"]').trigger('click')
    await flushPromises()
    await wrapper.find('[data-testid="associate-check-1"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="recheck-message"]').text()).toContain('重复操作未再派有效复查单')

    // 持久层最终状态：只有一张有效复查单，内含两笔观察。
    const orders = recheckService.loadOrders()
    expect(orders).toHaveLength(1)
    expect(orders[0].observations.map((link) => link.recordNo)).toEqual(['PEST-0006', 'PEST-0009'])
    expect(recheckService.getOrderDetail(1)?.integrity.singleDispatch).toBe(true)

    // 任务派发页签：TASK-0005 可直接打开对应复查单（接单人入口）。
    await wrapper.find('[data-testid="tab-tasks"]').trigger('click')
    await flushPromises()
    const taskEntry = wrapper.find('[data-testid="task-open-order-5"]')
    expect(taskEntry.exists()).toBe(true)
    expect(taskEntry.text()).toContain('RC-')

    wrapper.unmount()
  })

  it('待接单阶段也能通过补报模式入口预填西坡作用域', async () => {
    const wrapper = mount(RecheckView)
    await flushPromises()
    await wrapper.find('[data-testid="dispatch-8"]').trigger('click')
    await wrapper.find('[data-testid="modal-task-select"]').setValue('')
    await wrapper.find('[data-testid="modal-assignee"]').setValue('王五')
    await wrapper.find('[data-testid="dispatch-modal"] form').trigger('submit')
    await flushPromises()
    expect(wrapper.find('[data-testid="order-detail"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="detail-assignee"]').text()).toBe('王五')
    await wrapper.find('[data-testid="report-supplement-1"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="supplement-context"]').text()).toContain('RC-')
    expect((wrapper.find('[data-testid="report-plot"]').element as HTMLInputElement).value).toBe('西坡')
    wrapper.unmount()
  })

  it('任务派发页链接 /recheck?order=id 进入时直接打开复查单详情', async () => {
    const generated = recheckService.generateRecheckOrder({ observationIds: [6], taskId: 5, taskNo: 'TASK-0005' })
    expect(generated.ok).toBe(true)
    window.history.pushState({}, '', `/recheck?order=${generated.order!.id}`)

    const wrapper = mount(RecheckView)
    await flushPromises()
    expect(wrapper.find('[data-testid="order-detail"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="detail-order-no"]').text()).toMatch(/^RC-\d{8}-\d{3}$/)
    expect(wrapper.find('[data-testid="detail-task-no"]').text()).toBe('TASK-0005')
    wrapper.unmount()

    window.history.pushState({}, '', '/')
  })
})