/**
 * GPS 地理定位服务单元测试
 */
import { describe, it, expect } from 'vitest'
import {
  isValidLatitude,
  isValidLongitude,
  haversineDistance,
  isWithinRadius,
} from '@/services/gps-service'

describe('isValidLatitude', () => {
  it('接受合法纬度值', () => {
    expect(isValidLatitude('30.2841')).toBe(true)
    expect(isValidLatitude('-45.0')).toBe(true)
    expect(isValidLatitude('90')).toBe(true)
    expect(isValidLatitude('-90')).toBe(true)
    expect(isValidLatitude('0')).toBe(true)
  })

  it('拒绝非法纬度值', () => {
    expect(isValidLatitude('91')).toBe(false)
    expect(isValidLatitude('-91')).toBe(false)
    expect(isValidLatitude('abc')).toBe(false)
    expect(isValidLatitude('')).toBe(false)
  })
})

describe('isValidLongitude', () => {
  it('接受合法经度值', () => {
    expect(isValidLongitude('120.1523')).toBe(true)
    expect(isValidLongitude('-75.0')).toBe(true)
    expect(isValidLongitude('180')).toBe(true)
    expect(isValidLongitude('-180')).toBe(true)
  })

  it('拒绝非法经度值', () => {
    expect(isValidLongitude('181')).toBe(false)
    expect(isValidLongitude('-181')).toBe(false)
    expect(isValidLongitude('xyz')).toBe(false)
  })
})

describe('haversineDistance', () => {
  it('两点同位置距离为0', () => {
    expect(haversineDistance(30, 120, 30, 120)).toBe(0)
  })

  it('北京到上海大约1060km', () => {
    const distance = haversineDistance(39.9042, 116.4074, 31.2304, 121.4737)
    expect(distance).toBeGreaterThan(1050000) // meters
    expect(distance).toBeLessThan(1100000)  // meters
  })

  it('短距离计算正确（约111m/度纬度）', () => {
    const d = haversineDistance(30.0, 120.0, 30.001, 120.0)
    expect(d).toBeGreaterThan(100)
    expect(d).toBeLessThan(120)
  })
})

describe('isWithinRadius', () => {
  it('点在地块中心半径内', () => {
    expect(isWithinRadius(30.0001, 120.0001, 30.0, 120.0, 100)).toBe(true)
  })

  it('点远离地块中心', () => {
    expect(isWithinRadius(31.0, 121.0, 30.0, 120.0, 100)).toBe(false)
  })
})