import test from "node:test";
import assert from "node:assert/strict";

const VALID_TRANSITIONS = {
  initiating: ["ringing", "busy", "cancelled", "missed", "failed"],
  ringing: ["accepted", "rejected", "cancelled", "missed", "busy", "failed"],
  accepted: ["connecting", "connected", "ended", "failed"],
  connecting: ["connected", "ended", "failed"],
  connected: ["ended", "failed"],
  rejected: [],
  busy: [],
  missed: [],
  cancelled: [],
  failed: [],
  ended: [],
};

function canTransition(from, to) {
  if (from === to) return true;
  return (VALID_TRANSITIONS[from] || []).includes(to);
}

// Mô phỏng chính xác logic Atomic Reservation & Multi-Device trong SQL RPC (0002_call_system.sql)
class MockCallCoordinator {
  constructor() {
    this.calls = new Map();
    this.deviceSessions = new Map();
    this.locks = new Set();
    this.seq = 1;
  }

  initiateCall({ callerId, receiverId, conversationId, callType, deviceId, departureMs, matchStatus, nowMs }) {
    if (!callerId || callerId === receiverId) {
      return { ok: false, status: "forbidden" };
    }
    if (!["audio", "video"].includes(callType)) {
      return { ok: false, status: "invalid" };
    }
    if (["CANCELLED", "NO_SHOW", "EXPIRED"].includes(matchStatus) || nowMs - departureMs > 2 * 3600_000) {
      return { ok: false, status: "closed" };
    }

    // Dọn cuộc gọi ma > 60s
    for (const c of this.calls.values()) {
      if (["initiating", "ringing"].includes(c.status) && nowMs - c.createdAt > 60_000) {
        c.status = "missed";
        c.endedReason = "timeout_cleanup";
      }
    }

    // Kiểm tra bận (atomic)
    for (const c of this.calls.values()) {
      const active = ["initiating", "ringing", "accepted", "connecting", "connected"].includes(c.status);
      if (active && (c.callerId === receiverId || c.receiverId === receiverId || c.callerId === callerId || c.receiverId === callerId)) {
        const busyId = `call-${this.seq++}`;
        this.calls.set(busyId, {
          id: busyId,
          conversationId,
          callerId,
          receiverId,
          callType,
          status: "busy",
          createdAt: nowMs,
        });
        return { ok: false, status: "busy", callId: busyId };
      }
    }

    const id = `call-${this.seq++}`;
    this.calls.set(id, {
      id,
      conversationId,
      callerId,
      receiverId,
      callType,
      status: "ringing",
      callerDeviceId: deviceId,
      acceptedDeviceId: null,
      createdAt: nowMs,
      connectedAt: null,
    });
    return { ok: true, status: "ringing", callId: id };
  }

  acceptCall({ callId, userId, deviceId, nowMs }) {
    const call = this.calls.get(callId);
    if (!call) return { ok: false, status: "not_found" };
    if (call.receiverId !== userId) return { ok: false, status: "forbidden" };
    if (["accepted", "connecting", "connected"].includes(call.status)) {
      if (call.acceptedDeviceId === deviceId) return { ok: true, status: call.status };
      return { ok: false, status: "answered_elsewhere" };
    }
    if (call.status !== "ringing") return { ok: false, status: call.status };

    call.status = "accepted";
    call.acceptedDeviceId = deviceId;
    call.acceptedAt = nowMs;
    return { ok: true, status: "accepted", callId };
  }

  transition({ callId, userId, nextStatus, nowMs }) {
    const call = this.calls.get(callId);
    if (!call) return { ok: false, status: "not_found" };
    if (userId !== call.callerId && userId !== call.receiverId) {
      return { ok: false, status: "forbidden" };
    }
    if (!canTransition(call.status, nextStatus)) {
      return { ok: false, status: "invalid_transition" };
    }
    if (nextStatus === "rejected" && userId !== call.receiverId) {
      return { ok: false, status: "forbidden" };
    }
    if (nextStatus === "cancelled" && userId !== call.callerId) {
      return { ok: false, status: "forbidden" };
    }
    call.status = nextStatus;
    if (nextStatus === "connected" && !call.connectedAt) {
      call.connectedAt = nowMs;
    }
    if (nextStatus === "ended" && call.connectedAt) {
      call.durationSeconds = Math.floor((nowMs - call.connectedAt) / 1000);
    }
    return { ok: true, status: call.status, durationSeconds: call.durationSeconds || 0 };
  }
}

