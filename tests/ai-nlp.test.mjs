import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

function loadTsModule(relPath, replacements = {}) {
  const fullPath = path.resolve(process.cwd(), relPath);
  let source = fs.readFileSync(fullPath, "utf8");
  for (const [from, to] of Object.entries(replacements)) {
    source = source.replaceAll(from, to);
  }
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const encoded = Buffer.from(compiled.outputText, "utf8").toString("base64");
  return `data:text/javascript;base64,${encoded}`;
}

const hotspotsUrl = loadTsModule("src/lib/constants/hotspots.ts");
const nlpUrl = loadTsModule("src/lib/ai/ktxgo-nlp.ts", {
  '"@/lib/constants/hotspots"': JSON.stringify(hotspotsUrl),
  'import type { Hotspot } from "@/types/database";': "",
});

const { parseRideIntent, matchKtxGoKnowledgeBase, normalizeVietnamese } = await import(nlpUrl);

test("Greeting queries return GREETING intent", () => {
  for (const q of ["hi", "Hello", "xin chào", "alo", "chào bạn"]) {
    const parsed = parseRideIntent(q);
    assert.equal(parsed.intent, "GREETING", `Expected GREETING for "${q}", got ${parsed.intent}`);
  }
});

test("Single-destination ride query 'toi muon den nhan van' triggers FIND_RIDE", () => {
  const parsed = parseRideIntent("toi muon den nhan van");
  assert.equal(parsed.intent, "FIND_RIDE");
  assert.equal(parsed.destHotspotId, 8);
  assert.equal(parsed.originHotspotId, undefined);
});

test("Typo ride query 'di tu ktx khu b den nhan van co chuyen na o khong' triggers FIND_RIDE and not No-Show", () => {
  const query = "di tu ktx khu b den nhan van co chuyen na o khong";
  const parsed = parseRideIntent(query);
  assert.equal(parsed.intent, "FIND_RIDE");
  assert.equal(parsed.originHotspotId, 1);
  assert.equal(parsed.destHotspotId, 8);

  const kb = matchKtxGoKnowledgeBase(query);
  assert.notEqual(kb?.id, "no_show");
});

test("Regulation queries with typos still match the right knowledge base entry", () => {
  assert.equal(matchKtxGoKnowledgeBase("huy chueyn sat gio")?.id, "cancel_3_tiers");
  assert.equal(matchKtxGoKnowledgeBase("xe bi xep lop")?.id, "noshow_appeal");
  assert.equal(matchKtxGoKnowledgeBase("chekc in gps")?.id, "gps_checkin");
});

test("Spacing typo 'na o' normalizes to 'nao' and hour range is parsed", () => {
  assert.equal(normalizeVietnamese("co chuyen na o khong"), "co chuyen nao khong");
  const parsed = parseRideIntent("tu ktx khu b di uit tu 7h den 9h");
  assert.equal(parsed.intent, "FIND_RIDE");
  assert.equal(parsed.originHotspotId, 1);
  assert.equal(parsed.destHotspotId, 7);
  assert.equal(parsed.hourStart, 7);
  assert.equal(parsed.hourEnd, 9);
});

test("Abbreviated & Telex-typo query 'tu dh cntt den nhan van cos dang co xhuyen nao khong' triggers FIND_RIDE", () => {
  const query = "tu dh cntt den nhan van cos dang co xhuyen nao khong";
  const parsed = parseRideIntent(query);
  assert.equal(parsed.intent, "FIND_RIDE");
  assert.equal(parsed.originHotspotId, 7);
  assert.equal(parsed.destHotspotId, 8);
  assert.notEqual(matchKtxGoKnowledgeBase(query)?.id, "no_show");

  const shortQuery = "kb qua bk chieu nay co ai k";
  const parsedShort = parseRideIntent(shortQuery);
  assert.equal(parsedShort.intent, "FIND_RIDE");
  assert.equal(parsedShort.originHotspotId, 1);
  assert.equal(parsedShort.destHotspotId, 5);
  assert.equal(parsedShort.timeOfDay, "afternoon");
  assert.equal(parsedShort.dayOffset, 0);
});

