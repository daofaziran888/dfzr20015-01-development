/**
 * GPS 地理定位服务
 * 支持获取当前位置、坐标验证、距离计算
 */

export interface GpsPosition {
  latitude: number
  longitude: number
  accuracy?: number
  timestamp: string
}

export function requestPosition(timeoutMs = 10000): Promise<GpsPosition> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('当前设备不支持GPS定位'))
      return
    }
    const timeout = setTimeout(() => {
      reject(new Error('GPS定位超时，请检查位置授权或移动到开阔区域'))
    }, timeoutMs)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        clearTimeout(timeout)
        resolve({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          timestamp: new Date(pos.timestamp).toISOString(),
        })
      },
      (err) => {
        clearTimeout(timeout)
        switch (err.code) {
          case err.PERMISSION_DENIED:
            reject(new Error('GPS定位授权被拒绝，请在设备设置中允许位置访问'))
            break
          case err.POSITION_UNAVAILABLE:
            reject(new Error('GPS位置不可用，请移动到开阔区域后重试'))
            break
          case err.TIMEOUT:
            reject(new Error('GPS定位超时，请确认设备GPS已开启'))
            break
          default:
            reject(new Error(`GPS定位失败：${err.message}`))
        }
      },
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 30000 },
    )
  })
}

/**
 * 坐标格式验证
 */
const LAT_REGEX = /^[-+]?(?:180(?:\.0+)?|(?:1[0-7]\d|\d{1,2})(?:\.\d+)?)$/
const LNG_REGEX = /^[-+]?(?:180(?:\.0+)?|(?:1[0-7]\d|\d{1,2})(?:\.\d+)?)$/

export function isValidLatitude(value: string): boolean {
  const num = parseFloat(value)
  return !isNaN(num) && num >= -90 && num <= 90 && LAT_REGEX.test(value.trim())
}

export function isValidLongitude(value: string): boolean {
  const num = parseFloat(value)
  return !isNaN(num) && num >= -180 && num <= 180 && LNG_REGEX.test(value.trim())
}

/**
 * Haversine 公式计算两点距离（米）
 */
export function haversineDistance(
  lat1: number, lng1: number,
  lat2: number, lng2: number,
): number {
  const R = 6371000
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLng = ((lng2 - lng1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return Math.round(R * c)
}

/**
 * 判断坐标是否在地块范围内（圆形区域）
 */
export function isWithinRadius(
  pointLat: number, pointLng: number,
  centerLat: number, centerLng: number,
  radiusMeters: number,
): boolean {
  return haversineDistance(pointLat, pointLng, centerLat, centerLng) <= radiusMeters
}