const EARTH_RADIUS_METERS = 6_371_000;
export const CHECKIN_MAX_RADIUS_METERS = 200;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/**
 * Thuật toán GPS Haversine tính khoảng cách (mét) giữa 2 tọa độ (lat, lng).
 */
export function calculateHaversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_METERS * c;
}

/**
 * Kiểm tra người dùng có nằm trong bán kính <= 200m quanh Hotspot điểm đón hay không (FR-06).
 */
export function isWithinCheckinRadius(
  userLat: number,
  userLng: number,
  hotspotLat: number,
  hotspotLng: number,
  maxRadiusMeters = CHECKIN_MAX_RADIUS_METERS
): { valid: boolean; distanceMeters: number } {
  const distanceMeters = Math.round(
    calculateHaversineDistanceMeters(userLat, userLng, hotspotLat, hotspotLng)
  );
  return {
    valid: distanceMeters <= maxRadiusMeters,
    distanceMeters,
  };
}
