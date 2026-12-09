"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ShieldAlert } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { AdminDashboard } from "@/components/AdminDashboard";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import type { Profile } from "@/types/database";

export default function AdminPage() {
  const [status, setStatus] = useState<"LOADING" | "DENIED" | "OK">("LOADING");
  const [adminProfile, setAdminProfile] = useState<Profile | null>(null);

  const loadAdmin = useCallback(async () => {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      setStatus("DENIED");
      return;
    }

    const { data: me } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .single();

    const typed = (me as Profile | null) ?? null;
    if (!typed || typed.role !== "ADMIN") {
      setStatus("DENIED");
      return;
    }

    setAdminProfile(typed);
    setStatus("OK");
  }, []);

  useEffect(() => {
    void loadAdmin();
  }, [loadAdmin]);

  if (status === "LOADING") {
    return (
      <main className="mx-auto max-w-md px-4 py-12">
        <Card className="flex items-center gap-3 p-6">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-[#008F78] border-t-transparent" />
          <p className="text-[14px] font-semibold text-[#182B43]">
            Đang kiểm tra quyền Cán bộ quản lý...
          </p>
        </Card>
      </main>
    );
  }

  if (status === "DENIED" || !adminProfile) {
    return (
      <main className="mx-auto max-w-md px-4 py-12">
        <Card className="space-y-4 p-6 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-[12px] bg-[#E76F75]/15 text-[#E76F75]">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <div className="space-y-1">
            <h1 className="text-[18px] font-bold text-[#182B43]">
              Không có quyền truy cập
            </h1>
            <p className="text-[13px] text-[#60758A]">
              Khu vực này chỉ dành cho Cán bộ quản lý (tài khoản có vai trò ADMIN).
            </p>
          </div>
          <Link href="/" className="inline-block">
            <Button variant="primary">
              <ArrowLeft className="h-4 w-4" />
              Quay lại trang chủ KTXGo
            </Button>
          </Link>
        </Card>
      </main>
    );
  }

  return <AdminDashboard profile={adminProfile} onRefresh={loadAdmin} />;
}