test("Distance queries return DISTANCE intent instead of FIND_RIDE", () => {
  const q1 = parseRideIntent("từ đh bk đến cntt là bao nhiêu km");
  assert.equal(q1.intent, "DISTANCE");
  assert.equal(q1.originHotspotId, 5);
  assert.equal(q1.destHotspotId, 7);

  const q2 = parseRideIntent("tu kb den uit bao xa");
  assert.equal(q2.intent, "DISTANCE");
  assert.equal(q2.originHotspotId, 1);
  assert.equal(q2.destHotspotId, 7);

  const q3 = parseRideIntent("đi từ khu A sang khu B bao nhiêu cây");
  assert.equal(q3.intent, "DISTANCE");
  assert.equal(q3.originHotspotId, 3);
  assert.equal(q3.destHotspotId, 1);

  const q4 = parseRideIntent("hiện tại có ai cho đi ké được hong");
  assert.equal(q4.intent, "FIND_RIDE");
});

test("All 5 suggested prompt buttons route to their expected intents", () => {
  const r1 = parseRideIntent("Có chuyến nào từ KTX Khu B đi UIT hôm nay không?");
  assert.equal(r1.intent, "FIND_RIDE");
  assert.equal(r1.originHotspotId, 1);
  assert.equal(r1.destHotspotId, 7);

  assert.equal(
    matchKtxGoKnowledgeBase("Hủy chuyến sát giờ bị trừ bao nhiêu điểm?")?.id,
    "cancel_3_tiers"
  );
  assert.equal(
    matchKtxGoKnowledgeBase("Check-in GPS 200m hoạt động thế nào?")?.id,
    "gps_checkin"
  );
  assert.equal(
    matchKtxGoKnowledgeBase("Xe bị xẹp lốp có khiếu nại No-Show được không?")?.id,
    "noshow_appeal"
  );

  const r5 = parseRideIntent("Tôi muốn đăng chuyến đi nhờ");
  assert.equal(r5.intent, "POST_RIDE");
});

test("Vietnamese slang negations (0, ko, k, khom, hk, khum, hơm, hông), dc/đc, and Telex typos normalize accurately", () => {
  for (const neg of ["0", "ko", "k", "khom", "hk", "khum", "hơm", "hông"]) {
    assert.equal(normalizeVietnamese(`di uit dc ${neg}`), "di cong nghe thong tin uit duoc khong");
    assert.equal(normalizeVietnamese(`di uit đc ${neg}`), "di cong nghe thong tin uit duoc khong");
  }
  assert.equal(normalizeVietnamese("di 0 dong"), "di 0 dong");
  assert.equal(normalizeVietnamese("hom nay xe bi hong"), "hom nay xe bi hong");
  assert.equal(normalizeVietnamese("muoosn di truwowngf bk"), "muon di truong bach khoa");

  const p = parseRideIntent("tu kb qua uit dc hơm");
  assert.equal(p.intent, "FIND_RIDE");
  assert.equal(p.originHotspotId, 1);
  assert.equal(p.destHotspotId, 7);
});

test("Review, ride sharing, edit/delete ride, and PWA questions match KTXGo knowledge base", () => {
  assert.equal(
    matchKtxGoKnowledgeBase("làm sao đánh giá chuyến đi")?.id,
    "ride_review_rating"
  );
  assert.equal(
    matchKtxGoKnowledgeBase("chia se hanh trinh cho nguoi than nhu the nao")?.id,
    "share_trip_and_match"
  );
  assert.equal(
    matchKtxGoKnowledgeBase("sua tin da dang o dau")?.id,
    "edit_delete_ride"
  );
  assert.equal(
    matchKtxGoKnowledgeBase("cai dat app ra man hinh chinh")?.id,
    "pwa_install_and_push"
  );
});
