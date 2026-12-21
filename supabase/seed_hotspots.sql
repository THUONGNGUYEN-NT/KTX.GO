-- Seed 17 Hotspots nội khu Làng Đại học ĐHQG-HCM (khớp chuẩn với src/lib/constants/hotspots.ts)
-- Tọa độ GPS chuẩn tại khu vực Linh Trung (Thủ Đức) / Đông Hòa (Dĩ An) phục vụ Check-in GPS 200m & Bản đồ trực tiếp

insert into public.hotspots (id, name, zone_group, lat, lng) values
  (1, 'Cổng chính KTX Khu B (Trạm xe buýt)', 'KTX Khu B', 10.88214, 106.78256),
  (2, 'Cụm tòa C - D KTX Khu B (Cổng sau hướng QL1K)', 'KTX Khu B', 10.88418, 106.77873),
  (3, 'Cổng chính KTX Khu A (Đường Tạ Quang Bửu)', 'KTX Khu A', 10.87778, 106.80586),
  (5, 'ĐH Bách Khoa (BK) - Cổng chính / Nhà xe', 'Trường Thành viên ĐHQG', 10.88022, 106.80570),
  (6, 'ĐH Khoa học Tự nhiên (HCMUS) - Giảng đường E/F', 'Trường Thành viên ĐHQG', 10.87620, 106.79695),
  (7, 'ĐH Công nghệ Thông tin (UIT) - Cổng chính', 'Trường Thành viên ĐHQG', 10.86999, 106.80343),
  (8, 'ĐH KHXH & Nhân văn (USSH) - Cổng chính / Cổng phụ', 'Trường Thành viên ĐHQG', 10.87310, 106.80201),
  (9, 'ĐH Quốc tế (IU) - Nhà xe sinh viên', 'Trường Thành viên ĐHQG', 10.87768, 106.80128),
  (10, 'ĐH Kinh tế - Luật (UEL) - Cổng Quốc lộ 1A', 'Trường Thành viên ĐHQG', 10.87039, 106.77830),
  (11, 'ĐH Khoa học Sức khỏe (UHS) - Khu hành chính / Khoa Y', 'Trường Thành viên ĐHQG', 10.88821, 106.79795),
  (12, 'Trung tâm GDQP & AN (Khu Quân sự) - Cổng chính', 'Khu Quân sự & Học tập chung', 10.88748, 106.80476),
  (13, 'Nhà Văn hóa Sinh viên ĐHQG - Sảnh chính / Bãi giữ xe', 'Khu Quân sự & Học tập chung', 10.87517, 106.80072),
  (14, 'Thư viện Trung tâm ĐHQG - Cổng chính', 'Khu Quân sự & Học tập chung', 10.87040, 106.79648),
  (15, 'Trung tâm Khởi nghiệp & ĐMST (IEC) / Nhà điều hành ĐHQG', 'Khu Quân sự & Học tập chung', 10.87581, 106.79917),
  (16, 'Chợ đêm Làng Đại học / Quảng trường Sáng tạo', 'Tiện ích & Trung chuyển nội khu', 10.87565, 106.80488),
  (17, 'Khu vực Công viên ĐHQG / Ngã tư Hồ Đá', 'Tiện ích & Trung chuyển nội khu', 10.88146, 106.79884),
  (18, 'Trạm xe buýt nội khu Làng Đại học (Trục chính)', 'Tiện ích & Trung chuyển nội khu', 10.87483, 106.80779)
on conflict (id) do update set
  name = excluded.name,
  zone_group = excluded.zone_group,
  lat = excluded.lat,
  lng = excluded.lng;

-- Dọn an toàn điểm ID 4 cũ (nếu chưa có chuyến hoặc hội thoại nào tham chiếu)
delete from public.hotspots
where id = 4
  and not exists (
    select 1 from public.rides where origin_hotspot_id = 4 or dest_hotspot_id = 4
  )
  and not exists (
    select 1 from public.conversations where pickup_hotspot_id = 4 or dropoff_hotspot_id = 4
  );

-- Gợi ý giá xăng tham khảo theo một số cặp tuyến phổ biến (FR-03.3)
insert into public.route_suggestions (origin_hotspot_id, dest_hotspot_id, suggested_fee_min, suggested_fee_max) values
  (1, 12, 5000, 8000),
  (1, 13, 7000, 10000),
  (1, 7, 7000, 10000),
  (1, 5, 7000, 10000),
  (1, 10, 10000, 15000),
  (3, 5, 5000, 8000),
  (3, 7, 5000, 8000),
  (3, 10, 10000, 15000)
on conflict (origin_hotspot_id, dest_hotspot_id) do update set
  suggested_fee_min = excluded.suggested_fee_min,
  suggested_fee_max = excluded.suggested_fee_max;
