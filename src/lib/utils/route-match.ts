/**
 * Tính thứ tự ưu tiên khớp lộ trình (FR-04.1):
 * - 1: Trùng cả Điểm bắt đầu & Điểm kết thúc (Exact Match)
 * - 2: Cùng Điểm bắt đầu, xuống dọc đường (index(P_end) < n)
 * - 3: Đón dọc đường, xuống dọc đường hoặc tại Điểm cuối (0 < index(P_start) < index(P_end) <= n)
 * - null: Không cùng lộ trình hoặc điểm kết thúc của Bạn đi nhờ vượt quá Chủ xe.
 */
export function getRouteMatchPriority(
  rideOriginId: number,
  rideDestId: number,
  routeHotspotIds: number[],
  passengerOriginId: number,
  passengerDestId: number
): 1 | 2 | 3 | null {
  if (passengerOriginId === passengerDestId) return null;

  if (rideOriginId === passengerOriginId && rideDestId === passengerDestId) {
    return 1;
  }

  const route =
    routeHotspotIds.length >= 2 ? routeHotspotIds : [rideOriginId, rideDestId];

  const pStartIdx = route.indexOf(passengerOriginId);
  const pEndIdx = route.indexOf(passengerDestId);

  if (pStartIdx === -1 || pEndIdx === -1) return null;
  if (pStartIdx >= pEndIdx) return null; // Sai chiều hoặc vượt quá điểm cuối

  if (pStartIdx === 0 && pEndIdx < route.length - 1) {
    return 2;
  }

  return 3;
}
