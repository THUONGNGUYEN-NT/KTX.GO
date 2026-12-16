import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";

for (const line of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = line.match(/^([^=]+)=(.*)$/);
  if (m) process.env[m[1]] = m[2];
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceKey) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local");
  process.exit(1);
}

const admin = createClient(supabaseUrl, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const FIRST_LOGIN_ACCOUNTS = [
  {
    email: "test1@gm.uit.edu.vn",
    password: "123456",
    full_name: "Lê Minh Tuấn",
    phone: "0901000001",
  },
  {
    email: "test2@hcmut.edu.vn",
    password: "123456",
    full_name: "Nguyễn Thị Hồng Nhung",
    phone: "0901000002",
  },
  {
    email: "test3@hcmussh.edu.vn",
    password: "123456",
    full_name: "Trần Quốc Bảo",
    phone: "0901000003",
  },
  {
    email: "test4@st.uel.edu.vn",
    password: "123456",
    full_name: "Phạm Ngọc Hân",
    phone: "0901000004",
  },
  {
    email: "test5@hcmus.edu.vn",
    password: "123456",
    full_name: "Võ Hoàng Phúc",
    phone: "0901000005",
  },
];

async function run() {
  const { data: existingUsersData, error: listErr } = await admin.auth.admin.listUsers();
  if (listErr) throw listErr;
  const existingByEmail = new Map(
    (existingUsersData?.users || []).map((u) => [u.email?.toLowerCase(), u])
  );

  for (const acc of FIRST_LOGIN_ACCOUNTS) {
    const existing = existingByEmail.get(acc.email.toLowerCase());
    let userId = existing?.id;

    if (!userId) {
      const { data, error } = await admin.auth.admin.createUser({
        email: acc.email,
        password: acc.password,
        email_confirm: true,
        user_metadata: {
          full_name: acc.full_name,
          phone: acc.phone,
        },
      });
      if (error) throw new Error(`Create failed for ${acc.email}: ${error.message}`);
      userId = data.user.id;
    } else {
      const { error } = await admin.auth.admin.updateUserById(userId, {
        password: acc.password,
        email_confirm: true,
        user_metadata: {
          full_name: acc.full_name,
          phone: acc.phone,
        },
      });
      if (error) throw new Error(`Update failed for ${acc.email}: ${error.message}`);
      // Đảm bảo chưa có hồ sơ profiles để kích hoạt màn hình đăng nhập lần đầu
      await admin.from("profiles").delete().eq("id", userId);
    }

    console.log(`Ready (first-login): ${acc.email} | pass: ${acc.password} | ${acc.full_name} | ${acc.phone}`);
  }
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
