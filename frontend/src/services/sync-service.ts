/**
 * 离线同步编排器
 * 离线时写入草稿队列，联网时执行批量同步
 */
import {
  enqueueSync,
  getPendingSyncs,
  markSynced,
  saveDraft,
  getDrafts,
  markDraftUploaded,
} from '@/data/idb-store'
import type { DraftEntry } from '@/data/idb-store'
import { createEntry as createLocalEntry } from '@/api/local-service'
import type { ActionResult } from '@/data/types'

export type SyncStatus = {
  pendingDrafts: number
  pendingSyncItems: number
  lastSyncAt: string | null
  isOnline: boolean
}

let syncStore: SyncStatus = {
  pendingDrafts: 0,
  pendingSyncItems: 0,
  lastSyncAt: null,
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
}

export function getSyncStatus(): SyncStatus {
  return { ...syncStore }
}

export function setOnlineStatus(online: boolean): void {
  syncStore.isOnline = online
  if (online && (syncStore.pendingDrafts > 0 || syncStore.pendingSyncItems > 0)) {
    // 联网时自动触发同步（非阻塞）
    performSync().catch(() => {})
  }
}

/**
 * 将离线创建操作入队
 */
export async function queueOfflineCreate(
  moduleKey: string,
  values: Record<string, string>,
): Promise<ActionResult> {
  try {
    const draftId = await saveDraft(moduleKey, values)
    await enqueueSync({
      moduleKey,
      rowId: 0,
      action: 'create',
      payload: values,
      createdAt: new Date().toISOString(),
    })
    await refreshStatus()
    return { ok: true, message: `已保存为离线草稿（#${draftId}），联网后将自动提交` }
  } catch (error) {
    return { ok: false, message: `离线保存失败：${error instanceof Error ? error.message : '未知错误'}` }
  }
}

/**
 * 获取所有离线草稿
 */
export async function fetchDrafts(moduleKey?: string): Promise<DraftEntry[]> {
  return getDrafts(moduleKey)
}

/**
 * 提交某个草稿到本地数据
 */
export async function submitDraft(draftId: number): Promise<ActionResult> {
  const drafts = await getDrafts()
  const draft = drafts.find((d) => d.id === draftId)
  if (!draft) {
    return { ok: false, message: '草稿不存在或已提交' }
  }
  const result = createLocalEntry(draft.moduleKey, draft.values)
  if (result.ok) {
    await markDraftUploaded(draftId)
    await refreshStatus()
  }
  return result
}

/**
 * 批量同步所有待处理项
 */
export async function performSync(): Promise<{ synced: number; failed: number }> {
  const items = await getPendingSyncs()
  let synced = 0
  let failed = 0

  for (const item of items) {
    try {
      if (item.action === 'create') {
        const result = createLocalEntry(item.moduleKey, item.payload)
        if (result.ok) {
          // 同时标记对应草稿
          const drafts = await getDrafts(item.moduleKey)
          const matchDraft = drafts.find(
            (d) =>
              JSON.stringify(d.values) === JSON.stringify(item.payload) &&
              !d.uploaded,
          )
          if (matchDraft) {
            await markDraftUploaded(matchDraft.id)
          }
          await markSynced(item.id)
          synced++
        } else {
          failed++
        }
      } else {
        // update/delete 不做实际同步操作
        await markSynced(item.id)
        synced++
      }
    } catch {
      failed++
    }
  }

  syncStore.lastSyncAt = new Date().toISOString()
  await refreshStatus()
  return { synced, failed }
}

async function refreshStatus() {
  const [drafts, pending] = await Promise.all([getDrafts(), getPendingSyncs()])
  syncStore.pendingDrafts = drafts.length
  syncStore.pendingSyncItems = pending.length
  syncStore.isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true
}

/** 初始化同步状态 */
export async function initSync(): Promise<void> {
  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => setOnlineStatus(true))
    window.addEventListener('offline', () => setOnlineStatus(false))
  }
  await refreshStatus()
}