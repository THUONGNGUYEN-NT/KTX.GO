import fs from "node:fs";
import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";

// Load .env.local
for (const line of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = line.match(/^([^=]+)=(.*)$/);
  if (m) process.env[m[1]] = m[2];
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const salt = process.env.STUDENT_ID_HASH_SALT || "ktxgo-dev-salt-change-me";

if (!supabaseUrl || !serviceKey) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local");
  process.exit(1);
}

const admin = createClient(supabaseUrl, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function hashId(mssv) {
  return crypto.createHmac("sha256", salt).update(mssv.trim().toUpperCase()).digest("hex");
}

const TEST_ACCOUNTS = [
  {
    email: "driver.uit@gm.uit.edu.vn",
    password: "123456",
    full_name: "Nguyễn Minh Khoa (Chủ xe)",
    student_id: "22520101",
    university: "ĐH Công nghệ Thông tin (UIT)",
    dorm_zone: "KHU_B",
    gender: "NAM",
    role: "USER",
    license_plate: "59X1-123.45",
    vehicle_desc: "Vision Trắng",
    driver_safety_pledged: true,
  },
  {
    email: "driver.bk@hcmut.edu.vn",
    password: "123456",
    full_name: "Trần Thảo Vy (Chủ xe)",
    student_id: "2210202",
    university: "ĐH Bách Khoa (HCMUT)",
    dorm_zone: "KHU_A",
    gender: "NU",
    role: "USER",
    license_plate: "59T2-456.78",
    vehicle_desc: "Lead Đỏ",
    driver_safety_pledged: true,
  },
  {
    email: "passenger.nam@hcmus.edu.vn",
    password: "123456",
    full_name: "Lê Hoàng Nam (Đi nhờ)",
    student_id: "23120303",
    university: "ĐH Khoa học Tự nhiên (HCMUS)",
    dorm_zone: "KHU_B",
    gender: "NAM",
    role: "USER",
    license_plate: null,
    vehicle_desc: null,
    driver_safety_pledged: false,
  },
  {
    email: "passenger.nu@st.uel.edu.vn",
    password: "123456",
    full_name: "Phạm Ngọc Anh (Đi nhờ)",
    student_id: "K2340404",
    university: "ĐH Kinh tế - Luật (UEL)",
    dorm_zone: "KHU_A",
    gender: "NU",
    role: "USER",
    license_plate: null,
    vehicle_desc: null,
    driver_safety_pledged: false,
  },
  {
    email: "admin.ktxgo@vnuhcm.edu.vn",
    password: "123456",
    full_name: "Quản trị viên KTXGo",
    student_id: "ADMIN001",
    university: "Đơn vị khác thuộc ĐHQG-HCM",
    dorm_zone: "KHU_A",
    gender: "NAM",
    role: "ADMIN",
    license_plate: null,
    vehicle_desc: null,
    driver_safety_pledged: false,
  },
];

async function run() {
  const { data: existingUsersData, error: listErr } = await admin.auth.admin.listUsers();
  if (listErr) throw listErr;
  const existingByEmail = new Map(
    (existingUsersData?.users || []).map((u) => [u.email?.toLowerCase(), u])
  );

  const createdIds = {};

  for (const acc of TEST_ACCOUNTS) {
    let userId = existingByEmail.get(acc.email.toLowerCase())?.id;
    if (!userId) {
      const { data, error } = await admin.auth.admin.createUser({
        email: acc.email,
        password: acc.password,
        email_confirm: true,
      });
      if (error) throw new Error(`Auth create failed for ${acc.email}: ${error.message}`);
      userId = data.user.id;
    } else {
      await admin.auth.admin.updateUserById(userId, {
        password: acc.password,
        email_confirm: true,
      });
    }

    createdIds[acc.email] = userId;

    const { error: profErr } = await admin.from("profiles").upsert(
      {
        id: userId,
        full_name: acc.full_name,
        student_email: acc.email,
        student_id_hash: hashId(acc.student_id),
        university: acc.university,
        dorm_zone: acc.dorm_zone,
        gender: acc.gender,
        role: acc.role,
        is_verified_student: true,
        license_plate: acc.license_plate,
        vehicle_desc: acc.vehicle_desc,
        driver_safety_pledged: acc.driver_safety_pledged,
        tos_accepted_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );
    if (profErr) throw new Error(`Profile upsert failed for ${acc.email}: ${profErr.message}`);
    console.log(`Seeded account: ${acc.email} (${acc.role})`);
  }

  // Seed 2 chuyến mẫu nếu chưa có chuyến OPEN
  const { count } = await admin
    .from("rides")
    .select("id", { count: "exact", head: true })
    .eq("status", "OPEN");

  if ((count ?? 0) === 0) {
    const inTwoHours = new Date(Date.now() + 2 * 3_600_000).toISOString();
    const inThreeHours = new Date(Date.now() + 3 * 3_600_000).toISOString();

    await admin.from("rides").insert([
      {
        driver_id: createdIds["driver.uit@gm.uit.edu.vn"],
        origin_hotspot_id: 1, // KTX Khu B
        dest_hotspot_id: 7, // UIT
        route_hotspot_ids: [1, 12, 14, 13, 8, 7],
        departure_time: inTwoHours,
        proposed_fee: 7000,
        gender_filter: "ALL",
        has_extra_helmet: true,
        note: "Đứng đợi ngay trạm xe buýt cổng chính Khu B",
        status: "OPEN",
      },
      {
        driver_id: createdIds["driver.bk@hcmut.edu.vn"],
        origin_hotspot_id: 3, // KTX Khu A
        dest_hotspot_id: 10, // UEL
        route_hotspot_ids: [3, 17, 14, 18, 10],
        departure_time: inThreeHours,
        proposed_fee: 10000,
        gender_filter: "SAME_GENDER",
        has_extra_helmet: true,
        note: "Chỉ nhận bạn nữ cùng đi tới UEL hoặc ngang Thư viện",
        status: "OPEN",
      },
    ]);
    console.log("Seeded 2 sample OPEN rides.");
  }
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
