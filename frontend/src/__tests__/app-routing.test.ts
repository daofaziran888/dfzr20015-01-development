/**
 * 应用路由集成：/recheck 必须命中病情复查专用视图，而不是通用 WorkbenchView
 * 的 :moduleKey 动态路由；侧边栏要有「病情复查」入口。
 */
import { afterEach, describe, expect, it } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import App from '@/App.vue'
import router from '@/router'
import * as recheckService from '@/api/recheck-service'

describe('App 路由与导航', () => {
  afterEach(() => {
    recheckService.resetRecheckWorkspace()
  })

  it('/recheck 渲染 RecheckView 工作台且导航含病情复查', async () => {
    recheckService.resetRecheckWorkspace()
    await router.push('/recheck')
    await router.isReady()

    const wrapper = mount(App, {
      global: { plugins: [router] },
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="recheck-workbench"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('病情复查工作台')
    const navLink = wrapper.find('a.nav-item[href="/recheck"]')
    expect(navLink.exists()).toBe(true)
    expect(navLink.text()).toContain('病情复查')

    // 通用模块路由仍然可用。
    await router.push('/pest')
    await flushPromises()
    expect(wrapper.find('[data-module="pest"]').exists()).toBe(true)

    wrapper.unmount()
  })
})
