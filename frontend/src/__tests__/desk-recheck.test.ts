// @ts-nocheck
/**
 * 手机端 /desk/recheck.html 控制器（public/desk/recheck.js）的 DOM 冒烟测试：
 * 在 happy-dom 中装载与页面一致的骨架，动态导入真实控制器，驱动完整东垄场景。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

describe('desk 手机复查页控制器', () => {
  beforeAll(() => {
    localStorage.clear()
    document.body.innerHTML = `
      <main data-testid="recheck-workbench">
        <output id="status"></output>
        <nav id="tabs"></nav>
        <div id="view"></div>
        <div id="detail-root"></div>
        <div id="modal-root"></div>
        <select id="current-user">
          <option>林岚</option><option>张三</option><option>李四</option>
        </select>
      </main>`
  })

  it('加载即渲染东垄候选，并完成接单-补报-幂等全流程', async () => {
    await import('../../public/desk/recheck.js')
    await Promise.resolve()

    expect(document.querySelector('[data-testid="recheck-workbench"]')).toBeTruthy()
    expect(document.getElementById('view').textContent).toContain('东垄')
    expect(document.querySelector('[data-testid="candidate-6"]')).toBeTruthy()
    expect(document.querySelector('[data-testid="unassigned-8"]').textContent).toContain('无人负责')

    // 打开派单弹窗并提交（默认选中 TASK-0005）。
    document.querySelector('[data-testid="dispatch-6"]').click()
    await Promise.resolve()
    const modal = document.querySelector('[data-testid="dispatch-modal"]')
    expect(modal).toBeTruthy()
    expect(modal.querySelector('[data-testid="modal-task-select"]').value).toBe('5')
    modal.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await Promise.resolve()

    let detail = document.querySelector('[data-testid="order-detail"]')
    expect(detail).toBeTruthy()
    expect(detail.querySelector('[data-testid="detail-task-no"]').textContent).toBe('TASK-0005')
    expect(document.querySelector('[data-testid="accept-order-1"]')).toBeTruthy()

    // 接单。
    document.querySelector('[data-testid="accept-order-1"]').click()
    await Promise.resolve()
    detail = document.querySelector('[data-testid="order-detail"]')
    expect(detail.querySelector('[data-testid="detail-status"]').textContent).toBe('已接单')

    // 切到上报页并提交重度同地块观察。
    document.querySelector('[data-testid="tab-report"]').click()
    await Promise.resolve()
    const reportForm = document.querySelector('[data-testid="report-form"]')
    reportForm.querySelector('[data-testid="report-plot"]').value = '东垄'
    reportForm.querySelector('[data-testid="report-crop"]').value = '水稻-南粳46'
    reportForm.querySelector('[data-testid="report-sample"]').value = '东垄-3号样点'
    reportForm.querySelector('[data-testid="report-pest-type"]').value = '斑点病'
    reportForm.querySelector('[data-testid="report-severity"]').value = '重度'
    reportForm.querySelector('[data-testid="report-note"]').value = '出发前补报'
    reportForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await Promise.resolve()

    detail = document.querySelector('[data-testid="order-detail"]')
    expect(detail).toBeTruthy()
    expect(detail.querySelector('[data-testid="report-PEST-0006"]').textContent).toContain('原报')
    const supplement = detail.querySelector('[data-testid="report-PEST-0009"]')
    expect(supplement).toBeTruthy()
    expect(supplement.textContent).toContain('补报')
    expect(supplement.textContent).toContain('重度')
    expect(detail.querySelector('[data-testid="handover-task"]').textContent).toBe('TASK-0005')
    expect(detail.querySelector('[data-testid="handover-assignee"]').textContent).toBe('林岚')
    expect(detail.querySelector('[data-testid="severity-transition"]').textContent).toContain('中度升级为重度')
    expect(detail.querySelector('[data-testid="dispatch-integrity"]').textContent).toContain('只关联 1 张有效复查单')

    // 重复关联校验幂等。
    document.querySelector('[data-testid="associate-check-1"]').click()
    await Promise.resolve()
    expect(document.getElementById('status').textContent).toContain('重复操作未再派有效复查单')

    // 持久化到共享 key：只有一张复查单、两笔观察。
    const stored = JSON.parse(localStorage.getItem('field-patrol:entries'))
    expect(stored.recheck).toHaveLength(1)
    const orderRow = stored.recheck[0]
    const links = JSON.parse(orderRow['观察明细'])
    expect(links.map((l) => l.recordNo)).toEqual(['PEST-0006', 'PEST-0009'])
    expect(stored.pest.some((r) => r['登记编号'] === 'PEST-0009' && r['观察来源'] === '补报')).toBe(true)
  })

  afterAll(() => {
    document.body.innerHTML = ''
  })
})