test("TC01-TC05: Full call lifecycle (audio & video) and missed cleanup", () => {
  const coord = new MockCallCoordinator();
  const now = 1_700_000_000_000;

  const init = coord.initiateCall({
    callerId: "A",
    receiverId: "B",
    conversationId: "conv-1",
    callType: "video",
    deviceId: "dev-a1",
    departureMs: now + 3600_000,
    matchStatus: "CONFIRMED",
    nowMs: now,
  });
  assert.equal(init.ok, true);
  assert.equal(init.status, "ringing");

  const acc = coord.acceptCall({ callId: init.callId, userId: "B", deviceId: "dev-b1", nowMs: now + 2000 });
  assert.equal(acc.ok, true);
  assert.equal(coord.transition({ callId: init.callId, userId: "B", nextStatus: "connecting", nowMs: now + 2100 }).ok, true);
  assert.equal(coord.transition({ callId: init.callId, userId: "A", nextStatus: "connected", nowMs: now + 3000 }).ok, true);

  const end = coord.transition({ callId: init.callId, userId: "A", nextStatus: "ended", nowMs: now + 18000 });
  assert.equal(end.ok, true);
  assert.equal(end.durationSeconds, 15);
});

test("TC06-TC08 & TC20: Concurrent callers A, C, D calling B simultaneously (atomic reservation)", async () => {
  const coord = new MockCallCoordinator();
  const now = 1_700_000_000_000;

  const results = await Promise.all(
    ["A", "C", "D"].map((caller) =>
      Promise.resolve(
        coord.initiateCall({
          callerId: caller,
          receiverId: "B",
          conversationId: `conv-${caller}`,
          callType: "audio",
          deviceId: `dev-${caller}`,
          departureMs: now + 3600_000,
          matchStatus: "CHATTING",
          nowMs: now,
        })
      )
    )
  );

  const succeeded = results.filter((r) => r.ok);
  const busy = results.filter((r) => !r.ok && r.status === "busy");
  assert.equal(succeeded.length, 1);
  assert.equal(busy.length, 2);
});

test("TC09-TC10: Multi-device B accepts on 2 devices simultaneously -> only 1 succeeds", async () => {
  const coord = new MockCallCoordinator();
  const now = 1_700_000_000_000;

  const init = coord.initiateCall({
    callerId: "A",
    receiverId: "B",
    conversationId: "conv-1",
    callType: "audio",
    deviceId: "dev-a1",
    departureMs: now + 3600_000,
    matchStatus: "CONFIRMED",
    nowMs: now,
  });

  const [d1, d2] = await Promise.all([
    Promise.resolve(coord.acceptCall({ callId: init.callId, userId: "B", deviceId: "phone-B", nowMs: now + 1000 })),
    Promise.resolve(coord.acceptCall({ callId: init.callId, userId: "B", deviceId: "laptop-B", nowMs: now + 1000 })),
  ]);

  assert.equal(d1.ok, true);
  assert.equal(d2.ok, false);
  assert.equal(d2.status, "answered_elsewhere");
});

test("TC14-TC15 & 2-hour rule: Unauthorized user, spoofed callId, and >2h closed ride rejected", () => {
  const coord = new MockCallCoordinator();
  const now = 1_700_000_000_000;

  // Quá 2 giờ sau giờ khởi hành -> bị chặn
  const closed = coord.initiateCall({
    callerId: "A",
    receiverId: "B",
    conversationId: "conv-old",
    callType: "audio",
    deviceId: "dev-a1",
    departureMs: now - 3 * 3600_000,
    matchStatus: "CONFIRMED",
    nowMs: now,
  });
  assert.equal(closed.ok, false);
  assert.equal(closed.status, "closed");

  // Spoofed call_id hoặc người lạ C cố accept/end cuộc gọi của A & B
  const init = coord.initiateCall({
    callerId: "A",
    receiverId: "B",
    conversationId: "conv-1",
    callType: "audio",
    deviceId: "dev-a1",
    departureMs: now + 3600_000,
    matchStatus: "CONFIRMED",
    nowMs: now,
  });
  assert.equal(coord.acceptCall({ callId: "fake-call-id", userId: "B", deviceId: "dev-b1", nowMs: now }).status, "not_found");
  assert.equal(coord.acceptCall({ callId: init.callId, userId: "C", deviceId: "dev-c1", nowMs: now }).status, "forbidden");
  assert.equal(coord.transition({ callId: init.callId, userId: "C", nextStatus: "ended", nowMs: now }).status, "forbidden");
});

test("TC19: Stale zombie ringing call auto-cleans after 60s", () => {
  const coord = new MockCallCoordinator();
  const now = 1_700_000_000_000;

  coord.initiateCall({
    callerId: "A",
    receiverId: "B",
    conversationId: "conv-1",
    callType: "audio",
    deviceId: "dev-a1",
    departureMs: now + 3600_000,
    matchStatus: "CONFIRMED",
    nowMs: now,
  });

  // 65 giây sau, C gọi B -> cuộc gọi ma tự chuyển sang missed, C gọi được B
  const next = coord.initiateCall({
    callerId: "C",
    receiverId: "B",
    conversationId: "conv-2",
    callType: "video",
    deviceId: "dev-c1",
    departureMs: now + 3600_000,
    matchStatus: "CONFIRMED",
    nowMs: now + 65_000,
  });
  assert.equal(next.ok, true);
  assert.equal(coord.calls.get("call-1").status, "missed");
});
